// scripts/test-vanity-20-verify.tsx — Offline verification of 60/hr quota on >60 items, sheet storageOrigin reload safety, and Saved vs Local only syncBalanceFn gating
import assert from 'node:assert/strict'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { getHourlyChecksRemaining, HOURLY_CHECK_CAP, refundAddressCheckQuota, setConfiguredHourlyCheckCap } from '@/lib/rpc'
import { createTaskRecord } from '@/lib/tasks/task-manager-helpers'
import { clearPendingTasksSnapshot, loadPendingTasksSnapshot, savePendingTasksSnapshot } from '@/lib/tasks/task-manager-storage'
import { useBackgroundTaskStore } from '@/store/background-tasks'
import { findButtonByText, flushAsyncTicks, setupHappyDomEnv } from './test-dom-env'

const mockRouter = { back: () => {}, forward: () => {}, refresh: () => {}, push: () => {}, replace: () => {}, prefetch: () => {} }
const evm = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`, sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms)), noop = (): void => {}
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

async function main(): Promise<void> {
  const dom = setupHappyDomEnv({ width: 1280, height: 900 })
  const originalFetch = globalThis.fetch
  let rpcFetchCalls = 0, sheetFetchCalls = 0, allowSheetCalls = false

  globalThis.fetch = async (input, init): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (/\/api\/sheet-store|\/api\/sheets|script\.google/i.test(url)) {
      sheetFetchCalls += 1
      assert(allowSheetCalls, `Unexpected Sheets call without explicit start: ${url}`)
      return new Response(JSON.stringify({ ok: true, updatedCount: 1, failedCount: 0, failures: [] }), { status: 200 })
    }
    if (url.includes('/api/')) return new Response(JSON.stringify({ ok: true, items: [], wallets: [], lists: [], entries: [] }), { status: 200 })
    if (init?.method === 'POST' && typeof init.body === 'string') {
      rpcFetchCalls += 1
      const parsed: unknown = JSON.parse(init.body)
      const batch = Array.isArray(parsed) ? parsed : [parsed]
      const reply = batch.map((req) => {
        const id = isRec(req) ? req.id : 1, method = isRec(req) ? req.method : ''
        const result = method === 'eth_chainId' ? '0x1' : method === 'eth_blockNumber' ? '0x10' : method === 'eth_getCode' ? '0x' : '0x0'
        return { jsonrpc: '2.0', id, result }
      })
      return new Response(JSON.stringify(Array.isArray(parsed) ? reply : reply[0]), { status: 200 })
    }
    throw new Error(`Unexpected live network request in offline test: ${url}`)
  }

  const [{ createRoot }, { HeaderTasksChip }, { VanityResultsList }] = await Promise.all([
    import('react-dom/client'), import('@/components/layout/header-tasks-chip'), import('@/components/vault/vanity-results-list'),
  ])

  const checkedForRefund: string[] = []
  try {
    await clearPendingTasksSnapshot({ indexedDB: null, localStorage: globalThis.localStorage })
    const storageDeps = { indexedDB: null, localStorage: globalThis.localStorage }

    // Case 1: 60/hour balance quota enforced across >60 background-task items (real fetchAddressBalanceQueued + getHourlyChecksRemaining + consumeQuota)
    setConfiguredHourlyCheckCap(HOURLY_CHECK_CAP)
    assert.equal(getHourlyChecksRemaining(), 60)
    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, pausedByVisibility: false, latestBalanceUpdates: {} })
    useBackgroundTaskStore.getState().configureRuntimeDeps({ storageDeps, tickMs: 5, syncBalanceFn: async () => true })

    const items65 = Array.from({ length: 65 }, (_, i) => {
      const addr = evm(i + 1)
      checkedForRefund.push(addr)
      return { address: addr, chain: 'ethereum', chainFamily: 'evm' as const, label: `Quota-${i + 1}`, skipPersist: true }
    })
    const enq65 = await useBackgroundTaskStore.getState().enqueueWalletBalanceCheck({ label: 'Quota 65', scopeKey: 'quota-65', addresses: items65 })
    assert.equal(enq65.accepted, true)
    const taskId65 = enq65.taskId ?? ''
    for (let i = 0; i < 400; i += 1) {
      await sleep(60)
      const t = useBackgroundTaskStore.getState().tasks.find((x) => x.id === taskId65)
      if (t && t.checked >= 50) break
    }
    const mid65 = useBackgroundTaskStore.getState().tasks.find((x) => x.id === taskId65)
    assert.ok(mid65 && mid65.checked === 50 && mid65.pendingItems.length === 15)
    assert.equal(rpcFetchCalls, 50)
    assert.equal(getHourlyChecksRemaining(), 10)

    useBackgroundTaskStore.getState().checkNowTask(taskId65)
    for (let i = 0; i < 200; i += 1) {
      await sleep(50)
      if (useBackgroundTaskStore.getState().tasks.find((x) => x.id === taskId65)?.status === 'done') break
    }
    const done65 = useBackgroundTaskStore.getState().tasks.find((x) => x.id === taskId65)
    assert.ok(done65 && done65.status === 'done' && done65.checked === 65)
    assert.equal(rpcFetchCalls, 60)
    assert.equal(getHourlyChecksRemaining(), 0)
    assert.equal(done65.errors, 5)
    assert.equal(useBackgroundTaskStore.getState().latestBalanceUpdates[`ethereum:${evm(61)}`]?.status, 'Rate limited')
    assert.match(useBackgroundTaskStore.getState().latestBalanceUpdates[`ethereum:${evm(65)}`]?.errorTooltip ?? '', /Hourly limit of 60/)
    console.log('PASS: 60/hour quota enforced on >60 background-task items — 60 RPC calls executed, items 61-65 blocked with Rate limited and 0 extra RPC calls')

    // Case 2: Queued items with storageOrigin "sheet" persist across reload and runner never calls Sheets without an explicit start
    setConfiguredHourlyCheckCap('unlimited')
    await clearPendingTasksSnapshot(storageDeps)
    sheetFetchCalls = 0
    allowSheetCalls = false
    globalThis.localStorage.setItem('ledgerly.storage.mode.v1', JSON.stringify({ wallets: 'sheet', vanity: 'sheet', wordlist: 'sheet' }))

    const sheetQueuedRec = createTaskRecord({
      id: 'tsk-sheet-queued', type: 'wallet-balance-check', label: 'Sheet Vanity Queued', scopeKey: 'wallet-balance-check:sheet-queued',
      items: [{ address: evm(301), chain: 'ethereum', id: 'v-sh-1', label: 'Sheet-1', chainFamily: 'evm', storageOrigin: 'sheet' }],
    })
    const sheetScopeRec = createTaskRecord({
      id: 'tsk-sheet-scope', type: 'wallet-balance-check', label: 'Sheet Scan', scopeKey: 'wallet-balance-check:sheet:unchecked:all',
      items: [{ address: evm(302), chain: 'ethereum', id: 'v-sh-2', chainFamily: 'evm', storageOrigin: 'sheet' }],
      sheetConfig: { mode: 'unchecked', olderThanHours: 24, includeRunResults: false, allowedMineAddresses: [] },
    })
    useBackgroundTaskStore.setState({ tasks: [{ ...sheetQueuedRec, status: 'paused' }], reloadPromptTasks: [], completionToast: null, latestBalanceUpdates: {} })
    const savedSnap = await savePendingTasksSnapshot([sheetQueuedRec, sheetScopeRec], storageDeps)
    assert.equal(savedSnap.savedCount, 1)
    assert.equal(sheetFetchCalls, 0)

    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, latestBalanceUpdates: {} })
    useBackgroundTaskStore.getState().configureRuntimeDeps({
      storageDeps, tickMs: 5,
      fetchBalanceFn: async ({ address }) => {
        void address
        return { eth: '0.1', usdt: '0', usdc: '0', symbol: 'ETH', status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: new Date().toISOString(), isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: 1, snapshot: { eth: { raw: '1', formatted: '0.1' }, usdt: { raw: '0', formatted: '0' }, usdc: { raw: '0', formatted: '0' }, symbol: 'ETH', status: 'ok', endpoint: 'mock', blockNumber: 1, checkedAt: new Date().toISOString(), chain: 'ethereum' } }
      },
      syncBalanceFn: async ({ storageOrigin }) => { if (storageOrigin === 'sheet') await fetch('/api/sheet-store', { method: 'POST', body: '{}' }); return true },
    })
    const reloadEl = dom.doc.createElement('div')
    dom.doc.body.appendChild(reloadEl)
    const reloadRoot = createRoot(reloadEl)
    try {
      reloadRoot.render(<AppRouterContext.Provider value={mockRouter}><HeaderTasksChip /></AppRouterContext.Provider>)
      for (let i = 0; i < 30 && useBackgroundTaskStore.getState().reloadPromptTasks.length === 0; i += 1) await sleep(10)
      await flushAsyncTicks(25)
      const loadedSnap = await loadPendingTasksSnapshot(storageDeps)
      assert.equal(loadedSnap?.tasks[0]?.pendingItems[0]?.storageOrigin, 'sheet')
      assert.equal(useBackgroundTaskStore.getState().reloadPromptTasks.length, 1)
      assert.equal(useBackgroundTaskStore.getState().tasks.length, 0)
      assert.equal(sheetFetchCalls, 0)

      allowSheetCalls = true
      const resumeBtn = findButtonByText(reloadEl, /^Resume$/)
      assert.ok(resumeBtn, 'Reload prompt Resume button should render')
      resumeBtn.click()
      for (let i = 0; i < 40; i += 1) {
        await sleep(10)
        if (useBackgroundTaskStore.getState().tasks.find((t) => t.id === 'tsk-sheet-queued')?.status === 'done') break
      }
      assert.equal(sheetFetchCalls, 1)
      console.log('PASS: storageOrigin "sheet" items persist across reload, auto-resume stays blocked with 0 Sheets calls, and explicit Resume syncs Sheets once')
    } finally {
      reloadRoot.unmount(); await flushAsyncTicks(25); reloadEl.remove()
    }

    // Case 3: Saved matches call syncBalanceFn, Local only matches do not
    await clearPendingTasksSnapshot(storageDeps)
    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, pausedByVisibility: false, latestBalanceUpdates: {} })
    const fetchedAddrs: string[] = [], syncedCalls: Array<{ address: string; storageOrigin?: string }> = []
    useBackgroundTaskStore.getState().configureRuntimeDeps({
      storageDeps, tickMs: 5,
      fetchBalanceFn: async ({ address, chain }) => {
        fetchedAddrs.push(address.toLowerCase())
        return {
          eth: '0.25', usdt: '0', usdc: '0', symbol: 'ETH', status: 'OK', isRefreshing: false, errorTooltip: null,
          updatedAt: new Date().toISOString(), isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: 1,
          snapshot: { eth: { raw: '25', formatted: '0.25' }, usdt: { raw: '0', formatted: '0' }, usdc: { raw: '0', formatted: '0' }, chain, symbol: 'ETH', status: 'ok', endpoint: 'mock', blockNumber: 1, checkedAt: new Date().toISOString() },
        }
      },
      syncBalanceFn: async ({ address, storageOrigin }) => { syncedCalls.push({ address: address.toLowerCase(), storageOrigin }); return true },
    })

    const savedMatch = { id: 'm-saved', address: evm(701), matchedPattern: '0000', matchedLabel: 'SavedZeros', highlightRanges: [[2, 6]] as Array<[number, number]>, attempts: 10, elapsedMs: 5, syncStatus: 'Saved' as const }
    const localMatch = { id: 'm-local', address: evm(702), matchedPattern: '0000', matchedLabel: 'LocalZeros', highlightRanges: [[2, 6]] as Array<[number, number]>, attempts: 20, elapsedMs: 5, syncStatus: 'Local only' as const }
    const vanityEl = dom.doc.createElement('div')
    dom.doc.body.appendChild(vanityEl)
    const vanityRoot = createRoot(vanityEl)
    try {
      vanityRoot.render(<AppRouterContext.Provider value={mockRouter}><VanityResultsList results={[savedMatch, localMatch]} onClearResults={noop} /></AppRouterContext.Provider>)
      await flushAsyncTicks(25)
      const selBtn = findButtonByText(vanityEl, 'Select all (2)'); assert.ok(selBtn); selBtn.click(); await flushAsyncTicks(15)
      const chkBtn = findButtonByText(vanityEl, 'Check selected (2)'); assert.ok(chkBtn); chkBtn.click()
      for (let i = 0; i < 60; i += 1) {
        await sleep(10)
        if (useBackgroundTaskStore.getState().tasks.some((t) => t.status === 'done')) break
      }
      assert.deepEqual(fetchedAddrs.sort(), [evm(701), evm(702)].sort())
      assert.equal(syncedCalls.length, 1)
      assert.equal(syncedCalls[0]?.address, evm(701))
      assert.equal(syncedCalls[0]?.storageOrigin, 'sheet')
      console.log('PASS: Saved match calls syncBalanceFn with storageOrigin while Local only match sets skipPersist and skips syncBalanceFn')
    } finally {
      vanityRoot.unmount(); await flushAsyncTicks(25); vanityEl.remove()
    }
  } finally {
    for (const addr of checkedForRefund) refundAddressCheckQuota('ethereum', addr)
    setConfiguredHourlyCheckCap('unlimited')
    await flushAsyncTicks(4)
    globalThis.fetch = originalFetch
    useBackgroundTaskStore.getState().configureRuntimeDeps(null)
    dom.cleanup()
  }
}

main()

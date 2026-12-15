// scripts/test-wallet-balance-background.tsx — Offline React+DOM test proving background Wallets balance check runs 50-address batches while keeping table, filters, and dialogs interactive
import assert from 'node:assert/strict'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { createRoot } from 'react-dom/client'
import { HeaderTasksChip } from '@/components/layout/header-tasks-chip'
import { SheetWalletsBar } from '@/components/vault/sheet-wallets-bar'
import { VaultList } from '@/components/vault/vault-list'
import { clearPendingTasksSnapshot, savePendingTasksSnapshot } from '@/lib/tasks/task-manager-storage'
import { createTaskRecord } from '@/lib/tasks/task-manager-helpers'
import { useBackgroundTaskStore } from '@/store/background-tasks'
import { useWalletStore } from '@/store/wallets'
import type { TrackedAddress } from '@/types/wallet'
import { findButtonByText, flushAsyncTicks, setupHappyDomEnv, triggerReactInputChange } from './test-dom-env'

const mockRouter = { back: () => {}, forward: () => {}, refresh: () => {}, push: () => {}, replace: () => {}, prefetch: () => {} }
const evm = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const makeTracked = (n: number): TrackedAddress => ({
  id: `trk-${n}`,
  label: `Wallet-${String(n).padStart(3, '0')}`,
  address: evm(n),
  chain: 'ethereum',
  chains: ['ethereum'],
  chainFamily: 'evm',
  type: 'watch',
  storageOrigin: 'mongodb',
  derivationPath: 'watch:CheckTest',
  tracked: false,
  createdAt: new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString(),
})

async function main(): Promise<void> {
  const dom = setupHappyDomEnv({ width: 390, height: 844 })
  const originalFetch = globalThis.fetch
  let sheetCalls = 0
  let allowSheetCheck = false
  const toasts: string[] = []

  globalThis.fetch = async (input, init): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (/\/api\/sheets|script\.google/i.test(url)) {
      sheetCalls += 1
      assert(allowSheetCheck, `Unexpected Sheets call in MongoDB/reload mode: ${url}`)
      const parsed: unknown = JSON.parse(String(init?.body ?? '{}'))
      const action = isRec(parsed) ? parsed.action : ''
      if (action === 'listForCheck') {
        const excluded = isRec(parsed) && Array.isArray(parsed.excludeIds) ? parsed.excludeIds : []
        const items = excluded.includes('sh-1')
          ? []
          : [{ walletId: 'sh-1', address: evm(901), chain: 'ethereum', family: 'evm', label: 'Sheet-One', storageOrigin: 'sheet' }]
        return new Response(JSON.stringify({ ok: true, items }), { status: 200 })
      }
      return new Response(JSON.stringify({ ok: true, updatedCount: 1, failedCount: 0, failures: [] }), { status: 200 })
    }
    if (url.includes('/api/auth/session')) {
      return new Response(JSON.stringify({ ok: true, authenticated: true }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: true, wallets: [], lists: [], entries: [] }), { status: 200 })
  }

  try {
    await clearPendingTasksSnapshot({ indexedDB: null, localStorage: globalThis.localStorage })
    globalThis.localStorage.setItem('ledgerly.storage.mode.v1', JSON.stringify({ wallets: 'mongodb', vanity: 'mongodb', wordlist: 'mongodb' }))
    const seededTracked = Array.from({ length: 55 }, (_, idx) => makeTracked(idx + 1))
    useWalletStore.setState({ wallets: [], trackedAddresses: seededTracked })
    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, pausedByVisibility: false, latestBalanceUpdates: {} })

    const checkedAddresses: string[] = []
    useBackgroundTaskStore.getState().configureRuntimeDeps({
      storageDeps: { indexedDB: null, localStorage: globalThis.localStorage },
      tickMs: 5,
      syncBalanceFn: async () => true,
      fetchBalanceFn: async ({ address, chain }) => {
        checkedAddresses.push(address.toLowerCase())
        const nowIso = new Date().toISOString()
        if (address.toLowerCase() === evm(55)) {
          return {
            eth: '1.25', usdt: '0', usdc: '0', symbol: 'ETH', status: 'OK', isRefreshing: false,
            errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: 1,
            snapshot: { eth: { raw: '1250000000000000000', formatted: '1.25' }, usdt: { raw: '0', formatted: '0' }, usdc: { raw: '0', formatted: '0' }, chain, symbol: 'ETH', status: 'ok', endpoint: 'https://rpc.mock', blockNumber: 1, checkedAt: nowIso },
          }
        }
        if (address.toLowerCase() === evm(54)) {
          return { eth: null, usdt: null, usdc: null, symbol: 'ETH', status: 'Offline', isRefreshing: false, errorTooltip: 'RPC timeout', updatedAt: nowIso, isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: null }
        }
        return {
          eth: '0', usdt: '0', usdc: '0', symbol: 'ETH', status: 'OK', isRefreshing: false,
          errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: 1,
          snapshot: { eth: { raw: '0', formatted: '0' }, usdt: { raw: '0', formatted: '0' }, usdc: { raw: '0', formatted: '0' }, chain, symbol: 'ETH', status: 'ok', endpoint: 'https://rpc.mock', blockNumber: 1, checkedAt: nowIso },
        }
      },
    })

    const container = dom.doc.createElement('div')
    dom.doc.body.appendChild(container)
    const root = createRoot(container)
    root.render(
      <AppRouterContext.Provider value={mockRouter}>
        <div>
          <HeaderTasksChip />
          <VaultList onToast={(k, m) => toasts.push(`${k}:${m}`)} />
        </div>
      </AppRouterContext.Provider>,
    )
    await flushAsyncTicks(40)

    const toggleBtn = findButtonByText(container, 'Check balances')
    assert(toggleBtn !== null && toggleBtn.className.includes('min-h-[44px]'))
    toggleBtn.click()
    await flushAsyncTicks(20)

    const runBtn = findButtonByText(container, /^Run$/)
    assert(runBtn !== null && runBtn.disabled === false)
    runBtn.click()

    // Wait for batch 1 (50 addresses) to complete while entering 60s cooldown before batch 2 (5 remaining)
    for (let i = 0; i < 80 && (useBackgroundTaskStore.getState().tasks[0]?.checked ?? 0) < 50; i += 1) await sleep(10)
    await flushAsyncTicks(30)
    const midTask = useBackgroundTaskStore.getState().tasks[0]
    assert(midTask !== undefined && midTask.type === 'wallet-balance-check')
    assert.equal(midTask.status, 'running')
    assert.equal(midTask.checked, 50)
    assert.equal(midTask.total, 55)
    assert(midTask.nextBatchInSec > 0, 'Expected cooldown countdown after batch 1')
    assert(container.textContent?.includes('1.25 ETH'), 'Expected batch 1 live row balance patch in DOM')
    console.log('PASS: batch 1 (50/55) patched live table rows and entered 60s cooldown')

    // Keep table, filters, selection, and Scope controls interactive during active check
    const searchInput = container.querySelector('input[type="search"]')
    assert(searchInput instanceof globalThis.HTMLInputElement && searchInput.disabled === false)
    triggerReactInputChange(searchInput, 'Wallet-001')
    await flushAsyncTicks(20)
    assert(container.textContent?.includes('Wallet-001') && !container.textContent?.includes('Wallet-003'))
    triggerReactInputChange(searchInput, '')
    await flushAsyncTicks(20)

    const filtersBtn = findButtonByText(container, 'Filters')
    const scopeSelect = container.querySelector('select[aria-label="Check balances scope"]')
    const firstRowBox = container.querySelector('tbody input[type="checkbox"]')
    assert(filtersBtn !== null && filtersBtn.disabled === false)
    assert(scopeSelect instanceof globalThis.HTMLSelectElement && scopeSelect.disabled === false)
    assert(firstRowBox instanceof globalThis.HTMLInputElement && firstRowBox.disabled === false)
    firstRowBox.click()
    await flushAsyncTicks(20)
    const selCheckBtn = findButtonByText(container, 'Check selected (1)')
    assert(selCheckBtn !== null && selCheckBtn.disabled === false && selCheckBtn.className.includes('min-h-[44px]'))
    console.log('PASS: search filter, Scope select, row checkboxes, and Check selected remain interactive during running check')

    // Open Header "Tasks" chip (44px+ controls) and click "Check now" to run batch 2 immediately
    const tasksChip = findButtonByText(container, /^Tasks · 50\/55/)
    assert(tasksChip !== null && tasksChip.className.includes('min-h-[44px]'))
    tasksChip.click()
    await flushAsyncTicks(20)
    const dialogEl = dom.doc.querySelector('[aria-label="Background tasks panel"]')
    assert(dialogEl !== null)
    const checkNowBtn = findButtonByText(dialogEl, 'Check now')
    assert(checkNowBtn !== null && checkNowBtn.className.includes('min-h-[44px]'))
    checkNowBtn.click()

    for (let i = 0; i < 80 && useBackgroundTaskStore.getState().tasks[0]?.status !== 'done'; i += 1) await sleep(10)
    await flushAsyncTicks(30)
    const doneTask = useBackgroundTaskStore.getState().tasks[0]
    assert.equal(doneTask?.status, 'done')
    assert.equal(doneTask?.checked, 55)
    assert.equal(doneTask?.funded, 1)
    assert.equal(doneTask?.errors, 1)
    assert.equal(checkedAddresses.length, 55)
    assert(toasts.some((t) => t.includes('55 checked, 1 funded, 1 errors')), `Expected summary toast, got ${JSON.stringify(toasts)}`)
    assert.equal(sheetCalls, 0, 'MongoDB check must never call Sheets')
    console.log('PASS: Check now completed batch 2 (55 checked, 1 funded, 1 errors), emitted summary toast, zero Sheets calls')

    // Reload resume prompt verification (still zero Sheets calls)
    const pendingTask = createTaskRecord({
      id: 'tsk-reload-bal',
      type: 'wallet-balance-check',
      label: 'Not checked balances (2)',
      scopeKey: 'wallet-balance-check:reload-test',
      items: [{ address: evm(10), chain: 'ethereum', id: 'trk-10', chainFamily: 'evm' }],
    })
    await savePendingTasksSnapshot([pendingTask], { indexedDB: null, localStorage: globalThis.localStorage })
    await useBackgroundTaskStore.getState().hydrateReloadTasks()
    await flushAsyncTicks(20)
    assert(container.textContent?.includes('Resume pending task after reload'))
    const dismissBtn = findButtonByText(container, 'Dismiss')
    assert(dismissBtn !== null && dismissBtn.className.includes('min-h-[44px]'))
    dismissBtn.click()
    await flushAsyncTicks(20)
    assert.equal(sheetCalls, 0)

    // Sheet storage mode reuses sheetListForCheck ONLY when user explicitly starts Check
    const sheetContainer = dom.doc.createElement('div')
    dom.doc.body.appendChild(sheetContainer)
    const sheetRoot = createRoot(sheetContainer)
    useBackgroundTaskStore.setState({ tasks: [], completionToast: null })
    sheetRoot.render(
      <SheetWalletsBar
        storageMode="sheet" targetChain="ethereum" customRpcUrl="" onCustomRpcUrlChange={() => {}}
        pauseBetweenBatchesSec={60} onPauseBetweenBatchesChange={() => {}} hourlyQuotaLeft={500}
        onQuotaConfigChange={() => {}} cooldownSec={0} trackedCount={0} selectedCount={0}
      />,
    )
    await flushAsyncTicks(20)
    assert.equal(sheetCalls, 0, 'Mounting SheetWalletsBar must not call Sheets in background')
    allowSheetCheck = true
    const shToggle = findButtonByText(sheetContainer, 'Check balances')
    assert(shToggle !== null)
    shToggle.click()
    await flushAsyncTicks(20)
    const shRun = findButtonByText(sheetContainer, /^Run$/)
    assert(shRun !== null)
    shRun.click()
    for (let i = 0; i < 80 && useBackgroundTaskStore.getState().tasks[0]?.status !== 'done'; i += 1) await sleep(10)
    assert(sheetCalls >= 1, 'Explicit Sheet mode Check must use sheetListForCheck')
    assert(useBackgroundTaskStore.getState().latestBalanceUpdates[`ethereum:${evm(901)}`] !== undefined)
    console.log('PASS: Reload resume prompt verified & Sheet mode reused sheetListForCheck only on explicit start')

    sheetRoot.unmount()
    root.unmount()
    await flushAsyncTicks(25)
  } finally {
    globalThis.fetch = originalFetch
    dom.cleanup()
  }
}

main().catch((err) => { console.error(err); process.exit(1) })

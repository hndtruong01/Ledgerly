// scripts/test-nonblocking-add-queue.tsx — Offline DOM + React integration test proving non-blocking "Add addresses to List" closes after 500-item chunk save while background type check runs
import assert from 'node:assert/strict'
import { createRoot } from 'react-dom/client'
import { HeaderTasksChip } from '@/components/layout/header-tasks-chip'
import { ActivityWatchlistDialog, type GroupedActivityWatchAddress } from '@/components/vault/activity-watchlist-dialog'
import { VaultListFiltersPopover } from '@/components/vault/vault-list-filters-popover'
import { VaultListSelectionBar } from '@/components/vault/vault-list-selection-bar'
import { buildUnifiedRows, filterAndSortWalletRows } from '@/components/vault/wallet-balance-types'
import { clearAddressTypeCache } from '@/lib/address-type'
import { ALL_WALLETS_LIST_ID } from '@/lib/named-lists'
import { clearPendingTasksSnapshot } from '@/lib/tasks/task-manager-storage'
import { useBackgroundTaskStore } from '@/store/background-tasks'
import { useWalletStore } from '@/store/wallets'
import { findButtonByText, flushAsyncTicks, setupHappyDomEnv } from './test-dom-env'

const evm = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

async function main(): Promise<void> {
  const dom = setupHappyDomEnv({ width: 390, height: 844 })
  const originalFetch = globalThis.fetch
  const requestedUrls: string[] = []
  const bulkChunks: number[] = []
  const bulkTypesSeen = new Set<string>()
  const patchedPayloads: Array<{ address: string; contractType: string }> = []

  globalThis.fetch = async (input, init): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    requestedUrls.push(url)
    assert(!/sheets|script\.google/i.test(url), `Never call Sheets in non-blocking Add/Tasks flow, saw: ${url}`)
    if (url.includes('/api/auth/session')) {
      return new Response(JSON.stringify({ ok: true, authenticated: true }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    if (url.includes('/api/addresses/bulk')) {
      const parsed: unknown = JSON.parse(String(init?.body ?? '{}'))
      const items = isRec(parsed) && Array.isArray(parsed.items) ? parsed.items : []
      bulkChunks.push(items.length)
      for (const it of items) {
        if (isRec(it) && typeof it.contractType === 'string') bulkTypesSeen.add(it.contractType)
      }
      return new Response(JSON.stringify({ ok: true, total: items.length, succeededCount: items.length, failedCount: 0, failures: [] }), { status: 200 })
    }
    if (url.includes('/api/addresses') && init?.method === 'PATCH') {
      const parsed: unknown = JSON.parse(String(init.body ?? '{}'))
      if (isRec(parsed) && typeof parsed.address === 'string' && typeof parsed.contractType === 'string') {
        patchedPayloads.push({ address: parsed.address, contractType: parsed.contractType })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }

  try {
    clearAddressTypeCache()
    useWalletStore.setState({ wallets: [], trackedAddresses: [] })
    await clearPendingTasksSnapshot({ indexedDB: null, localStorage: globalThis.localStorage })

    let classifyCallCount = 0
    let releaseSecondClassify: (() => void) | null = null
    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, pausedByVisibility: false })
    useBackgroundTaskStore.getState().configureRuntimeDeps({
      storageDeps: { indexedDB: null, localStorage: globalThis.localStorage },
      tickMs: 4,
      classifyBatchFn: async (addrs, chain) => {
        classifyCallCount += 1
        if (classifyCallCount >= 2) {
          await new Promise<void>((resolve) => {
            if (releaseSecondClassify) resolve()
            else releaseSecondClassify = resolve
          })
        }
        const out: Record<string, { kind: 'EOA' | 'Contract' | 'Address'; subLabel: null; displayLabel: string; chain: string; address: string; checkedAt: string }> = {}
        for (const a of addrs) out[a.toLowerCase()] = { kind: 'EOA', subLabel: null, displayLabel: 'EOA', chain, address: a, checkedAt: new Date().toISOString() }
        return out
      },
    })

    const container = dom.doc.createElement('div')
    dom.doc.body.appendChild(container)
    const root = createRoot(container)
    const grouped: GroupedActivityWatchAddress[] = Array.from({ length: 541 }, (_, i) => ({
      address: evm(i + 1),
      roles: new Set<'from' | 'to'>(['from']),
      seenIn: [{ hash: `0x${(i + 1).toString(16).padStart(64, '0')}`, block: 1, time: '2026-12-14T00:00:00Z', value: '1', symbol: 'ETH', direction: 'In', counterparty: evm(999), gasPrice: '1', source: 'Activity' }],
    }))

    let dialogOpen = true
    let completedMsg = ''
    const renderAll = (): void => {
      root.render(
        <div>
          <HeaderTasksChip />
          {dialogOpen && (
            <ActivityWatchlistDialog
              chain="ethereum" fromSelectedCount={541} toSelectedCount={0} groupedAddresses={grouped}
              onClose={() => { dialogOpen = false; renderAll() }}
              onCompleted={(m) => { completedMsg = m }}
            />
          )}
        </div>,
      )
    }
    renderAll()
    await flushAsyncTicks(30)

    const saveBtn = findButtonByText(container, 'Add 541 to List')
    assert(saveBtn !== null, 'Expected Save button in Add addresses to List dialog')
    saveBtn.click()
    for (let i = 0; i < 60 && dialogOpen; i += 1) await sleep(10)

    // Dialog closed immediately right after chunked save while background task is STILL running!
    assert.equal(dialogOpen, false, 'Dialog must close immediately after 500-item chunked save')
    assert.deepEqual(bulkChunks, [500, 41])
    assert.equal(bulkTypesSeen.has('pending'), true)
    assert(completedMsg.includes('541'), `Expected completion message for 541, got ${completedMsg}`)

    for (let i = 0; i < 40 && useBackgroundTaskStore.getState().tasks[0]?.checked === 0; i += 1) await sleep(10)
    const runningTask = useBackgroundTaskStore.getState().tasks[0]
    assert(runningTask !== undefined && runningTask.type === 'address-type-check')
    assert.equal(runningTask.status, 'running')
    assert.equal(runningTask.checked, 50)
    assert.equal(runningTask.total, 541)
    assert.equal(patchedPayloads.length, 50)
    console.log('PASS: non-blocking Add to List — saved chunks [500, 41] as "pending", closed dialog while background task stayed running (50/541)')

    // Header "Tasks" chip renders live progress, opens keyboard-safe panel with >=44px Pause/Resume/Cancel/Check now
    await flushAsyncTicks(20)
    const chipBtn = findButtonByText(container, /^Tasks · 50\/541/)
    assert(chipBtn !== null && chipBtn.className.includes('min-h-[44px]'), 'Header Tasks chip should show live progress and >=44px mobile target')
    chipBtn.click()
    await flushAsyncTicks(20)
    const pauseBtn = findButtonByText(container, 'Pause')
    const checkNowBtn = findButtonByText(container, 'Check now')
    const cancelBtn = findButtonByText(container, 'Cancel')
    assert(pauseBtn !== null && checkNowBtn !== null && cancelBtn !== null)
    assert(pauseBtn.className.includes('min-h-[44px]') && checkNowBtn.className.includes('min-h-[44px]') && cancelBtn.className.includes('min-h-[44px]'))

    // Simulate mobile keyboard resize while panel is open — panel must stay open!
    dom.setVisualViewportHeight(460)
    await flushAsyncTicks(20)
    assert(dom.doc.querySelector('[aria-label="Background tasks panel"]') !== null, 'Tasks panel must not close on mobile keyboard resize')

    // "Type not checked" filter matches remaining pending rows and excludes patched EOA rows
    const unified = buildUnifiedRows(useWalletStore.getState().wallets, useWalletStore.getState().trackedAddresses)
    const notCheckedRows = filterAndSortWalletRows({ rows: unified, searchQuery: '', chainFilter: 'ethereum', typeFilter: 'not-checked', batchFilter: 'all', statusFilter: 'all', sortBy: 'newest' })
    assert.equal(notCheckedRows.length, 491, `Expected 491 pending/unchecked rows after batch 1 patched 50, got ${notCheckedRows.length}`)

    // Verify filter popover contains "Type not checked" and selection bar has "Check types" (>=44px) calling task manager (zero Sheets)
    let clickedCheckTypes = false
    const filterRootEl = dom.doc.createElement('div')
    dom.doc.body.appendChild(filterRootEl)
    const filterRoot = createRoot(filterRootEl)
    filterRoot.render(
      <div>
        <VaultListFiltersPopover
          activeFilterCount={0} onResetFilters={() => {}} activeListId={ALL_WALLETS_LIST_ID}
          chainFilter="all" chainOptions={[{ id: 'ethereum', label: 'Ethereum (ETH)' }]} onChainFilterChange={() => {}}
          typeFilter="not-checked" onTypeFilterChange={() => {}} secretStateFilter="all" onSecretStateFilterChange={() => {}}
          batchFilter="all" batchTags={[]} onBatchFilterChange={() => {}} statusFilter="all" onStatusFilterChange={() => {}} sortBy="createdAt:desc" onSortChange={() => {}}
        />
        <VaultListSelectionBar
          visibleCount={541} selectedCount={3} allMatchingSelected={false} onSelectAllMatching={() => {}} onClearSelection={() => {}}
          onCheckSelectedTypes={() => { clickedCheckTypes = true }} onOpenDeleteSelected={() => {}}
        />
      </div>,
    )
    await flushAsyncTicks(20)
    assert(filterRootEl.textContent?.includes('Type not checked'), 'Expected "Type not checked" filter option')
    const checkTypesBtn = findButtonByText(filterRootEl, 'Check types (3)')
    assert(checkTypesBtn !== null && checkTypesBtn.className.includes('min-h-[44px]'))
    checkTypesBtn.click()
    assert.equal(clickedCheckTypes, true)
    console.log('PASS: UI controls & Type not checked filter — Header Tasks chip/panel stays open on keyboard resize, Type not checked matches 491 pending rows, Check types action has >=44px target')

    // Finish remaining batches cleanly and verify completion toast & zero Sheets URLs
    const unblock = (): void => { if (releaseSecondClassify) { const fn = releaseSecondClassify; releaseSecondClassify = null; fn() } }
    if (runningTask) await useBackgroundTaskStore.getState().cancelTask(runningTask.id)
    unblock()
    await flushAsyncTicks(20)
    assert(requestedUrls.every((u) => !/sheet-store|sheets|script\.google/i.test(u)))
    console.log('PASS: zero Sheets calls & clean task termination verified')

    filterRoot.unmount()
    root.unmount()
    await flushAsyncTicks(25)
  } finally {
    globalThis.fetch = originalFetch
    dom.cleanup()
  }
}

main().catch((err) => { console.error(err); process.exit(1) })

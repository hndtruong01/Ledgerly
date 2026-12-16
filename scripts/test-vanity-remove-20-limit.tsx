// scripts/test-vanity-remove-20-limit.tsx — Offline test verifying removal of the 20-item check cap and x/20 UI counters while preserving 500-pattern, 9-position, and stop limits
import assert from 'node:assert/strict'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { clearPendingTasksSnapshot } from '@/lib/tasks/task-manager-storage'
import { feasibilityForPattern } from '@/lib/vanity-positions/feasibility'
import { compileVanityConfig, type VanityPatternInput } from '@/lib/vanity-rules'
import { sanitizeVanitySharedPlanPayload } from '@/lib/vanity-shared-plan'
import { useBackgroundTaskStore } from '@/store/background-tasks'
import { useWalletStore } from '@/store/wallets'
import { findButtonByText, flushAsyncTicks, setupHappyDomEnv } from './test-dom-env'

const mockRouter = { back: () => {}, forward: () => {}, refresh: () => {}, push: () => {}, replace: () => {}, prefetch: () => {} }
const evm = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`, sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms)), noop = (): void => {}

async function main(): Promise<void> {
  const dom = setupHappyDomEnv({ width: 1280, height: 900 })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (url.includes('/api/')) return new Response(JSON.stringify({ ok: true, items: [], total: 0, complete: true, wallets: [], lists: [], entries: [] }), { status: 200 })
    throw new Error(`Unexpected live network request in offline test: ${url}`)
  }

  try {
    const [{ createRoot }, { renderToStaticMarkup }, { VanityResultsList }, { VanityResultsToolbar }, { VanityHistoryExpandedRow }, { BatchGeneratorToolbar }, { getEvmRegistryChains }] = await Promise.all([
      import('react-dom/client'), import('react-dom/server'), import('@/components/vault/vanity-results-list'),
      import('@/components/vault/vanity-results-toolbar'), import('@/components/vault/vanity-history-expanded-row'),
      import('@/components/vault/batch-generator-toolbar'), import('@/lib/chains/registry'),
    ])

    await clearPendingTasksSnapshot({ indexedDB: null, localStorage: globalThis.localStorage })
    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, pausedByVisibility: false, latestBalanceUpdates: {} })
    const checkedAddresses: string[] = []
    let syncPersistCalls = 0
    useBackgroundTaskStore.getState().configureRuntimeDeps({
      storageDeps: { indexedDB: null, localStorage: globalThis.localStorage },
      tickMs: 5,
      syncBalanceFn: async () => { syncPersistCalls += 1; return true },
      fetchBalanceFn: async ({ address }) => {
        checkedAddresses.push(address.toLowerCase())
        return {
          eth: address.toLowerCase() === evm(25) ? '0.5' : '0', usdt: '0', usdc: '0', symbol: 'ETH',
          status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: new Date().toISOString(),
          isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: 1,
        }
      },
    })

    // Case 1: More than 20 items accepted & routed through background task manager (50/batch, 60s cadence)
    const matches55 = Array.from({ length: 55 }, (_, i) => ({
      id: `match-${i + 1}`, address: evm(i + 1), matchedPattern: '0000', matchedLabel: 'zeros',
      highlightRanges: [[2, 6]] as Array<[number, number]>, attempts: 100 + i, elapsedMs: 10, syncStatus: 'Local only' as const,
    }))
    const container = dom.doc.createElement('div')
    dom.doc.body.appendChild(container)
    const root = createRoot(container)
    root.render(<AppRouterContext.Provider value={mockRouter}><VanityResultsList results={matches55} onClearResults={noop} /></AppRouterContext.Provider>)
    await flushAsyncTicks(6)

    const selectAllBtn = findButtonByText(container, 'Select all (55)')
    assert.ok(selectAllBtn, 'Select all (55) button should render')
    selectAllBtn.click()
    await flushAsyncTicks(4)

    const checkBtn = findButtonByText(container, 'Check selected (55)')
    assert.ok(checkBtn, 'Check selected (55) button should render without /20 cap')
    assert.equal(/\d+\s*\/\s*20\b/.test(container.textContent ?? ''), false)
    checkBtn.click()

    let taskId = ''
    for (let i = 0; i < 40; i += 1) {
      await sleep(10)
      const active = useBackgroundTaskStore.getState().tasks.find((t) => t.type === 'wallet-balance-check')
      if (active && active.checked >= 50) { taskId = active.id; break }
    }
    const afterBatch1 = useBackgroundTaskStore.getState().tasks.find((t) => t.id === taskId)
    assert.ok(afterBatch1 && afterBatch1.total === 55 && afterBatch1.totalBatches === 2 && afterBatch1.cooldownSec === 60)
    assert.equal(afterBatch1.checked, 50)
    assert.equal(afterBatch1.pendingItems.length, 5)
    assert.equal(syncPersistCalls, 0)

    useBackgroundTaskStore.getState().checkNowTask(taskId)
    for (let i = 0; i < 40; i += 1) {
      await sleep(10)
      if (useBackgroundTaskStore.getState().tasks.find((t) => t.id === taskId)?.status === 'done') break
    }
    assert.equal(checkedAddresses.length, 55)
    assert.equal(useBackgroundTaskStore.getState().latestBalanceUpdates[`ethereum:${evm(25)}`]?.eth, '0.5')
    root.unmount()
    await flushAsyncTicks(4)
    container.remove()
    console.log('PASS: more than 20 items accepted — 55 vanity matches enqueue via background tasks (50/batch, 60s cadence) and execute all 55 checks')

    // Case 2: No x/20 text rendered across VanityResultsToolbar, BatchGeneratorToolbar, and VanityHistoryExpandedRow
    const chains = getEvmRegistryChains([])
    const vanityToolbarHtml = renderToStaticMarkup(
      <AppRouterContext.Provider value={mockRouter}>
        <VanityResultsToolbar
          sortedCount={25} totalCount={25} remainingChecks={60} statusNote={null} labelPrefix="Vanity-" onLabelPrefixChange={noop}
          chain="ethereum" onChainChange={noop} evmChains={chains} typeFilter="all" onTypeFilterChange={noop} allSelected selectedCount={25}
          onToggleSelectAll={noop} isCheckingTypes={false} virtualizedRowsCount={25} onCheckPageTypes={noop} includeTokens={false}
          onIncludeTokensChange={noop} isGeneratorRunning={false} isCheckingBatch={false} onCheckSelected={noop} onSaveSelected={noop} onClear={noop}
        />
      </AppRouterContext.Provider>,
    )
    assert.ok(vanityToolbarHtml.includes('Check selected (25)') && !/\d+\s*\/\s*20\b/.test(vanityToolbarHtml))

    const wordlistToolbarHtml = renderToStaticMarkup(
      <AppRouterContext.Provider value={mockRouter}>
        <BatchGeneratorToolbar
          totalCount={35} totalGeneratedCount={35} filteredCount={35} selectedCount={35} unsavedSelectedCount={35} savedRowCount={0}
          showBalance searchQuery="" selectedChain="ethereum" chains={chains} includeTokens={false} hasActiveReveal={false} copiedId={null}
          isUnlocked isGeneratorRunning={false} isCheckingBalances={false} hourlyRemaining={60} pendingExportAction={null}
          onToggleShowBalance={noop} onChangeSearchQuery={noop} onSelectFirstN={noop} onSelectVisible={noop} onInvertSelection={noop}
          onSelectChain={noop} onToggleIncludeTokens={noop} onCheckSelectedBalances={noop} onHideActiveReveal={noop}
          onRequestExport={noop} onConfirmExportAll={noop} onCancelExportAll={noop} onSaveSelected={noop} onClear={noop}
        />
      </AppRouterContext.Provider>,
    )
    assert.ok(wordlistToolbarHtml.includes('Check selected (35)') && !/\d+\s*\/\s*20\b/.test(wordlistToolbarHtml) && !wordlistToolbarHtml.includes('max 20 per click'))

    useWalletStore.setState({
      wallets: [],
      trackedAddresses: Array.from({ length: 25 }, (_, i) => ({
        id: `rw-${i + 1}`, label: `Run-${i + 1}`, chain: 'ethereum', chains: ['ethereum'], chainFamily: 'evm' as const,
        address: evm(200 + i), type: 'watch' as const, derivationPath: 'watch:RunTest', tracked: false,
        runId: 'run-test-25', createdAt: '2026-12-16T00:00:00Z',
      })),
    })
    const runEl = dom.doc.createElement('div')
    dom.doc.body.appendChild(runEl)
    const runRoot = createRoot(runEl)
    runRoot.render(
      <AppRouterContext.Provider value={mockRouter}>
        <VanityHistoryExpandedRow
          run={{
            id: 'run-test-25', timestamp: '2026-12-16T00:00:00Z', mode: 'key', source: 'vanity', origin: 'mongodb', patternSummary: '0000',
            attempts: 1000, durationMs: 100, durationSec: 0.1, speed: 10, matchCount: 25, savedCount: 25, stopReason: 'Target matches reached',
            workerCount: 2, stopMode: 'matches', targetMatches: 25, targetSeconds: 30, maxRunMinutes: 10, maxAttemptsCap: 100000, patterns: [],
          }}
        />
      </AppRouterContext.Provider>,
    )
    await flushAsyncTicks(6)
    const selectAllRunInput = runEl.querySelector('input[aria-label="Select all run wallets"]')
    assert.ok(selectAllRunInput instanceof HTMLElement)
    selectAllRunInput.click()
    await flushAsyncTicks(4)
    assert.ok(findButtonByText(runEl, 'Check selected (25)') && !/\d+\s*\/\s*20\b/.test(runEl.textContent ?? ''))
    runRoot.unmount()
    await flushAsyncTicks(4)
    runEl.remove()
    console.log('PASS: no x/20 text rendered — VanityResultsToolbar, BatchGeneratorToolbar, and VanityHistoryExpandedRow render Check selected (N) without /20')

    // Case 3: 501 patterns still rejected, 9-position feasibility block & stop limits preserved
    const patterns501: VanityPatternInput[] = Array.from({ length: 501 }, (_, i) => ({ id: `p-${i}`, mode: 'prefix', prefix: i.toString(16).padStart(4, '0'), suffix: '' }))
    const compiled501 = compileVanityConfig({ patterns: patterns501 })
    assert.equal(compiled501.valid, false)
    assert.match(compiled501.error ?? '', /Maximum of 500 patterns/i)

    const plan501 = sanitizeVanitySharedPlanPayload({ patterns: patterns501, options: { stopMode: 'duration', targetMatches: 7, maxRunMinutes: 15, maxAttemptsCap: 500_000 } })
    assert.equal(plan501.ok, false)
    if (!plan501.ok) assert.match(plan501.error, /Maximum of 500 patterns/i)

    const over9Fixed = compileVanityConfig({
      patterns: [{ id: 'fixed-10', mode: 'fixed-positions', prefix: '', suffix: '', fixedPositions: { 0: 'a', 1: 'b', 2: 'c', 3: 'd', 4: 'e', 5: 'f', 6: '0', 7: '1', 8: '2', 9: '3' } }],
    })
    assert.equal(over9Fixed.exceedsWarningThreshold, true)
    assert.ok((over9Fixed.nearImpossibleWarnings?.length ?? 0) > 0)
    const feas10 = feasibilityForPattern({ positionCount: 10, probability: over9Fixed.combinedProbability })
    assert.equal(feas10.band, 'red')
    assert.equal(feas10.positionCount, 10)

    const planStopLimits = sanitizeVanitySharedPlanPayload({ patterns: [patterns501[0]], options: { stopMode: 'matches', targetMatches: 12, maxRunMinutes: 25, maxAttemptsCap: 2_000_000 } })
    assert.equal(planStopLimits.ok, true)
    if (planStopLimits.ok) {
      assert.equal(planStopLimits.payload.options.targetMatches, 12)
      assert.equal(planStopLimits.payload.options.maxRunMinutes, 25)
      assert.equal(planStopLimits.payload.options.maxAttemptsCap, 2_000_000)
    }
    console.log('PASS: 501 patterns still rejected — 500-pattern cap, 9-position feasibility block, and stop limits remain enforced')
  } finally {
    await flushAsyncTicks(4)
    globalThis.fetch = originalFetch
    useBackgroundTaskStore.getState().configureRuntimeDeps(null)
    dom.cleanup()
  }
}

main()

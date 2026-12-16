# Vanity & Generator 20-Item Balance Check Cap Removal Report

Generated: `2026-12-16T15:21:57Z`

---

## 1. Pre-Edit `grep -rn` Findings & Enforced Limits

### Literal `grep -rn` Output (Before Edits)

```text
$ grep -rnE 'MAX_CHECK_PER_CLICK|MAX_GENERATE_CHECK_PER_CLICK|MAX_RUN_WALLETS_CHECK_PER_CLICK|maxCheckPerClick|max 20 per click|20-wallet' components/vault lib store; echo EXIT:$?
components/vault/vanity-results-toolbar.tsx:41:  maxCheckPerClick: number
components/vault/vanity-results-toolbar.tsx:58:  includeTokens, onIncludeTokensChange, isGeneratorRunning, isCheckingBatch, isBulkSaving = false, maxCheckPerClick,
components/vault/vanity-results-toolbar.tsx:69:        : `Check balances for ${Math.min(selectedCount, maxCheckPerClick)} selected match(es)`
components/vault/vanity-results-toolbar.tsx:156:              <span>Check selected ({Math.min(selectedCount, maxCheckPerClick)}/{maxCheckPerClick})</span>
components/vault/vanity-results-list.tsx:40:const MAX_CHECK_PER_CLICK = 20, ROW_HEIGHT_PX = 56, OVERSCAN_ROWS = 6, VIEWPORT_HEIGHT_PX = 480
components/vault/vanity-results-list.tsx:127:    const picked = sortedResults.filter((r) => selectedIds.has(r.id)).slice(0, MAX_CHECK_PER_CLICK); if (picked.length === 0) return
components/vault/vanity-results-list.tsx:166:        isGeneratorRunning={isGeneratorRunning} isCheckingBatch={isCheckingBatch} isBulkSaving={isBulkSaving} maxCheckPerClick={MAX_CHECK_PER_CLICK} onCheckSelected={() => void handleCheckSelected()} onSaveSelected={(w, listId) => void handleSaveSelected(w, listId)} onClear={() => { setSelectedIds(new Set()); setRevealedId(null); onClearResults() }}
components/vault/use-run-wallets-controller.ts:16:export const RUN_WALLETS_INITIAL_LIMIT = 50, RUN_WALLETS_PAGE_LIMIT = 200, MAX_RUN_WALLETS_CHECK_PER_CLICK = 20
components/vault/use-run-wallets-controller.ts:146:    const picked = allMergedWallets.filter((w) => selectedIds.has(w.id)).slice(0, MAX_RUN_WALLETS_CHECK_PER_CLICK)
components/vault/vanity-history-expanded-row.tsx:7:import { MAX_RUN_WALLETS_CHECK_PER_CLICK, RUN_WALLETS_PAGE_LIMIT, useRunWalletsController } from '@/components/vault/use-run-wallets-controller'
components/vault/vanity-history-expanded-row.tsx:80:                <RefreshCw className={`w-3 h-3 ${isCheckingBatch ? 'animate-spin' : ''}`} /><span>{isCheckingBatch ? 'Checking…' : `Check selected (${Math.min(selectedIds.size, MAX_RUN_WALLETS_CHECK_PER_CLICK)}/${MAX_RUN_WALLETS_CHECK_PER_CLICK})`}</span>
components/vault/batch-generator-toolbar.tsx:10:export const MAX_GENERATE_CHECK_PER_CLICK = 20
components/vault/batch-generator-toolbar.tsx:45:  const checkBatchCount = Math.min(selectedCount, MAX_GENERATE_CHECK_PER_CLICK)
components/vault/batch-generator-toolbar.tsx:50:  const checkTooltip = selectedCount === 0 ? 'Tick rows to check' : isGeneratorRunning ? 'Stop generator before checking balances' : `Check balances for ${checkBatchCount} ticked row(s) (max 20 per click)`
components/vault/batch-generator-toolbar.tsx:158:              <span>{isCheckingBalances ? 'Checking…' : `Check selected (${checkBatchCount}/${MAX_GENERATE_CHECK_PER_CLICK})`}</span>
components/vault/batch-generator-results.tsx:8:import { BatchGeneratorToolbar, MAX_GENERATE_CHECK_PER_CLICK, type BatchExportAction } from '@/components/vault/batch-generator-toolbar'
components/vault/batch-generator-results.tsx:153:    const ticked = visibleItems.filter((i) => selectedIndices.has(i.index)).slice(0, MAX_GENERATE_CHECK_PER_CLICK); if (ticked.length === 0) return
lib/addresses/check-batch-job.ts:1:// lib/addresses/check-batch-job.ts — Server-side batch balance check job store, UI-compatible filter matcher, and sequential 20-wallet chunked execution
EXIT:2
```

### Post-Edit `grep -rn` Verification

```text
$ grep -rnE 'MAX_CHECK_PER_CLICK|MAX_GENERATE_CHECK_PER_CLICK|MAX_RUN_WALLETS_CHECK_PER_CLICK|maxCheckPerClick|max 20 per click|20-wallet' components/vault lib store; echo EXIT:$?
EXIT:1
```

### What Limits Were Enforced

1. **`MAX_CHECK_PER_CLICK = 20` (`vanity-results-list.tsx` / `vanity-results-toolbar.tsx`)**: Hard-sliced selected Vanity Discovered Matches (`.slice(0, 20)`) and rendered `Check selected (x/20)`.
2. **`MAX_RUN_WALLETS_CHECK_PER_CLICK = 20` (`use-run-wallets-controller.ts` / `vanity-history-expanded-row.tsx`)**: Hard-sliced selected Run History wallets (`.slice(0, 20)`) and rendered `Check selected (x/20)`.
3. **`MAX_GENERATE_CHECK_PER_CLICK = 20` (`batch-generator-toolbar.tsx` / `batch-generator-results.tsx`)**: Hard-sliced ticked Wordlist Batch Generator rows (`.slice(0, 20)`) and rendered `Check selected (x/20)` with tooltip `max 20 per click`.
4. **`lib/addresses/check-batch-job.ts:1`**: Stale header comment referencing `20-wallet chunked execution` (batch execution already runs at `50/batch`).
5. **Unchanged / Preserved Limits**:
   - **500-pattern plan cap** (`MAX_VANITY_PATTERNS = 500` in `lib/vanity-pattern-rules.ts` & `lib/vanity-address-plan.ts`) kept intact.
   - **9-position feasibility block** (`validatePatternFeasibility` in `lib/vanity-pattern-rules.ts`) kept intact.
   - **Stop limits** (`targetMatches`, `maxRunMinutes`, `maxAttemptsCap`) kept intact.
   - Upstream Etherscan API parameter limit (`MAX_BALANCEMULTI_ADDRESSES = 20` in `lib/explorer-proxy.ts`) and worker log capacity (`WORKER_LOG_RING_CAPACITY = 20` in `lib/vanity-worker-telemetry.ts`) were not check caps and remain untouched.

---

## 2. Architecture & Task Manager Routing Summary

- Routed all multi-row selected balance checks in **Vanity Discovered Matches**, **Vanity Run Wallets**, and **Wordlist Batch Generator** through `useBackgroundTaskStore.getState().enqueueWalletBalanceCheck(...)` (**50/batch, 60s cooldown cadence**, FIFO single-RPC concurrency), removing all `.slice(0, 20)` caps and `x/20` UI text.
- Added `skipPersist?: boolean` to `PublicTaskAddressItem` (`lib/tasks/task-manager-types.ts`, preserved in `sanitizePublicTaskItem` and honored by `runWalletBalanceBatchChunk`) so checking unsaved/local matches updates live balances cleanly without firing failing `PATCH /api/addresses` requests, while saved wallets continue persisting balances normally.
- Extracted shared `components/vault/use-task-balance-check.ts` (`162` lines) so modified files over 200 lines (`vanity-results-list.tsx`, `batch-generator-results.tsx`) stayed below their pre-edit line counts (`RULES.md` §3).
- Added offline verification `scripts/test-vanity-remove-20-limit.tsx` (`190` lines, zero live network calls).
- Bumped `package.json` `"version"` from `"0.1.4"` to `"0.1.5"` (`RULES.md` §10).

### File Line Counts (`wc -l`)

```text
$ wc -l components/vault/use-task-balance-check.ts components/vault/vanity-results-toolbar.tsx components/vault/vanity-results-list.tsx components/vault/use-run-wallets-controller.ts components/vault/vanity-history-expanded-row.tsx components/vault/batch-generator-toolbar.tsx components/vault/batch-generator-results.tsx lib/tasks/task-manager-types.ts lib/tasks/task-manager-helpers.ts lib/tasks/task-runners.ts lib/addresses/check-batch-job.ts scripts/test-vanity-remove-20-limit.tsx package.json; echo EXIT:$?
   162 components/vault/use-task-balance-check.ts
   192 components/vault/vanity-results-toolbar.tsx
   221 components/vault/vanity-results-list.tsx
   177 components/vault/use-run-wallets-controller.ts
   141 components/vault/vanity-history-expanded-row.tsx
   195 components/vault/batch-generator-toolbar.tsx
   274 components/vault/batch-generator-results.tsx
   126 lib/tasks/task-manager-types.ts
   185 lib/tasks/task-manager-helpers.ts
   144 lib/tasks/task-runners.ts
   234 lib/addresses/check-batch-job.ts
   190 scripts/test-vanity-remove-20-limit.tsx
    54 package.json
  2295 total
EXIT:0
```

---

## 3. Verification Command Outputs (Separate Commands, Offline Tests)

### Offline test (`scripts/test-vanity-remove-20-limit.tsx`)

```text
$ bun run scripts/test-vanity-remove-20-limit.tsx; echo EXIT:$?
PASS: more than 20 items accepted — 55 vanity matches enqueue via background tasks (50/batch, 60s cadence) and execute all 55 checks
PASS: no x/20 text rendered — VanityResultsToolbar, BatchGeneratorToolbar, and VanityHistoryExpandedRow render Check selected (N) without /20
PASS: 501 patterns still rejected — 500-pattern cap, 9-position feasibility block, and stop limits remain enforced
EXIT:0
```

### TypeScript check (`./node_modules/.bin/tsc --noEmit`)

```text
$ timeout 180 ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0
```

### ESLint (`./node_modules/.bin/eslint .`)

```text
$ timeout 180 ./node_modules/.bin/eslint .; echo EXIT:$?
EXIT:0
```

---

## 4. `sha256sum` of Changed & New Files

```text
$ sha256sum components/vault/use-task-balance-check.ts components/vault/vanity-results-toolbar.tsx components/vault/vanity-results-list.tsx components/vault/use-run-wallets-controller.ts components/vault/vanity-history-expanded-row.tsx components/vault/batch-generator-toolbar.tsx components/vault/batch-generator-results.tsx lib/tasks/task-manager-types.ts lib/tasks/task-manager-helpers.ts lib/tasks/task-runners.ts lib/addresses/check-batch-job.ts scripts/test-vanity-remove-20-limit.tsx package.json; echo EXIT:$?
e054983c958e4d28f20e9354e33331423aa3f51a8b2434471e15f18dd247fa58  components/vault/use-task-balance-check.ts
dd0e7cf592f539eff85ca2fb0db004ef264d8678ca7d3a8503de6d3e85684f10  components/vault/vanity-results-toolbar.tsx
cd7751728eb37452915a84c2a2e16b49368fabde491a85abf3c4c0056b5cf90b  components/vault/vanity-results-list.tsx
fdeb86fc3e978a8813ddb5f597dc056dc38dd855ea65f495f5c8296da4e4410e  components/vault/use-run-wallets-controller.ts
9477a9b2d9b70077a97080f971d07816a1a0908a850f3dbbafd79f6bd55d0e5d  components/vault/vanity-history-expanded-row.tsx
5d2cfe8a7d5c0b54e6a61407263d34b76e95fd0f9815197413dbca710cd54eb1  components/vault/batch-generator-toolbar.tsx
cf2a16acbd73f496101e8e568807bb177192ca2de4e1b28b86e4e2b804a4f28f  components/vault/batch-generator-results.tsx
6fd13a0621dfb1cafdbc56c8db257c5ed94b53e5b4351e47c3656459002e1690  lib/tasks/task-manager-types.ts
490e5abbd547a3149fa67707e797a5c6037c1b5cf66246da48fb663ccea954b6  lib/tasks/task-manager-helpers.ts
2ebbe66bb930a01c740502819660f65157de72b646da18fb6c96d0e2f361c634  lib/tasks/task-runners.ts
71ba7094394cf571af7be992f05e5839488cf9943686a5ab3c0c4cb79948f8c9  lib/addresses/check-batch-job.ts
9b4baf2f56cfdb089ce3be3a6de5ccc6386d5d601eabe24fcd1115d57d2162a7  scripts/test-vanity-remove-20-limit.tsx
321710e2d3988803f486b2eb920ebe210be804ae18a4b89b4a189e339a1c2870  package.json
EXIT:0
```

---

## 5. Full Real `diff -u` Output

```diff
--- /tmp/pre-vanity-20/components/vault/vanity-results-toolbar.tsx	2026-12-16 15:01:04.118202394 +0000
+++ components/vault/vanity-results-toolbar.tsx	2026-12-16 15:09:29.950594731 +0000
@@ -38,7 +38,6 @@
   isGeneratorRunning: boolean
   isCheckingBatch: boolean
   isBulkSaving?: boolean
-  maxCheckPerClick: number
   onCheckSelected: () => void
   onSaveSelected: (addToWatchlist: boolean, listId?: string) => void
   onClear: () => void
@@ -55,7 +54,7 @@
   sourceFilter = 'all', onSourceFilterChange, sourceOptions = [],
   kindFilter = 'all', onKindFilterChange, kindOptions = [],
   allSelected, selectedCount, onToggleSelectAll, isCheckingTypes, virtualizedRowsCount, onCheckPageTypes,
-  includeTokens, onIncludeTokensChange, isGeneratorRunning, isCheckingBatch, isBulkSaving = false, maxCheckPerClick,
+  includeTokens, onIncludeTokensChange, isGeneratorRunning, isCheckingBatch, isBulkSaving = false,
   onCheckSelected, onSaveSelected, onClear,
 }: VanityResultsToolbarProps): React.ReactElement => {
   const [confirmingClear, setConfirmingClear] = useState<boolean>(false)
@@ -66,7 +65,7 @@
       ? 'Disabled: Batch balance check is already in progress'
       : selectedCount === 0
         ? 'Disabled: Select at least one discovered match row first'
-        : `Check balances for ${Math.min(selectedCount, maxCheckPerClick)} selected match(es)`
+        : `Check balances for ${selectedCount} selected match(es) via background tasks (50/batch, 60s cadence)`
 
   const saveVaultTooltip = selectedCount === 0
     ? 'Disabled: Select at least one discovered match row to save to Vault'
@@ -153,7 +152,7 @@
           <span title={checkSelectedTooltip} className="inline-flex">
             <button type="button" disabled={checkSelectedDisabled} onClick={onCheckSelected} title={checkSelectedTooltip} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
               <RefreshCw className={`w-3.5 h-3.5 ${isCheckingBatch ? 'animate-spin' : ''}`} />
-              <span>Check selected ({Math.min(selectedCount, maxCheckPerClick)}/{maxCheckPerClick})</span>
+              <span>{isCheckingBatch ? 'Checking…' : `Check selected (${selectedCount})`}</span>
             </button>
           </span>
           <span title={saveVaultTooltip} className="inline-flex">
--- /tmp/pre-vanity-20/components/vault/vanity-results-list.tsx	2026-12-16 15:01:03.960107442 +0000
+++ components/vault/vanity-results-list.tsx	2026-12-16 15:18:21.339639894 +0000
@@ -10,13 +10,14 @@
 import { VanityResultTableRow } from '@/components/vault/vanity-result-row'
 import { VanityResultsToolbar } from '@/components/vault/vanity-results-toolbar'
 import { useVanityBulkSave } from '@/components/vault/use-vanity-bulk-save'
-import { fetchAddressBalanceQueued, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
+import { hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
 import { classifyBatch, matchesAddressTypeFilter, subscribeAddressTypes, type AddressTypeFilterOption } from '@/lib/address-type'
 import { getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
-import { getCachedWalletBalance, getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
+import { getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
 import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
 import type { MatchSyncStatus } from '@/lib/autostart-manager'
 import { readStorageBackendMode } from '@/lib/storage-backend'
+import { mergeResolvedTaskBalances, runQueuedRowBalanceCheck, useTaskBalanceCheck } from '@/components/vault/use-task-balance-check'
 import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'
 
 export type VanityMatchSyncStatus = MatchSyncStatus | 'Not saved, retry'
@@ -37,7 +38,7 @@
   onClearResults: () => void
 }
 
-const MAX_CHECK_PER_CLICK = 20, ROW_HEIGHT_PX = 56, OVERSCAN_ROWS = 6, VIEWPORT_HEIGHT_PX = 480
+const ROW_HEIGHT_PX = 56, OVERSCAN_ROWS = 6, VIEWPORT_HEIGHT_PX = 480
 type VanityMatchSortCol = 'address' | 'attempts' | 'time' | 'balance'
 const VANITY_MATCH_SORT_COLS: readonly VanityMatchSortCol[] = ['address', 'attempts', 'time', 'balance']
 
@@ -50,7 +51,7 @@
   const [chain, setChain] = useState<string>('ethereum'), [includeTokens, setIncludeTokens] = useState<boolean>(false)
   const [typeFilter, setTypeFilter] = useState<AddressTypeFilterOption>('all'), [typeTick, setTypeTick] = useState<number>(0)
   const [sourceFilter, setSourceFilter] = useState<string>('all'), [kindFilter, setKindFilter] = useState<string>('all')
-  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [isCheckingBatch, setIsCheckingBatch] = useState<boolean>(false), [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false)
+  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false)
   const [remainingChecks, setRemainingChecks] = useState<number>(() => getHourlyChecksRemaining()), [scrollTop, setScrollTop] = useState<number>(0)
   const { bulkProgress, isBulkSaving, controlState, statusNote, setStatusNote, startBulkSave, pauseBulkSave, resumeBulkSave, cancelBulkSave } = useVanityBulkSave({
     chain, labelPrefix, activeRunId, onUpdateMatchStatuses,
@@ -59,18 +60,18 @@
   const failedMatches = useMemo(() => results.filter((r) => (r.syncStatus === 'Not saved, retry' || r.syncStatus === 'Local only') && r.targetQualified !== false), [results])
   const sourceOptions = useMemo(() => Array.from(new Set(results.map((r) => r.sourceAddress).filter((x): x is string => Boolean(x)))), [results])
   const kindOptions = useMemo(() => Array.from(new Set(results.map((r) => r.patternKind).filter((x): x is string => Boolean(x)))), [results])
+  const { taskBalanceUpdates, hasActiveTask, isEnqueueing, enqueueCheck } = useTaskBalanceCheck({
+    scopePrefix: 'vanity-selected:',
+    onBatchComplete: (_t, _b, toastText) => { setRemainingChecks(getHourlyChecksRemaining()); if (toastText) setStatusNote(toastText) },
+  })
   useEffect(() => subscribeAddressTypes(() => setTypeTick((t) => t + 1)), [])
 
   const rowKeyFor = useCallback((addr: string, chainKey: string = chain): string => `${chainKey.toLowerCase()}:${addr.toLowerCase()}`, [chain])
 
-  const resolvedBalances = useMemo(() => {
-    const next: Record<string, RowBalanceState> = { ...balances }
-    for (const r of results) {
-      const rk = rowKeyFor(r.address), cached = !next[rk] ? getCachedWalletBalance(chain, r.address) : null
-      if (cached) next[rk] = { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, nonce: cached.entry.nonce ?? null, hasCode: cached.entry.hasCode ?? false, txCount: cached.entry.txCount ?? null, activityState: cached.entry.activityState }
-    }
-    return next
-  }, [results, balances, chain, rowKeyFor])
+  const resolvedBalances = useMemo(() => mergeResolvedTaskBalances({
+    items: results, balances, taskBalanceUpdates,
+    getEntryMeta: (r) => ({ rowKey: rowKeyFor(r.address), chain, address: r.address }),
+  }), [results, balances, taskBalanceUpdates, chain, rowKeyFor])
 
   const filteredResults = useMemo(() => {
     void typeTick
@@ -102,32 +103,28 @@
   const virtualizedRows = useMemo(() => sortedResults.slice(startIndex, endIndex), [sortedResults, startIndex, endIndex])
   const topSpacerPx = startIndex * ROW_HEIGHT_PX, bottomSpacerPx = Math.max(0, (sortedResults.length - endIndex) * ROW_HEIGHT_PX)
 
-  const executeCheckAddress = useCallback(async (item: VanityMatchEntry, bypassCache: boolean, targetChain?: string): Promise<void> => {
-    const checkChain = normalizeChainSlug(targetChain ?? chain), rk = rowKeyFor(item.address, checkChain)
-    setBalances((p) => ({ ...p, [rk]: { eth: p[rk]?.eth ?? null, usdt: p[rk]?.usdt ?? null, usdc: p[rk]?.usdc ?? null, status: p[rk]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking via hardened RPC queue...', updatedAt: p[rk]?.updatedAt ?? null, isStale: Boolean(p[rk]?.eth), endpointUsed: p[rk]?.endpointUsed ?? null, blockNumber: p[rk]?.blockNumber ?? null } }))
-    const rawState = await fetchAddressBalanceQueued({ address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk], bypassCache, includeTokens, consumeQuota: true })
-    let syncFailed = false
-    if (item.syncStatus === 'Saved' && rawState.snapshot) {
-      const synced = await updateAddressBalance({ id: item.id, chain: checkChain, address: item.address, label: item.matchedLabel ?? `Vanity-${item.matchedPattern}`, storageOrigin: readStorageBackendMode('vanity'), balance: rawState.snapshot })
-      if (!synced) syncFailed = true
-    }
-    const nextState: RowBalanceState = syncFailed ? { ...rawState, syncFailed: true } : rawState
-    setBalances((p) => ({ ...p, [rk]: nextState })); setRemainingChecks(getHourlyChecksRemaining())
-  }, [chain, customChains, tokens, rpcUrls, resolvedBalances, rowKeyFor, includeTokens, updateAddressBalance])
-
   const handleCheckRow = async (item: VanityMatchEntry, targetChain?: string): Promise<void> => {
-    const checkChain = normalizeChainSlug(targetChain ?? chain)
+    const checkChain = normalizeChainSlug(targetChain ?? chain), rk = rowKeyFor(item.address, checkChain)
     if (isGeneratorRunning || isAddressCheckInFlight(checkChain, item.address)) return
     if (getHourlyChecksRemaining() <= 0) { setStatusNote('Hourly cap reached (60/60 checks used).'); return }
-    await executeCheckAddress(item, true, checkChain)
+    await runQueuedRowBalanceCheck({
+      rowKey: rk, address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk],
+      bypassCache: true, includeTokens, setBalances, setRemainingChecks,
+      onSnapshot: async (raw) => (item.syncStatus === 'Saved' && raw.snapshot)
+        ? updateAddressBalance({ id: item.id, chain: checkChain, address: item.address, label: item.matchedLabel ?? `Vanity-${item.matchedPattern}`, storageOrigin: readStorageBackendMode('vanity'), balance: raw.snapshot })
+        : true,
+    })
   }
 
   const handleCheckSelected = async (): Promise<void> => {
-    if (isGeneratorRunning || isCheckingBatch) return
-    const picked = sortedResults.filter((r) => selectedIds.has(r.id)).slice(0, MAX_CHECK_PER_CLICK); if (picked.length === 0) return
-    const rem = getHourlyChecksRemaining(); if (rem <= 0) { setStatusNote('Hourly cap reached (60/60 checks used).'); return }
-    setIsCheckingBatch(true)
-    try { await Promise.all(picked.slice(0, rem).map((item) => executeCheckAddress(item, false, chain))) } finally { setIsCheckingBatch(false) }
+    if (isGeneratorRunning) return
+    const picked = sortedResults.filter((r) => selectedIds.has(r.id)); if (picked.length === 0) return
+    const storageOrigin = readStorageBackendMode('vanity')
+    const accepted = await enqueueCheck({
+      label: `Vanity check (${picked.length})`, scopeTag: `${chain}:${includeTokens ? 'tok' : 'nat'}`,
+      addresses: picked.map((item) => ({ address: item.address, chain, id: item.id, label: item.matchedLabel ?? `Vanity-${item.matchedPattern}`, chainFamily: 'evm', includeTokens, ...(item.syncStatus === 'Saved' ? { storageOrigin } : { skipPersist: true }) })),
+    })
+    setStatusNote(accepted ? `Queued ${picked.length} match(es) in Tasks (50/batch, 60s cadence)` : 'Balance check for this selection is already active')
   }
 
   const handleCheckPageTypes = async (): Promise<void> => {
@@ -136,10 +133,7 @@
     try { await classifyBatch(virtualizedRows.slice(0, 50).map((r) => r.address), chain, { max: 50, userRpcMap: rpcUrls }) } finally { setIsCheckingTypes(false) }
   }
 
-  const saveMatchesToDatabase = async (itemsToSave: VanityMatchEntry[], addToWatchlist: boolean, listId?: string): Promise<void> => {
-    await startBulkSave(itemsToSave, addToWatchlist, listId)
-  }
-
+  const saveMatchesToDatabase = (itemsToSave: VanityMatchEntry[], addToWatchlist: boolean, listId?: string): Promise<void> => startBulkSave(itemsToSave, addToWatchlist, listId)
   const handleSaveSelected = async (addToWatchlist: boolean, listId?: string): Promise<void> => {
     const picked = sortedResults.filter((r) => selectedIds.has(r.id)); if (picked.length === 0) return
     await saveMatchesToDatabase(picked, addToWatchlist, listId)
@@ -163,7 +157,7 @@
         sortedCount={sortedResults.length} totalCount={results.length} remainingChecks={remainingChecks} statusNote={statusNote} labelPrefix={labelPrefix} onLabelPrefixChange={setLabelPrefix} chain={chain} onChainChange={setChain} evmChains={evmChains} typeFilter={typeFilter} onTypeFilterChange={setTypeFilter}
         sourceFilter={sourceFilter} onSourceFilterChange={setSourceFilter} sourceOptions={sourceOptions} kindFilter={kindFilter} onKindFilterChange={setKindFilter} kindOptions={kindOptions} allSelected={allSelected} selectedCount={selectedIds.size}
         onToggleSelectAll={() => setSelectedIds(allSelected ? new Set() : new Set(sortedResults.map((r) => r.id)))} isCheckingTypes={isCheckingTypes} virtualizedRowsCount={virtualizedRows.length} onCheckPageTypes={() => void handleCheckPageTypes()} includeTokens={includeTokens} onIncludeTokensChange={setIncludeTokens}
-        isGeneratorRunning={isGeneratorRunning} isCheckingBatch={isCheckingBatch} isBulkSaving={isBulkSaving} maxCheckPerClick={MAX_CHECK_PER_CLICK} onCheckSelected={() => void handleCheckSelected()} onSaveSelected={(w, listId) => void handleSaveSelected(w, listId)} onClear={() => { setSelectedIds(new Set()); setRevealedId(null); onClearResults() }}
+        isGeneratorRunning={isGeneratorRunning} isCheckingBatch={isEnqueueing || hasActiveTask} isBulkSaving={isBulkSaving} onCheckSelected={() => void handleCheckSelected()} onSaveSelected={(w, listId) => void handleSaveSelected(w, listId)} onClear={() => { setSelectedIds(new Set()); setRevealedId(null); onClearResults() }}
       />
       <div className="px-3.5 py-2 border-b border-slate-800 bg-slate-900/50 flex flex-wrap items-center justify-between gap-2 text-xs">
         <span className="text-slate-400">Render discovered vanity results in clean cards or compact table rows</span>
--- /tmp/pre-vanity-20/components/vault/use-run-wallets-controller.ts	2026-12-16 15:01:04.260570822 +0000
+++ components/vault/use-run-wallets-controller.ts	2026-12-16 15:18:23.428185792 +0000
@@ -2,18 +2,19 @@
 'use client'
 
 import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
-import { fetchAddressBalanceQueued, persistedSnapshotToRowBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
+import { persistedSnapshotToRowBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
 import { normalizeChainSlug } from '@/lib/chains/registry'
 import { assignAddressesToNamedList, getNamedLists, subscribeNamedLists, WATCHLIST_LIST_ID, type NamedListDefinition } from '@/lib/named-lists'
-import { getCachedWalletBalance, getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
+import { getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
 import { fetchBatchSecretsPaged, subscribeBatchSecrets, type BatchWalletLookupTarget } from '@/lib/secret-batch-client'
 import { sheetListByRun, updateRunWalletBalanceInCache, type MergedVanityRunEntry, type RunWalletPublicItem } from '@/lib/sheets/runs-client'
 import { resolveStorageBackendForSource } from '@/lib/storage-backend'
 import { computeAddressSpecialnessScore } from '@/lib/storage-management'
+import { mergeResolvedTaskBalances, runQueuedRowBalanceCheck, useTaskBalanceCheck } from '@/components/vault/use-task-balance-check'
 import { selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
 import type { ChainConfig, WalletStorageOrigin } from '@/types/wallet'
 
-export const RUN_WALLETS_INITIAL_LIMIT = 50, RUN_WALLETS_PAGE_LIMIT = 200, MAX_RUN_WALLETS_CHECK_PER_CLICK = 20
+export const RUN_WALLETS_INITIAL_LIMIT = 50, RUN_WALLETS_PAGE_LIMIT = 200
 const resolveRunRowStorageOrigin = (item: RunWalletPublicItem): WalletStorageOrigin =>
   item.storageOrigin === 'sheet' ? 'sheet' : resolveStorageBackendForSource(item.source === 'wordlist' ? 'wordlist' : 'vanity')
 
@@ -39,9 +40,22 @@
   const lists = useMemo(() => { void listsTick; return getNamedLists() }, [listsTick])
   const [targetListId, setTargetListId] = useState<string>(lists[0]?.id ?? WATCHLIST_LIST_ID)
   const [addedNotice, setAddedNotice] = useState<string | null>(null), [statusNote, setStatusNote] = useState<string | null>(null)
-  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [isCheckingBatch, setIsCheckingBatch] = useState<boolean>(false)
-  const [remainingChecks, setRemainingChecks] = useState<number>(() => getHourlyChecksRemaining())
+  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [remainingChecks, setRemainingChecks] = useState<number>(() => getHourlyChecksRemaining())
   const loadSeqRef = useRef<number>(0), sheetOffsetRef = useRef<number>(0), bgActiveRef = useRef<boolean>(false)
+  const { taskBalanceUpdates, hasActiveTask, isEnqueueing, enqueueCheck } = useTaskBalanceCheck({
+    scopePrefix: `run-wallets:${run.id}:`,
+    onBatchComplete: (task, batch, toastText) => {
+      if (batch.type !== 'wallet-balance-check') return
+      const snapByAddr = new Map<string, NonNullable<RunWalletPublicItem['balance']>>()
+      for (const it of batch.items) {
+        if (!it.balanceState.snapshot || it.syncFailed) continue
+        updateRunWalletBalanceInCache(run.id, it.id ?? it.address, it.address, it.balanceState.snapshot); snapByAddr.set(it.address.toLowerCase(), it.balanceState.snapshot)
+      }
+      if (snapByAddr.size > 0) setSheetItems((prev) => prev.map((p) => { const s = snapByAddr.get(p.address.toLowerCase()); return s ? { ...p, balance: s } : p }))
+      setRemainingChecks(getHourlyChecksRemaining())
+      setStatusNote(toastText ?? `Batch ${task.currentBatch}/${task.totalBatches}: ${task.checked}/${task.total}`)
+    },
+  })
 
   const appendUniqueSheetItems = useCallback((incoming: readonly RunWalletPublicItem[], replace: boolean): void => {
     setSheetItems((prev) => {
@@ -108,52 +122,38 @@
 
   const rowKeyFor = useCallback((item: RunWalletPublicItem): string => `${normalizeChainSlug(item.chain, item.chainFamily, item.address)}:${item.address.toLowerCase()}`, [])
 
-  const resolvedBalances = useMemo(() => {
-    const next: Record<string, RowBalanceState> = { ...balances }
-    for (const item of loadedWallets) {
-      const rk = rowKeyFor(item), cleanChain = normalizeChainSlug(item.chain, item.chainFamily, item.address)
-      if (!next[rk]) {
-        const cached = getCachedWalletBalance(cleanChain, item.address)
-        if (cached) next[rk] = { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, nonce: cached.entry.nonce ?? null, hasCode: cached.entry.hasCode ?? false, txCount: cached.entry.txCount ?? null, activityState: cached.entry.activityState }
-        else if (item.balance) next[rk] = persistedSnapshotToRowBalance(item.balance, cleanChain)
-      }
-    }
-    return next
-  }, [loadedWallets, balances, rowKeyFor])
-
-  const checkSingleRunWallet = useCallback(async (item: RunWalletPublicItem, bypassCache: boolean): Promise<void> => {
-    const checkChain = normalizeChainSlug(item.chain, item.chainFamily, item.address), rk = rowKeyFor(item)
-    setBalances((prev) => ({ ...prev, [rk]: { eth: prev[rk]?.eth ?? null, usdt: prev[rk]?.usdt ?? null, usdc: prev[rk]?.usdc ?? null, status: prev[rk]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking via hardened RPC queue...', updatedAt: prev[rk]?.updatedAt ?? null, isStale: Boolean(prev[rk]?.eth), endpointUsed: prev[rk]?.endpointUsed ?? null, blockNumber: prev[rk]?.blockNumber ?? null } }))
-    const rawState = await fetchAddressBalanceQueued({ address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk], bypassCache, includeTokens: false, consumeQuota: true })
-    let syncFailed = false
-    if (rawState.snapshot) {
-      const synced = await updateAddressBalance({ id: item.walletId, chain: checkChain, address: item.address, label: item.label, storageOrigin: resolveRunRowStorageOrigin(item), balance: rawState.snapshot })
-      if (!synced) syncFailed = true
-      else { updateRunWalletBalanceInCache(run.id, item.walletId, item.address, rawState.snapshot); setSheetItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, balance: rawState.snapshot } : p))) }
-    }
-    setBalances((prev) => ({ ...prev, [rk]: syncFailed ? { ...rawState, syncFailed: true } : rawState })); setRemainingChecks(getHourlyChecksRemaining())
-  }, [customChains, tokens, rpcUrls, resolvedBalances, rowKeyFor, updateAddressBalance, run.id])
+  const resolvedBalances = useMemo(() => mergeResolvedTaskBalances({
+    items: loadedWallets, balances, taskBalanceUpdates,
+    getEntryMeta: (item) => {
+      const cleanChain = normalizeChainSlug(item.chain, item.chainFamily, item.address)
+      return { rowKey: rowKeyFor(item), chain: cleanChain, address: item.address, fallback: item.balance ? persistedSnapshotToRowBalance(item.balance, cleanChain) : null }
+    },
+  }), [loadedWallets, balances, taskBalanceUpdates, rowKeyFor])
 
   const handleCheckRow = useCallback(async (item: RunWalletPublicItem): Promise<void> => {
-    const checkChain = normalizeChainSlug(item.chain, item.chainFamily, item.address)
+    const checkChain = normalizeChainSlug(item.chain, item.chainFamily, item.address), rk = rowKeyFor(item)
     if (isAddressCheckInFlight(checkChain, item.address)) return
     if (getHourlyChecksRemaining() <= 0) { setStatusNote('Hourly cap reached (60/60 checks used).'); return }
-    await checkSingleRunWallet(item, true)
-  }, [checkSingleRunWallet])
+    await runQueuedRowBalanceCheck({
+      rowKey: rk, address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk],
+      bypassCache: true, includeTokens: false, setBalances, setRemainingChecks,
+      onSnapshot: async (raw) => {
+        if (!raw.snapshot) return true
+        const ok = await updateAddressBalance({ id: item.walletId, chain: checkChain, address: item.address, label: item.label, storageOrigin: resolveRunRowStorageOrigin(item), balance: raw.snapshot })
+        if (ok) { updateRunWalletBalanceInCache(run.id, item.walletId, item.address, raw.snapshot); setSheetItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, balance: raw.snapshot } : p))) }
+        return ok
+      },
+    })
+  }, [customChains, tokens, rpcUrls, resolvedBalances, rowKeyFor, updateAddressBalance, run.id])
 
   const handleCheckSelected = useCallback(async (): Promise<void> => {
-    if (isCheckingBatch) return
-    const picked = allMergedWallets.filter((w) => selectedIds.has(w.id)).slice(0, MAX_RUN_WALLETS_CHECK_PER_CLICK)
-    if (picked.length === 0) return
-    const rem = getHourlyChecksRemaining()
-    if (rem <= 0) { setStatusNote('Hourly cap reached (60/60 checks used).'); return }
-    setIsCheckingBatch(true)
-    try {
-      const batch = picked.slice(0, rem)
-      await Promise.all(batch.map((item) => checkSingleRunWallet(item, false)))
-      setStatusNote(`Checked ${batch.length} wallet(s)`); window.setTimeout(() => setStatusNote(null), 2500)
-    } finally { setIsCheckingBatch(false) }
-  }, [isCheckingBatch, allMergedWallets, selectedIds, checkSingleRunWallet])
+    const picked = allMergedWallets.filter((w) => selectedIds.has(w.id)); if (picked.length === 0) return
+    const accepted = await enqueueCheck({
+      label: `Run wallets (${picked.length})`,
+      addresses: picked.map((item) => ({ address: item.address, chain: normalizeChainSlug(item.chain, item.chainFamily, item.address), id: item.walletId, label: item.label, chainFamily: item.chainFamily, storageOrigin: resolveRunRowStorageOrigin(item) })),
+    })
+    setStatusNote(accepted ? `Queued ${picked.length} wallet(s) in Tasks (50/batch, 60s cadence)` : 'Balance check for this run selection is already active')
+  }, [allMergedWallets, selectedIds, enqueueCheck])
 
   const allSelected = loadedWallets.length > 0 && loadedWallets.every((w) => selectedIds.has(w.id))
   const toggleSelectAll = useCallback((): void => setSelectedIds((prev) => { if (allSelected) return new Set(); const n = new Set(prev); for (const w of loadedWallets) n.add(w.id); return n }), [allSelected, loadedWallets])
@@ -169,7 +169,7 @@
   }, [allMergedWallets, selectedIds, targetListId, lists])
 
   return {
-    loadedWallets, totalAvailableCount, hasMorePages, loading, loadingMore, isCheckingBatch, remainingChecks,
+    loadedWallets, totalAvailableCount, hasMorePages, loading, loadingMore, isCheckingBatch: isEnqueueing || hasActiveTask, remainingChecks,
     secretTick, lists, targetListId, selectedIds, allSelected, addedNotice, statusNote, customChains,
     resolvedBalances, rowKeyFor, setTargetListId, toggleSelectAll, toggleSelectRow,
     loadRunWallets, loadNextPage, handleAddSelectedToList, handleCheckRow, handleCheckSelected,
--- /tmp/pre-vanity-20/components/vault/vanity-history-expanded-row.tsx	2026-12-16 15:01:04.233553184 +0000
+++ components/vault/vanity-history-expanded-row.tsx	2026-12-16 15:09:32.945358308 +0000
@@ -4,7 +4,7 @@
 import { useState } from 'react'
 import { Check, Copy, FolderPlus, RefreshCw } from 'lucide-react'
 import { Eip8117Address } from '@/components/ui/eip8117-address'
-import { MAX_RUN_WALLETS_CHECK_PER_CLICK, RUN_WALLETS_PAGE_LIMIT, useRunWalletsController } from '@/components/vault/use-run-wallets-controller'
+import { RUN_WALLETS_PAGE_LIMIT, useRunWalletsController } from '@/components/vault/use-run-wallets-controller'
 import { classifyWalletBalance, hasPositiveBalance } from '@/components/vault/wallet-balance-types'
 import { getMemberListIdsForRow } from '@/lib/named-lists'
 import { getCachedBatchSecret } from '@/lib/secret-batch-client'
@@ -76,8 +76,8 @@
           {addedNotice && <span className="text-emerald-300 font-mono text-[11px]">{addedNotice}</span>}
           {loadedWallets.length > 0 && (
             <>
-              <button type="button" disabled={selectedIds.size === 0 || isCheckingBatch} onClick={() => void handleCheckSelected()} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-sky-400 text-slate-950 rounded hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
-                <RefreshCw className={`w-3 h-3 ${isCheckingBatch ? 'animate-spin' : ''}`} /><span>{isCheckingBatch ? 'Checking…' : `Check selected (${Math.min(selectedIds.size, MAX_RUN_WALLETS_CHECK_PER_CLICK)}/${MAX_RUN_WALLETS_CHECK_PER_CLICK})`}</span>
+              <button type="button" disabled={selectedIds.size === 0 || isCheckingBatch} onClick={() => void handleCheckSelected()} title={`Check balances for ${selectedIds.size} selected wallet(s) via background tasks (50/batch, 60s cadence)`} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-sky-400 text-slate-950 rounded hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
+                <RefreshCw className={`w-3 h-3 ${isCheckingBatch ? 'animate-spin' : ''}`} /><span>{isCheckingBatch ? 'Checking…' : `Check selected (${selectedIds.size})`}</span>
               </button>
               <select value={targetListId} onChange={(e) => setTargetListId(e.target.value)} aria-label="Target list for run wallets" className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-base sm:text-[11px]">
                 {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
--- /tmp/pre-vanity-20/components/vault/batch-generator-toolbar.tsx	2026-12-16 15:01:03.605717209 +0000
+++ components/vault/batch-generator-toolbar.tsx	2026-12-16 15:10:02.242386009 +0000
@@ -1,4 +1,4 @@
-// components/vault/batch-generator-toolbar.tsx — Sticky opaque action bar for Wordlist results (header text, address search, Select first N / visible / Invert, Show balance toggle, Check types, Check selected max 20, Save, Export, Clear)
+// components/vault/batch-generator-toolbar.tsx — Sticky opaque action bar for Wordlist results (header text, address search, Select first N / visible / Invert, Show balance toggle, Check types, Check selected, Save, Export, Clear)
 'use client'
 
 import React, { useState } from 'react'
@@ -7,7 +7,6 @@
 import type { AddressTypeFilterOption } from '@/lib/address-type'
 import type { BitcoinAddressType, ChainConfig, ChainFamily } from '@/types/wallet'
 
-export const MAX_GENERATE_CHECK_PER_CLICK = 20
 export type BatchExportAction = 'csv' | 'txt' | 'copy'
 
 export interface BatchGeneratorToolbarProps {
@@ -42,12 +41,11 @@
 }: BatchGeneratorToolbarProps): React.ReactElement => {
   const [firstNInput, setFirstNInput] = useState<string>('50')
   const totalGenerated = Math.max(totalCount, totalGeneratedCount)
-  const checkBatchCount = Math.min(selectedCount, MAX_GENERATE_CHECK_PER_CLICK)
   const checkDisabled = selectedCount === 0 || isGeneratorRunning || isCheckingBalances
   const isEvm = chainFamily === 'evm'
   const chainBadgeText = chainFamily === 'bitcoin' ? `Bitcoin · ${addressType}` : chainFamily === 'solana' ? 'Solana · Ed25519' : chainFamily === 'tron' ? 'Tron · secp256k1' : chainSlug === 'sui' ? 'Sui · Ed25519' : chainSlug === 'aptos' ? 'Aptos · Ed25519' : 'EVM · secp256k1'
   const nonEvmNetworkChip = chainFamily === 'bitcoin' ? 'Bitcoin (BTC · Esplora)' : chainFamily === 'solana' ? 'Solana (SOL · Mainnet)' : chainFamily === 'tron' ? 'Tron (TRX · Mainnet)' : chainSlug === 'sui' ? 'Sui (SUI · Mainnet)' : 'Aptos (APT · Mainnet)'
-  const checkTooltip = selectedCount === 0 ? 'Tick rows to check' : isGeneratorRunning ? 'Stop generator before checking balances' : `Check balances for ${checkBatchCount} ticked row(s) (max 20 per click)`
+  const checkTooltip = selectedCount === 0 ? 'Tick rows to check' : isGeneratorRunning ? 'Stop generator before checking balances' : `Check balances for ${selectedCount} ticked row(s) via background tasks (50/batch, 60s cadence)`
 
   const handleSelectFirstN = (): void => {
     const parsed = Math.max(1, Math.min(1000, parseInt(firstNInput, 10) || 1))
@@ -155,7 +153,7 @@
           <span title={checkTooltip} className="inline-block">
             <button type="button" disabled={checkDisabled} onClick={onCheckSelectedBalances} title={checkTooltip} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-100 bg-emerald-950 border border-emerald-500/50 hover:bg-emerald-900 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
               <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isCheckingBalances ? 'animate-spin motion-reduce:animate-none' : ''}`} />
-              <span>{isCheckingBalances ? 'Checking…' : `Check selected (${checkBatchCount}/${MAX_GENERATE_CHECK_PER_CLICK})`}</span>
+              <span>{isCheckingBalances ? 'Checking…' : `Check selected (${selectedCount})`}</span>
             </button>
           </span>
 
--- /tmp/pre-vanity-20/components/vault/batch-generator-results.tsx	2026-12-16 15:01:03.803730334 +0000
+++ components/vault/batch-generator-results.tsx	2026-12-16 15:18:22.926699961 +0000
@@ -5,10 +5,10 @@
 import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
 import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
 import { BatchResultRow } from '@/components/vault/batch-generator-row'
-import { BatchGeneratorToolbar, MAX_GENERATE_CHECK_PER_CLICK, type BatchExportAction } from '@/components/vault/batch-generator-toolbar'
+import { BatchGeneratorToolbar, type BatchExportAction } from '@/components/vault/batch-generator-toolbar'
 import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
 import { CheckAllChainsPopover } from '@/components/vault/check-all-chains-popover'
-import { fetchAddressBalanceQueued, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
+import { hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
 import { classifyBatch, matchesAddressTypeFilter, subscribeAddressTypes, type AddressTypeFilterOption } from '@/lib/address-type'
 import { downloadBatchCsv, downloadBatchTxt, filterBatchItemsByAddress, formatBatchClipboardText } from '@/lib/batch-export'
 import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
@@ -16,8 +16,9 @@
 import type { BitcoinAddressType } from '@/lib/btc'
 import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
 import { getChainRegistryEntry, getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
-import { getCachedWalletBalance, getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
+import { getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
 import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
+import { mergeResolvedTaskBalances, runQueuedRowBalanceCheck, useTaskBalanceCheck } from '@/components/vault/use-task-balance-check'
 import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'
 import { saveWordlistWallets } from '@/store/wordlist-save'
 import type { ChainFamily } from '@/types/wallet'
@@ -47,8 +48,7 @@
   const [revealedIndex, setRevealedIndex] = useState<number | null>(null), [copiedId, setCopiedId] = useState<number | 'all' | null>(null)
   const [checkAllItem, setCheckAllItem] = useState<GeneratedWalletResult | null>(null), [toastState, setToastState] = useState<{ text: string; isError?: boolean } | null>(null)
   const [currentPage, setCurrentPage] = useState<number>(1), [balances, setBalances] = useState<Record<string, RowBalanceState>>({})
-  const [isCheckingBalances, setIsCheckingBalances] = useState<boolean>(false), [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false)
-  const [hourlyRemaining, setHourlyRemaining] = useState<number>(() => getHourlyChecksRemaining())
+  const [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false), [hourlyRemaining, setHourlyRemaining] = useState<number>(() => getHourlyChecksRemaining())
   const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
 
   useEffect(() => subscribeAddressTypes(() => setTypeTick((t) => t + 1)), [])
@@ -87,14 +87,15 @@
     document.addEventListener('visibilitychange', onVis); return () => document.removeEventListener('visibilitychange', onVis)
   }, [])
 
-  const resolvedBalances = useMemo(() => {
-    const next: Record<string, RowBalanceState> = { ...balances }
-    for (const item of visibleItems) {
-      const rk = rowKeyFor(item.address), cached = !next[rk] ? getCachedWalletBalance(effectiveChain, item.address) : null
-      if (cached) next[rk] = { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber }
-    }
-    return next
-  }, [visibleItems, balances, effectiveChain, rowKeyFor])
+  const { taskBalanceUpdates, hasActiveTask, isEnqueueing, enqueueCheck } = useTaskBalanceCheck({
+    scopePrefix: `wordlist-selected:${resolvedBatchId}:`,
+    onBatchComplete: (_t, _b, toastText) => { setHourlyRemaining(getHourlyChecksRemaining()); if (toastText) showToast(toastText) },
+  })
+
+  const resolvedBalances = useMemo(() => mergeResolvedTaskBalances({
+    items: visibleItems, balances, taskBalanceUpdates, includeActivityMeta: false,
+    getEntryMeta: (item) => ({ rowKey: rowKeyFor(item.address), chain: effectiveChain, address: item.address }),
+  }), [visibleItems, balances, taskBalanceUpdates, effectiveChain, rowKeyFor])
 
   const filteredItems = useMemo(() => {
     void typeTick; const byAddr = filterBatchItemsByAddress(visibleItems, searchQuery)
@@ -134,26 +135,23 @@
   const handleSelectVisible = useCallback((): void => setSelectedIndices((prev) => { const n = new Set(prev); for (const item of sortedItems) n.add(item.index); return n }), [sortedItems])
   const handleInvertSelection = useCallback((): void => setSelectedIndices((prev) => { const n = new Set(prev); for (const item of sortedItems) { if (n.has(item.index)) n.delete(item.index); else n.add(item.index) }; return n }), [sortedItems])
 
-  const checkSingleAddress = useCallback(async (item: GeneratedWalletResult, bypassCache: boolean = false, targetChain?: string): Promise<void> => {
-    const checkChain = normalizeChainSlug(targetChain ?? effectiveChain, item.chainFamily ?? chainFamily, item.address), rk = rowKeyFor(item.address, checkChain)
-    setBalances((prev) => ({ ...prev, [rk]: { eth: prev[rk]?.eth ?? null, usdt: prev[rk]?.usdt ?? null, usdc: prev[rk]?.usdc ?? null, status: prev[rk]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking public address via hardened queue...', updatedAt: prev[rk]?.updatedAt ?? null, isStale: Boolean(prev[rk]?.eth), endpointUsed: prev[rk]?.endpointUsed ?? null, blockNumber: prev[rk]?.blockNumber ?? null } }))
-    const res = await fetchAddressBalanceQueued({ address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk], bypassCache, includeTokens: (item.chainFamily ?? chainFamily) === 'evm' && includeTokens, consumeQuota: true })
-    setBalances((prev) => ({ ...prev, [rk]: res })); setHourlyRemaining(getHourlyChecksRemaining())
-  }, [effectiveChain, chainFamily, customChains, tokens, rpcUrls, resolvedBalances, rowKeyFor, includeTokens])
-
   const handleCheckRow = useCallback(async (item: GeneratedWalletResult, targetChain?: string): Promise<void> => {
-    const checkChain = normalizeChainSlug(targetChain ?? effectiveChain, item.chainFamily ?? chainFamily, item.address)
+    const fam = item.chainFamily ?? chainFamily, checkChain = normalizeChainSlug(targetChain ?? effectiveChain, fam, item.address), rk = rowKeyFor(item.address, checkChain)
     if (isGeneratorRunning || isAddressCheckInFlight(checkChain, item.address)) return
     if (getHourlyChecksRemaining() <= 0) { showToast('Hourly limit of 60 balance checks reached', true); return }
-    setShowBalance(true); await checkSingleAddress(item, true, checkChain)
-  }, [isGeneratorRunning, effectiveChain, chainFamily, checkSingleAddress, showToast])
+    setShowBalance(true)
+    await runQueuedRowBalanceCheck({ rowKey: rk, address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk], bypassCache: true, includeTokens: fam === 'evm' && includeTokens, setBalances, setRemainingChecks: setHourlyRemaining })
+  }, [isGeneratorRunning, effectiveChain, chainFamily, customChains, tokens, rpcUrls, resolvedBalances, rowKeyFor, includeTokens, showToast])
 
   const handleCheckSelectedBalances = async (): Promise<void> => {
-    if (isGeneratorRunning || isCheckingBalances) return
-    const ticked = visibleItems.filter((i) => selectedIndices.has(i.index)).slice(0, MAX_GENERATE_CHECK_PER_CLICK); if (ticked.length === 0) return
-    const rem = getHourlyChecksRemaining(); if (rem <= 0) { showToast('Hourly limit of 60 balance checks reached', true); return }
-    const batch = ticked.slice(0, rem); setIsCheckingBalances(true); setShowBalance(true)
-    try { await Promise.all(batch.map((item) => checkSingleAddress(item, false, effectiveChain))); setHourlyRemaining(getHourlyChecksRemaining()); showToast(`Checked ${batch.length} address(es) on ${effectiveChainName}`) } finally { setIsCheckingBalances(false) }
+    if (isGeneratorRunning) return
+    const ticked = visibleItems.filter((i) => selectedIndices.has(i.index)); if (ticked.length === 0) return
+    setShowBalance(true)
+    const accepted = await enqueueCheck({
+      label: `Wordlist check (${ticked.length})`, scopeTag: effectiveChain,
+      addresses: ticked.map((item) => ({ address: item.address, chain: effectiveChain, label: formatCanonicalWalletLabel(labelPrefix, resolvedBatchId, item.index), chainFamily: item.chainFamily ?? chainFamily, includeTokens: (item.chainFamily ?? chainFamily) === 'evm' && includeTokens, skipPersist: !isRowSaved(item) })),
+    })
+    showToast(accepted ? `Queued ${ticked.length} address(es) on ${effectiveChainName} in Tasks (50/batch, 60s cadence)` : 'Balance check for this selection is already active')
   }
 
   const handleCheckPageTypes = async (): Promise<void> => {
@@ -224,7 +222,7 @@
           chainFamily={chainFamily} chainSlug={chainSlug} addressType={addressType} totalCount={visibleItems.length} totalGeneratedCount={totalGeneratedCount} filteredCount={sortedItems.length}
           selectedCount={selectedIndices.size} unsavedSelectedCount={unsavedSelectedCount} savedRowCount={savedRowCount} showBalance={showBalance} searchQuery={searchQuery} selectedChain={selectedChain} chains={chains}
           includeTokens={includeTokens} hasActiveReveal={revealedIndex !== null} copiedId={copiedId} isUnlocked={isUnlocked} isGeneratorRunning={isGeneratorRunning}
-          isCheckingBalances={isCheckingBalances} hourlyRemaining={hourlyRemaining} pendingExportAction={pendingExportAction}
+          isCheckingBalances={isEnqueueing || hasActiveTask} hourlyRemaining={hourlyRemaining} pendingExportAction={pendingExportAction}
           typeFilter={typeFilter} isCheckingTypes={isCheckingTypes} onChangeTypeFilter={(f) => { setTypeFilter(f); setCurrentPage(1) }} onCheckPageTypes={() => void handleCheckPageTypes()}
           onToggleShowBalance={setShowBalance} onChangeSearchQuery={(q) => { setSearchQuery(q); setCurrentPage(1) }}
           onSelectFirstN={handleSelectFirstN} onSelectVisible={handleSelectVisible} onClearSelection={() => setSelectedIndices(new Set())} onInvertSelection={handleInvertSelection}
--- /tmp/pre-vanity-20/lib/tasks/task-manager-types.ts	2026-12-16 15:01:03.458905616 +0000
+++ lib/tasks/task-manager-types.ts	2026-12-16 15:09:05.405620000 +0000
@@ -16,6 +16,7 @@
   storageOrigin?: WalletStorageOrigin
   includeTokens?: boolean
   customRpcUrl?: string
+  skipPersist?: boolean
 }
 
 export interface TypeCheckBatchPatchItem {
--- /tmp/pre-vanity-20/lib/tasks/task-manager-helpers.ts	2026-12-16 15:01:04.336100538 +0000
+++ lib/tasks/task-manager-helpers.ts	2026-12-16 15:09:06.005616790 +0000
@@ -47,6 +47,7 @@
   const storageOrigin = raw.storageOrigin === 'mongodb' || raw.storageOrigin === 'sheet' ? raw.storageOrigin : undefined
   const includeTokens = typeof raw.includeTokens === 'boolean' ? raw.includeTokens : undefined
   const customRpcUrl = typeof raw.customRpcUrl === 'string' && raw.customRpcUrl.trim() ? raw.customRpcUrl.trim() : undefined
+  const skipPersist = raw.skipPersist === true ? true : undefined
   return {
     address: rawAddr,
     chain: normChain,
@@ -56,6 +57,7 @@
     ...(storageOrigin ? { storageOrigin } : {}),
     ...(includeTokens !== undefined ? { includeTokens } : {}),
     ...(customRpcUrl ? { customRpcUrl } : {}),
+    ...(skipPersist ? { skipPersist } : {}),
   }
 }
 
--- /tmp/pre-vanity-20/lib/tasks/task-runners.ts	2026-12-16 15:01:04.101925196 +0000
+++ lib/tasks/task-runners.ts	2026-12-16 15:09:06.705398222 +0000
@@ -74,7 +74,7 @@
     })
 
     let syncFailed = false
-    if (state.snapshot && syncBalanceFn) {
+    if (state.snapshot && syncBalanceFn && !item.skipPersist) {
       const ok = await syncBalanceFn({
         id: item.id ?? null,
         chain: normChain,
--- /tmp/pre-vanity-20/lib/addresses/check-batch-job.ts	2026-12-16 15:01:04.303854197 +0000
+++ lib/addresses/check-batch-job.ts	2026-12-16 15:09:07.273176824 +0000
@@ -1,4 +1,4 @@
-// lib/addresses/check-batch-job.ts — Server-side batch balance check job store, UI-compatible filter matcher, and sequential 20-wallet chunked execution
+// lib/addresses/check-batch-job.ts — Server-side batch balance check job store, UI-compatible filter matcher, and sequential 50-wallet chunked execution
 import { randomUUID } from 'crypto'
 import { z } from 'zod'
 import { MANAGED_CHECK_BATCH_SIZE } from '@/lib/addresses/paged-check-runner'
--- /tmp/pre-vanity-20/package.json	2026-12-16 15:01:03.562885180 +0000
+++ package.json	2026-12-16 15:10:29.531537283 +0000
@@ -1,6 +1,6 @@
 {
   "name": "ledgerly",
-  "version": "0.1.4",
+  "version": "0.1.5",
   "private": true,
   "scripts": {
     "dev": "next dev -p 3000",
--- /dev/null	2026-12-16 15:00:36.936326661 +0000
+++ components/vault/use-task-balance-check.ts	2026-12-16 15:20:18.636872713 +0000
@@ -0,0 +1,162 @@
+// components/vault/use-task-balance-check.ts — Shared client hook merging live background task balances and enqueueing 50/batch balance checks
+'use client'
+
+import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
+import { fetchAddressBalanceQueued, type RowBalanceState } from '@/components/vault/wallet-balance-types'
+import { getCachedWalletBalance, getHourlyChecksRemaining } from '@/lib/rpc'
+import { formatTaskCompletionToast, isTaskActiveStatus } from '@/lib/tasks/task-manager-helpers'
+import type { BackgroundTaskBatchResult, BackgroundTaskRecord, PublicTaskAddressItem } from '@/lib/tasks/task-manager-types'
+import { useBackgroundTaskStore } from '@/store/background-tasks'
+import type { ChainConfig, Erc20TokenConfig, RemoteAddressDto } from '@/types/wallet'
+
+export const mergeLatestTaskBalance = (
+  current: RowBalanceState | undefined,
+  taskBal: RowBalanceState | undefined,
+): RowBalanceState | undefined => {
+  if (!taskBal) return current
+  if (!current) return taskBal
+  const curMs = current.updatedAt ? Date.parse(current.updatedAt) : Number.NaN
+  const tkMs = taskBal.updatedAt ? Date.parse(taskBal.updatedAt) : Number.NaN
+  if (!Number.isFinite(curMs) || !Number.isFinite(tkMs) || tkMs >= curMs) return taskBal
+  return current
+}
+
+export const buildRefreshingBalance = (prev: RowBalanceState | undefined): RowBalanceState => ({
+  eth: prev?.eth ?? null,
+  usdt: prev?.usdt ?? null,
+  usdc: prev?.usdc ?? null,
+  status: prev?.status ?? 'Not checked',
+  isRefreshing: true,
+  errorTooltip: 'Checking via hardened RPC queue...',
+  updatedAt: prev?.updatedAt ?? null,
+  isStale: Boolean(prev?.eth),
+  endpointUsed: prev?.endpointUsed ?? null,
+  blockNumber: prev?.blockNumber ?? null,
+})
+
+export const runQueuedRowBalanceCheck = async (params: {
+  rowKey: string
+  address: string
+  chain: string
+  customChains: ChainConfig[]
+  tokens: Erc20TokenConfig[]
+  rpcUrls: Record<string, string>
+  prevBalance: RowBalanceState | undefined
+  bypassCache: boolean
+  includeTokens: boolean
+  setBalances: React.Dispatch<React.SetStateAction<Record<string, RowBalanceState>>>
+  setRemainingChecks: React.Dispatch<React.SetStateAction<number>>
+  onSnapshot?: (raw: RowBalanceState) => Promise<boolean | RemoteAddressDto | null>
+}): Promise<void> => {
+  const {
+    rowKey, address, chain, customChains, tokens, rpcUrls, prevBalance,
+    bypassCache, includeTokens, setBalances, setRemainingChecks, onSnapshot,
+  } = params
+  setBalances((p) => ({ ...p, [rowKey]: buildRefreshingBalance(p[rowKey]) }))
+  const rawState = await fetchAddressBalanceQueued({
+    address, chain, customChains, tokens, rpcUrls, prevBalance, bypassCache, includeTokens, consumeQuota: true,
+  })
+  const syncOk = onSnapshot ? Boolean(await onSnapshot(rawState)) : true
+  setBalances((p) => ({ ...p, [rowKey]: syncOk ? rawState : { ...rawState, syncFailed: true } }))
+  setRemainingChecks(getHourlyChecksRemaining())
+}
+
+export const mergeResolvedTaskBalances = <T>(params: {
+  items: readonly T[]
+  balances: Record<string, RowBalanceState>
+  taskBalanceUpdates: Record<string, RowBalanceState>
+  getEntryMeta: (item: T) => { rowKey: string; chain: string; address: string; fallback?: RowBalanceState | null }
+  includeActivityMeta?: boolean
+}): Record<string, RowBalanceState> => {
+  const { items, balances, taskBalanceUpdates, getEntryMeta, includeActivityMeta = true } = params
+  const next: Record<string, RowBalanceState> = { ...balances, ...taskBalanceUpdates }
+  for (const item of items) {
+    const { rowKey, chain, address, fallback } = getEntryMeta(item)
+    const mergedTask = mergeLatestTaskBalance(next[rowKey], taskBalanceUpdates[rowKey])
+    if (mergedTask) next[rowKey] = mergedTask
+    if (!next[rowKey]) {
+      const cached = getCachedWalletBalance(chain, address)
+      if (cached) {
+        next[rowKey] = {
+          eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc,
+          status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)',
+          updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh,
+          endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
+          ...(includeActivityMeta
+            ? {
+                nonce: cached.entry.nonce ?? null,
+                hasCode: cached.entry.hasCode ?? false,
+                txCount: cached.entry.txCount ?? null,
+                activityState: cached.entry.activityState,
+              }
+            : {}),
+        }
+      } else if (fallback) {
+        next[rowKey] = fallback
+      }
+    }
+  }
+  return next
+}
+
+export const useTaskBalanceCheck = (params: {
+  scopePrefix: string
+  onBatchComplete?: (task: BackgroundTaskRecord, batch: BackgroundTaskBatchResult, toastText: string | null) => void
+}): {
+  taskBalanceUpdates: Record<string, RowBalanceState>
+  hasActiveTask: boolean
+  isEnqueueing: boolean
+  enqueueCheck: (o: { label: string; scopeTag?: string; scopeSuffix?: string; addresses: PublicTaskAddressItem[] }) => Promise<boolean>
+} => {
+  const { scopePrefix, onBatchComplete } = params
+  const onBatchRef = useRef(onBatchComplete)
+  onBatchRef.current = onBatchComplete
+  const taskBalanceUpdates = useBackgroundTaskStore((s) => s.latestBalanceUpdates)
+  const tasks = useBackgroundTaskStore((s) => s.tasks)
+  const [isEnqueueing, setIsEnqueueing] = useState<boolean>(false)
+
+  const hasActiveTask = useMemo(
+    () =>
+      tasks.some(
+        (t) =>
+          t.type === 'wallet-balance-check' &&
+          isTaskActiveStatus(t.status) &&
+          t.scopeKey.startsWith(`wallet-balance-check:${scopePrefix}`),
+      ),
+    [tasks, scopePrefix],
+  )
+
+  useEffect(
+    () =>
+      useBackgroundTaskStore.getState().registerBatchCallback((task, batch) => {
+        if (task.type !== 'wallet-balance-check' || !task.scopeKey.startsWith(`wallet-balance-check:${scopePrefix}`)) {
+          return
+        }
+        const finished = task.pendingItems.length === 0 || task.status === 'done'
+        onBatchRef.current?.(task, batch, finished ? formatTaskCompletionToast(task) : null)
+      }),
+    [scopePrefix],
+  )
+
+  const enqueueCheck = useCallback(
+    async (o: { label: string; scopeTag?: string; scopeSuffix?: string; addresses: PublicTaskAddressItem[] }): Promise<boolean> => {
+      if (isEnqueueing || hasActiveTask || o.addresses.length === 0) return false
+      const addrPart = o.scopeSuffix ?? o.addresses.map((a) => a.address.toLowerCase()).sort().join(',')
+      const scopeKey = `${scopePrefix}${o.scopeTag ? `${o.scopeTag}:` : ''}${addrPart}`
+      setIsEnqueueing(true)
+      try {
+        const res = await useBackgroundTaskStore.getState().enqueueWalletBalanceCheck({
+          label: o.label,
+          scopeKey,
+          addresses: o.addresses,
+        })
+        return res.accepted
+      } finally {
+        setIsEnqueueing(false)
+      }
+    },
+    [isEnqueueing, hasActiveTask, scopePrefix],
+  )
+
+  return { taskBalanceUpdates, hasActiveTask, isEnqueueing, enqueueCheck }
+}
--- /dev/null	2026-12-16 15:00:36.936326661 +0000
+++ scripts/test-vanity-remove-20-limit.tsx	2026-12-16 15:13:36.522334113 +0000
@@ -0,0 +1,190 @@
+// scripts/test-vanity-remove-20-limit.tsx — Offline test verifying removal of the 20-item check cap and x/20 UI counters while preserving 500-pattern, 9-position, and stop limits
+import assert from 'node:assert/strict'
+import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
+import { clearPendingTasksSnapshot } from '@/lib/tasks/task-manager-storage'
+import { feasibilityForPattern } from '@/lib/vanity-positions/feasibility'
+import { compileVanityConfig, type VanityPatternInput } from '@/lib/vanity-rules'
+import { sanitizeVanitySharedPlanPayload } from '@/lib/vanity-shared-plan'
+import { useBackgroundTaskStore } from '@/store/background-tasks'
+import { useWalletStore } from '@/store/wallets'
+import { findButtonByText, flushAsyncTicks, setupHappyDomEnv } from './test-dom-env'
+
+const mockRouter = { back: () => {}, forward: () => {}, refresh: () => {}, push: () => {}, replace: () => {}, prefetch: () => {} }
+const evm = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`, sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms)), noop = (): void => {}
+
+async function main(): Promise<void> {
+  const dom = setupHappyDomEnv({ width: 1280, height: 900 })
+  const originalFetch = globalThis.fetch
+  globalThis.fetch = async (input): Promise<Response> => {
+    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
+    if (url.includes('/api/')) return new Response(JSON.stringify({ ok: true, items: [], total: 0, complete: true, wallets: [], lists: [], entries: [] }), { status: 200 })
+    throw new Error(`Unexpected live network request in offline test: ${url}`)
+  }
+
+  try {
+    const [{ createRoot }, { renderToStaticMarkup }, { VanityResultsList }, { VanityResultsToolbar }, { VanityHistoryExpandedRow }, { BatchGeneratorToolbar }, { getEvmRegistryChains }] = await Promise.all([
+      import('react-dom/client'), import('react-dom/server'), import('@/components/vault/vanity-results-list'),
+      import('@/components/vault/vanity-results-toolbar'), import('@/components/vault/vanity-history-expanded-row'),
+      import('@/components/vault/batch-generator-toolbar'), import('@/lib/chains/registry'),
+    ])
+
+    await clearPendingTasksSnapshot({ indexedDB: null, localStorage: globalThis.localStorage })
+    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, pausedByVisibility: false, latestBalanceUpdates: {} })
+    const checkedAddresses: string[] = []
+    let syncPersistCalls = 0
+    useBackgroundTaskStore.getState().configureRuntimeDeps({
+      storageDeps: { indexedDB: null, localStorage: globalThis.localStorage },
+      tickMs: 5,
+      syncBalanceFn: async () => { syncPersistCalls += 1; return true },
+      fetchBalanceFn: async ({ address }) => {
+        checkedAddresses.push(address.toLowerCase())
+        return {
+          eth: address.toLowerCase() === evm(25) ? '0.5' : '0', usdt: '0', usdc: '0', symbol: 'ETH',
+          status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: new Date().toISOString(),
+          isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: 1,
+        }
+      },
+    })
+
+    // Case 1: More than 20 items accepted & routed through background task manager (50/batch, 60s cadence)
+    const matches55 = Array.from({ length: 55 }, (_, i) => ({
+      id: `match-${i + 1}`, address: evm(i + 1), matchedPattern: '0000', matchedLabel: 'zeros',
+      highlightRanges: [[2, 6]] as Array<[number, number]>, attempts: 100 + i, elapsedMs: 10, syncStatus: 'Local only' as const,
+    }))
+    const container = dom.doc.createElement('div')
+    dom.doc.body.appendChild(container)
+    const root = createRoot(container)
+    root.render(<AppRouterContext.Provider value={mockRouter}><VanityResultsList results={matches55} onClearResults={noop} /></AppRouterContext.Provider>)
+    await flushAsyncTicks(6)
+
+    const selectAllBtn = findButtonByText(container, 'Select all (55)')
+    assert.ok(selectAllBtn, 'Select all (55) button should render')
+    selectAllBtn.click()
+    await flushAsyncTicks(4)
+
+    const checkBtn = findButtonByText(container, 'Check selected (55)')
+    assert.ok(checkBtn, 'Check selected (55) button should render without /20 cap')
+    assert.equal(/\d+\s*\/\s*20\b/.test(container.textContent ?? ''), false)
+    checkBtn.click()
+
+    let taskId = ''
+    for (let i = 0; i < 40; i += 1) {
+      await sleep(10)
+      const active = useBackgroundTaskStore.getState().tasks.find((t) => t.type === 'wallet-balance-check')
+      if (active && active.checked >= 50) { taskId = active.id; break }
+    }
+    const afterBatch1 = useBackgroundTaskStore.getState().tasks.find((t) => t.id === taskId)
+    assert.ok(afterBatch1 && afterBatch1.total === 55 && afterBatch1.totalBatches === 2 && afterBatch1.cooldownSec === 60)
+    assert.equal(afterBatch1.checked, 50)
+    assert.equal(afterBatch1.pendingItems.length, 5)
+    assert.equal(syncPersistCalls, 0)
+
+    useBackgroundTaskStore.getState().checkNowTask(taskId)
+    for (let i = 0; i < 40; i += 1) {
+      await sleep(10)
+      if (useBackgroundTaskStore.getState().tasks.find((t) => t.id === taskId)?.status === 'done') break
+    }
+    assert.equal(checkedAddresses.length, 55)
+    assert.equal(useBackgroundTaskStore.getState().latestBalanceUpdates[`ethereum:${evm(25)}`]?.eth, '0.5')
+    root.unmount()
+    await flushAsyncTicks(4)
+    container.remove()
+    console.log('PASS: more than 20 items accepted — 55 vanity matches enqueue via background tasks (50/batch, 60s cadence) and execute all 55 checks')
+
+    // Case 2: No x/20 text rendered across VanityResultsToolbar, BatchGeneratorToolbar, and VanityHistoryExpandedRow
+    const chains = getEvmRegistryChains([])
+    const vanityToolbarHtml = renderToStaticMarkup(
+      <AppRouterContext.Provider value={mockRouter}>
+        <VanityResultsToolbar
+          sortedCount={25} totalCount={25} remainingChecks={60} statusNote={null} labelPrefix="Vanity-" onLabelPrefixChange={noop}
+          chain="ethereum" onChainChange={noop} evmChains={chains} typeFilter="all" onTypeFilterChange={noop} allSelected selectedCount={25}
+          onToggleSelectAll={noop} isCheckingTypes={false} virtualizedRowsCount={25} onCheckPageTypes={noop} includeTokens={false}
+          onIncludeTokensChange={noop} isGeneratorRunning={false} isCheckingBatch={false} onCheckSelected={noop} onSaveSelected={noop} onClear={noop}
+        />
+      </AppRouterContext.Provider>,
+    )
+    assert.ok(vanityToolbarHtml.includes('Check selected (25)') && !/\d+\s*\/\s*20\b/.test(vanityToolbarHtml))
+
+    const wordlistToolbarHtml = renderToStaticMarkup(
+      <AppRouterContext.Provider value={mockRouter}>
+        <BatchGeneratorToolbar
+          totalCount={35} totalGeneratedCount={35} filteredCount={35} selectedCount={35} unsavedSelectedCount={35} savedRowCount={0}
+          showBalance searchQuery="" selectedChain="ethereum" chains={chains} includeTokens={false} hasActiveReveal={false} copiedId={null}
+          isUnlocked isGeneratorRunning={false} isCheckingBalances={false} hourlyRemaining={60} pendingExportAction={null}
+          onToggleShowBalance={noop} onChangeSearchQuery={noop} onSelectFirstN={noop} onSelectVisible={noop} onInvertSelection={noop}
+          onSelectChain={noop} onToggleIncludeTokens={noop} onCheckSelectedBalances={noop} onHideActiveReveal={noop}
+          onRequestExport={noop} onConfirmExportAll={noop} onCancelExportAll={noop} onSaveSelected={noop} onClear={noop}
+        />
+      </AppRouterContext.Provider>,
+    )
+    assert.ok(wordlistToolbarHtml.includes('Check selected (35)') && !/\d+\s*\/\s*20\b/.test(wordlistToolbarHtml) && !wordlistToolbarHtml.includes('max 20 per click'))
+
+    useWalletStore.setState({
+      wallets: [],
+      trackedAddresses: Array.from({ length: 25 }, (_, i) => ({
+        id: `rw-${i + 1}`, label: `Run-${i + 1}`, chain: 'ethereum', chains: ['ethereum'], chainFamily: 'evm' as const,
+        address: evm(200 + i), type: 'watch' as const, derivationPath: 'watch:RunTest', tracked: false,
+        runId: 'run-test-25', createdAt: '2026-12-16T00:00:00Z',
+      })),
+    })
+    const runEl = dom.doc.createElement('div')
+    dom.doc.body.appendChild(runEl)
+    const runRoot = createRoot(runEl)
+    runRoot.render(
+      <AppRouterContext.Provider value={mockRouter}>
+        <VanityHistoryExpandedRow
+          run={{
+            id: 'run-test-25', timestamp: '2026-12-16T00:00:00Z', mode: 'key', source: 'vanity', origin: 'mongodb', patternSummary: '0000',
+            attempts: 1000, durationMs: 100, durationSec: 0.1, speed: 10, matchCount: 25, savedCount: 25, stopReason: 'Target matches reached',
+            workerCount: 2, stopMode: 'matches', targetMatches: 25, targetSeconds: 30, maxRunMinutes: 10, maxAttemptsCap: 100000, patterns: [],
+          }}
+        />
+      </AppRouterContext.Provider>,
+    )
+    await flushAsyncTicks(6)
+    const selectAllRunInput = runEl.querySelector('input[aria-label="Select all run wallets"]')
+    assert.ok(selectAllRunInput instanceof HTMLElement)
+    selectAllRunInput.click()
+    await flushAsyncTicks(4)
+    assert.ok(findButtonByText(runEl, 'Check selected (25)') && !/\d+\s*\/\s*20\b/.test(runEl.textContent ?? ''))
+    runRoot.unmount()
+    await flushAsyncTicks(4)
+    runEl.remove()
+    console.log('PASS: no x/20 text rendered — VanityResultsToolbar, BatchGeneratorToolbar, and VanityHistoryExpandedRow render Check selected (N) without /20')
+
+    // Case 3: 501 patterns still rejected, 9-position feasibility block & stop limits preserved
+    const patterns501: VanityPatternInput[] = Array.from({ length: 501 }, (_, i) => ({ id: `p-${i}`, mode: 'prefix', prefix: i.toString(16).padStart(4, '0'), suffix: '' }))
+    const compiled501 = compileVanityConfig({ patterns: patterns501 })
+    assert.equal(compiled501.valid, false)
+    assert.match(compiled501.error ?? '', /Maximum of 500 patterns/i)
+
+    const plan501 = sanitizeVanitySharedPlanPayload({ patterns: patterns501, options: { stopMode: 'duration', targetMatches: 7, maxRunMinutes: 15, maxAttemptsCap: 500_000 } })
+    assert.equal(plan501.ok, false)
+    if (!plan501.ok) assert.match(plan501.error, /Maximum of 500 patterns/i)
+
+    const over9Fixed = compileVanityConfig({
+      patterns: [{ id: 'fixed-10', mode: 'fixed-positions', prefix: '', suffix: '', fixedPositions: { 0: 'a', 1: 'b', 2: 'c', 3: 'd', 4: 'e', 5: 'f', 6: '0', 7: '1', 8: '2', 9: '3' } }],
+    })
+    assert.equal(over9Fixed.exceedsWarningThreshold, true)
+    assert.ok((over9Fixed.nearImpossibleWarnings?.length ?? 0) > 0)
+    const feas10 = feasibilityForPattern({ positionCount: 10, probability: over9Fixed.combinedProbability })
+    assert.equal(feas10.band, 'red')
+    assert.equal(feas10.positionCount, 10)
+
+    const planStopLimits = sanitizeVanitySharedPlanPayload({ patterns: [patterns501[0]], options: { stopMode: 'matches', targetMatches: 12, maxRunMinutes: 25, maxAttemptsCap: 2_000_000 } })
+    assert.equal(planStopLimits.ok, true)
+    if (planStopLimits.ok) {
+      assert.equal(planStopLimits.payload.options.targetMatches, 12)
+      assert.equal(planStopLimits.payload.options.maxRunMinutes, 25)
+      assert.equal(planStopLimits.payload.options.maxAttemptsCap, 2_000_000)
+    }
+    console.log('PASS: 501 patterns still rejected — 500-pattern cap, 9-position feasibility block, and stop limits remain enforced')
+  } finally {
+    await flushAsyncTicks(4)
+    globalThis.fetch = originalFetch
+    useBackgroundTaskStore.getState().configureRuntimeDeps(null)
+    dom.cleanup()
+  }
+}
+
+main()
```

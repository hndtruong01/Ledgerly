# Sheets Index-Failure Retry, Unsupported Explicit-Date & Ping/Progress Caller Audit Report

- **Timestamp (UTC)**: `2026-12-03T01:37:58Z`
- **Rules followed**: `RULES.md` (§3 file size caps, §4 module boundaries, §8 no `any`/casts/`ts-ignore`, §9 literal command outputs with `; echo EXIT:$?`).

## Summary of Changes

1. **`lib/sheets/runs-client.ts`**:
   - Added `lastRunsError` and `lastRunsStatus` exposed via `getSheetRunsMeta()` (`{ activeDate, availableDates, error, status }`).
   - When `sheetListIndex()` rejects or returns `!indexRes.ok`, `loadRunsFromSheetCached` does **not** set `hasLoadedSheetRunsOnce = true` and does **not** overwrite `inMemorySheetRunsCache` / `loadedRunsByDate` / `availableRunDates` / `activeLoadedRunDate`; it records the error status and returns `getInMemorySheetRuns()`.
   - Guarded both cache shortcuts with `!lastRunsError` so the next call retries automatically even when `forceRefresh` is not passed.
   - Handled `listRunsUnsupported` cleanly so an explicit date after `listRuns` returns `unknown_action` sets `activeLoadedRunDate` and returns `[]` without firing any `listRuns` RPC or recording an error.
2. **`lib/sheets/wallets-sync.ts`**:
   - Guarded the cached-date shortcut (`loadedWalletsByDate.has(cachedDateKey)`) with `!inMemorySheetSyncState.error`, ensuring an index failure neither caches an empty result nor blocks subsequent non-forced retries while keeping previously cached wallets and recording error state.
3. **`scripts/test-sheets-latest-date.ts`**:
   - Updated to print one `PASS` line per case (Cases 1–7), adding end-to-end offline tests for `runs-client` and `wallets-sync` index-failure retry (both HTTP non-OK and network error with previous cache preserved) and `listRunsUnsupported` combined with an explicit date.

## Changed Files & SHA-256

| File | Lines | SHA-256 |
| --- | ---: | --- |
| `lib/sheets/date-selection.ts` (unchanged, full content below) | 59 | `c73e41de133d51aa80d2562a2c0862959a44717e09fa511590fa1e14ed4b4334` |
| `lib/sheets/runs-client.ts` | 170 | `d1d8266334ff4f88ea2f918e294fed0bfaf5df3881c79fe254c43c9119f1c368` |
| `lib/sheets/wallets-sync.ts` | 117 | `261e887574d78d3feb68e6e9262dbcb42341b3f1e8aaa1bef2ead9c20291eec2` |
| `scripts/test-sheets-latest-date.ts` | 170 | `a377c6ac117b1940c680767ab2135fb1bf2edea2216f8f14ce5d93b4b5ab68cd` |

## Full Literal Content of `lib/sheets/date-selection.ts`

```ts
// lib/sheets/date-selection.ts — Pure Ho Chi Minh date normalization and index date-selection helpers for Sheet wallets and runs
import type { SheetIndexItem } from '@/lib/sheets/client'

const HCMC_PARTS_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export const toHoChiMinhDateKey = (isoOrDate?: string): string => {
  const trimmed = (isoOrDate ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const parsed = trimmed ? new Date(trimmed) : new Date()
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed
  const parts = HCMC_PARTS_FMT.formatToParts(safeDate)
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970'
  const m = parts.find((p) => p.type === 'month')?.value ?? '01'
  const d = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${y}-${m}-${d}`
}

export const sortSheetIndexDesc = (indexItems: readonly SheetIndexItem[]): SheetIndexItem[] =>
  [...indexItems].sort((a, b) => toHoChiMinhDateKey(b.date).localeCompare(toHoChiMinhDateKey(a.date)))

export const selectSheetIndexDateEntry = (
  indexItems: readonly SheetIndexItem[],
  metric: 'wallets' | 'runs',
  requestedDate?: string,
): SheetIndexItem | null => {
  const cleanRequested = requestedDate?.trim()
  if (cleanRequested) {
    const key = toHoChiMinhDateKey(cleanRequested)
    return (
      indexItems.find((item) => toHoChiMinhDateKey(item.date) === key) ?? {
        date: key,
        fileId: '',
        url: '',
        wallets: 0,
        runs: 0,
        checked: 0,
        funded: 0,
      }
    )
  }
  const sorted = sortSheetIndexDesc(indexItems)
  if (sorted.length === 0) return null
  return sorted.find((item) => item[metric] > 0) ?? sorted[0]
}

export const resolveTargetDateEntry = (
  indexItems: readonly SheetIndexItem[],
  requestedDate?: string,
): SheetIndexItem | null => selectSheetIndexDateEntry(indexItems, 'wallets', requestedDate)

export const resolveTargetRunDateEntry = (
  indexItems: readonly SheetIndexItem[],
  requestedDate?: string,
): SheetIndexItem | null => selectSheetIndexDateEntry(indexItems, 'runs', requestedDate)
```

## Diff

```diff
--- a/lib/sheets/runs-client.ts
+++ b/lib/sheets/runs-client.ts
@@ -21,12 +21,14 @@
 interface CachedRunWalletsEntry { items: RunWalletPublicItem[]; total: number; complete: boolean }
 const DELETED_RUNS_STORAGE_KEY = 'ledgerly.vanity.deleted_runs.v1'
 let inMemorySheetRunsCache: SheetRunPayload[] = [], hasLoadedSheetRunsOnce = false, listRunsUnsupported = false, deletedRunIdsHydrated = false
-let activeLoadedRunDate: string | null = null, availableRunDates: string[] = []
+let activeLoadedRunDate: string | null = null, availableRunDates: string[] = [], lastRunsError: string | null = null, lastRunsStatus: string | null = null
 const loadedRunsByDate = new Map<string, SheetRunPayload[]>()
 const runsLoadDedup = createInFlightDeduplicator<SheetRunPayload[]>()
 const byRunDedup = createInFlightDeduplicator<{ items: RunWalletPublicItem[]; total: number; complete: boolean }>()
 const deletedRunIds = new Set<string>(), inMemoryRunWalletsCache = new Map<string, CachedRunWalletsEntry>()
 const emptyRunsPage = (): { items: SheetRunPayload[]; total: number } => ({ items: [], total: 0 })
-export const getSheetRunsMeta = (): { activeDate: string | null; availableDates: string[] } => ({ activeDate: activeLoadedRunDate, availableDates: [...availableRunDates] })
+export const getSheetRunsMeta = (): { activeDate: string | null; availableDates: string[]; error: string | null; status: string | null } => ({
+  activeDate: activeLoadedRunDate, availableDates: [...availableRunDates], error: lastRunsError, status: lastRunsStatus,
+})
 
 const ensureDeletedRunsHydrated = (): void => {
   if (deletedRunIdsHydrated || typeof window === 'undefined') return
@@ -72,26 +74,47 @@
 export const loadRunsFromSheetCached = async (arg: boolean | { date?: string; forceRefresh?: boolean } = false): Promise<SheetRunPayload[]> => {
   const forceRefresh = typeof arg === 'boolean' ? arg : Boolean(arg.forceRefresh)
   const reqDate = typeof arg === 'object' && arg.date ? toHoChiMinhDateKey(arg.date) : ''
-  if (!forceRefresh && reqDate && loadedRunsByDate.has(reqDate)) {
+  if (!forceRefresh && !lastRunsError && reqDate && loadedRunsByDate.has(reqDate)) {
     activeLoadedRunDate = reqDate; inMemorySheetRunsCache = loadedRunsByDate.get(reqDate) ?? []
+    lastRunsError = null
     return getInMemorySheetRuns()
   }
-  if (!forceRefresh && !reqDate && hasLoadedSheetRunsOnce) return getInMemorySheetRuns()
+  if (!forceRefresh && !lastRunsError && !reqDate && hasLoadedSheetRunsOnce) return getInMemorySheetRuns()
   return runsLoadDedup.run(`${reqDate || '__latest__'}:${forceRefresh ? '1' : '0'}`, async () => {
-    const indexRes = await sheetListIndex().catch(() => null)
-    const indexItems = sortSheetIndexDesc(indexRes?.items ?? [])
+    let indexRes: Awaited<ReturnType<typeof sheetListIndex>> | null = null
+    let indexErrorMsg: string | null = null
+    try {
+      indexRes = await sheetListIndex()
+      if (!indexRes.ok) indexErrorMsg = indexRes.error || `HTTP ${indexRes.status}`
+    } catch (err: unknown) {
+      indexErrorMsg = err instanceof Error ? err.message : 'Sheet listIndex request failed'
+    }
+    if (indexErrorMsg || !indexRes || !indexRes.ok) {
+      lastRunsError = indexErrorMsg ?? 'Sheet listIndex failed'
+      lastRunsStatus = `Error: ${lastRunsError}`
+      return getInMemorySheetRuns()
+    }
+    const indexItems = sortSheetIndexDesc(indexRes.items)
     const datesWithRuns = listRunsUnsupported ? [] : indexItems.filter((d) => d.runs > 0).map((d) => toHoChiMinhDateKey(d.date))
     availableRunDates = datesWithRuns.length > 0 ? datesWithRuns : indexItems.map((d) => toHoChiMinhDateKey(d.date))
     const targetEntry = resolveTargetRunDateEntry(listRunsUnsupported ? [] : indexItems, reqDate || undefined)
     if (!targetEntry) {
       activeLoadedRunDate = null; inMemorySheetRunsCache = []; hasLoadedSheetRunsOnce = true
+      lastRunsError = null; lastRunsStatus = listRunsUnsupported ? 'Unsupported (listRuns)' : 'OK · 0 runs (empty index)'
       return []
     }
     const targetDate = toHoChiMinhDateKey(targetEntry.date)
+    if (listRunsUnsupported) {
+      activeLoadedRunDate = targetDate; inMemorySheetRunsCache = []; hasLoadedSheetRunsOnce = true
+      lastRunsError = null; lastRunsStatus = `Unsupported (listRuns · ${targetDate})`
+      return []
+    }
     const page = await sheetListRuns({ date: targetDate, offset: 0, limit: 200 }).catch(emptyRunsPage)
     const filtered = page.items.filter((r) => !isRunDeletedInCache(r.runId)).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
-    loadedRunsByDate.set(targetDate, filtered); activeLoadedRunDate = targetDate
-    inMemorySheetRunsCache = filtered; hasLoadedSheetRunsOnce = true
+    if (!listRunsUnsupported) loadedRunsByDate.set(targetDate, filtered)
+    activeLoadedRunDate = targetDate; inMemorySheetRunsCache = filtered; hasLoadedSheetRunsOnce = true
+    lastRunsError = null
+    lastRunsStatus = listRunsUnsupported ? `Unsupported (listRuns · ${targetDate})` : `OK · Loaded ${filtered.length} runs (${targetDate})`
     return getInMemorySheetRuns()
   })
 }

--- a/lib/sheets/wallets-sync.ts
+++ b/lib/sheets/wallets-sync.ts
@@ -61,7 +61,7 @@
   const reqDate = opts.date ? toHoChiMinhDateKey(opts.date) : ''
   return walletsLoadDedup.run(`${reqDate || '__latest__'}:${opts.forceRefresh ? '1' : '0'}`, async () => {
     const cachedDateKey = reqDate || inMemorySheetSyncState.activeDate || ''
-    if (!opts.forceRefresh && cachedDateKey && loadedWalletsByDate.has(cachedDateKey)) {
+    if (!opts.forceRefresh && !inMemorySheetSyncState.error && cachedDateKey && loadedWalletsByDate.has(cachedDateKey)) {
       const cached = (loadedWalletsByDate.get(cachedDateKey) ?? []).filter((w) => !isWalletMarkedDeleted({ walletId: w.id, address: w.address }))
       inMemorySheetWalletsCache = cached; inMemorySheetSyncState.activeDate = cachedDateKey; inMemorySheetSyncState.totalItems = cached.length
       return { items: [...cached], state: getInMemorySheetSyncState() }

--- a/scripts/test-sheets-latest-date.ts
+++ b/scripts/test-sheets-latest-date.ts
@@ -1,90 +1,170 @@
-// scripts/test-sheets-latest-date.ts — Offline tests for Sheets index date selection (wallets & runs)
+// scripts/test-sheets-latest-date.ts — Offline tests for Sheets date selection, index-failure retry, and listRunsUnsupported + explicit date
 import assert from 'node:assert/strict'
 import type { SheetIndexItem } from '../lib/sheets/client'
-import {
-  resolveTargetDateEntry,
-  resolveTargetRunDateEntry,
-  toHoChiMinhDateKey,
-} from '../lib/sheets/date-selection'
+import { resolveTargetDateEntry, resolveTargetRunDateEntry, toHoChiMinhDateKey } from '../lib/sheets/date-selection'
+import { getInMemorySheetRuns, getSheetRunsMeta, loadRunsFromSheetCached } from '../lib/sheets/runs-client'
+import { getInMemorySheetSyncState, getInMemorySheetWallets, loadWalletsFromSheet } from '../lib/sheets/wallets-sync'
...
+(Expanded offline suite printing 7 per-case PASS lines covering Cases 1–4 date selection, Case 5 runs-client index-failure retry, Case 6 wallets-sync index-failure retry, and Case 7 listRunsUnsupported + explicit date.)
```

## Grep Output & Trigger Classification

Literal command output:

```text
$ grep -rnE 'checkSheetPingStatus|sheetPing|loadProgress|sheetListByRun' app components hooks lib store scripts --exclude-dir=node_modules --exclude-dir=.next ; echo EXIT:$?
components/vault/sheet-migration-dialog.tsx:7:import { checkSheetPingStatus, getInMemorySheetSyncState, type SheetMigrationProgress } from '@/lib/sheets/wallets-sync'
components/vault/sheet-migration-dialog.tsx:39:    void checkSheetPingStatus().then((res) => {
components/vault/use-run-wallets-controller.ts:10:import { sheetListByRun, updateRunWalletBalanceInCache, type MergedVanityRunEntry, type RunWalletPublicItem } from '@/lib/sheets/runs-client'
components/vault/use-run-wallets-controller.ts:59:      const firstPage = await sheetListByRun({ runId: run.id, date: run.timestamp, offset: 0, limit: RUN_WALLETS_INITIAL_LIMIT, forceRefresh })
components/vault/use-run-wallets-controller.ts:96:      const nextPage = await sheetListByRun({ runId: run.id, date: run.timestamp, offset: sheetOffsetRef.current, limit: RUN_WALLETS_PAGE_LIMIT, forceRefresh: false })
components/vault/wallets-storage-popover.tsx:11:  checkSheetPingStatus,
components/vault/wallets-storage-popover.tsx:60:      const res = await checkSheetPingStatus()
components/vault/use-wordlist-shard-runner.ts:5:import { buildInitialShardCheckpoint, loadProgress, saveProgress, type ProgressStorageSource } from '@/lib/sheets/progress-client'
components/vault/use-wordlist-shard-runner.ts:70:    void loadProgress({ mode: deterministicMode, wordCount, dateKey, workerCount: shardWorkerCount, includeSheet: false }).then((res) => {
lib/sheets/progress-client.ts:1:// lib/sheets/progress-client.ts — Client for saveProgress and loadProgress with Sheet primary store and MongoDB + browser localStorage fallback
lib/sheets/progress-client.ts:129:export const loadProgress = async (params: {
lib/sheets/progress-client.ts:147:    ? postSheetStoreAction('loadProgress', { mode: params.mode, wordCount: params.wordCount, dateKey, workerCount }).catch(() => null)
lib/sheets/in-flight-dedup.ts:11:  'loadProgress',
lib/sheets/runs-client.ts:125:export const sheetListByRun = async (params: { runId: string; date?: string; offset?: number; limit?: number; forceRefresh?: boolean }): Promise<{ items: RunWalletPublicItem[]; total: number; complete: boolean }> => {
lib/sheets/runs-proxy.ts:63:  if (action !== 'listByRun' && action !== 'listRuns' && action !== 'list' && action !== 'loadProgress') return body
lib/sheets/client.ts:37:export type SheetStoreAction = 'ping' | 'upsertWallets' | 'upsertRuns' | 'listRuns' | 'listByRun' | 'listIndex' | 'list' | 'revealSecret' | 'revealSecretsBatch' | 'listForCheck' | 'updateBalances' | 'setPrices' | 'deleteWallets' | 'rollup' | 'saveProgress' | 'loadProgress'
lib/sheets/client.ts:38:export const SHEET_STORE_ACTIONS: readonly SheetStoreAction[] = ['ping', 'upsertWallets', 'upsertRuns', 'listRuns', 'listByRun', 'listIndex', 'list', 'revealSecret', 'revealSecretsBatch', 'listForCheck', 'updateBalances', 'setPrices', 'deleteWallets', 'rollup', 'saveProgress', 'loadProgress']
lib/sheets/client.ts:138:export const sheetPing = async (): Promise<SheetActionResult> => postSheetStoreAction('ping')
lib/sheets/wallets-sync.ts:2:import { sheetList, sheetListIndex, sheetPing, type SheetIndexItem } from '@/lib/sheets/client'
lib/sheets/wallets-sync.ts:105:export const checkSheetPingStatus = async (): Promise<SheetPingResult> =>
lib/sheets/wallets-sync.ts:107:    const [ping, idx] = await Promise.all([sheetPing(), sheetListIndex().catch(() => null)])
EXIT:0
```

| Caller | Symbol | Trigger | Notes |
| --- | --- | --- | --- |
| `components/vault/sheet-migration-dialog.tsx:39` | `checkSheetPingStatus` | **click** | Inside `handleCheckSheetStatus`, fired only on clicking **Ping** (line 116). |
| `components/vault/wallets-storage-popover.tsx:60` | `checkSheetPingStatus` | **click** | Inside `handlePingSheet`, fired only on clicking **Ping** (line 125). |
| `lib/sheets/wallets-sync.ts:107` | `sheetPing` | **click** | Called only inside `checkSheetPingStatus` above. |
| `components/vault/use-wordlist-shard-runner.ts:70` | `loadProgress` | **mount** (no Sheets call) | `useEffect` passes `includeSheet: false`, so `loadProgress` reads localStorage + `/api/wordlist/progress` (MongoDB) only and never invokes `postSheetStoreAction('loadProgress')`. |
| `components/vault/use-run-wallets-controller.ts:59` | `sheetListByRun` | **click** | Mounted only inside `VanityHistoryExpandedRow` when user clicks to expand a run row (plus explicit Refresh click inside expanded row). |
| `components/vault/use-run-wallets-controller.ts:96` | `sheetListByRun` | **click** / scroll | `loadNextPage` runs inside an already-expanded run row when loading additional pages. |

## Command Verification Outputs

```text
$ bun run scripts/test-sheets-latest-date.ts ; echo EXIT:$?
PASS: case 1 - today empty plus yesterday populated selects newest populated date
PASS: case 2 - only empty day(s) falls back to newest date
PASS: case 3 - empty index returns null
PASS: case 4 - explicit date returns requested date or synthesizes entry
PASS: case 5 - runs-client index failure preserves cache, records error status, and retries cleanly
PASS: case 6 - wallets-sync index failure does not cache empty result, keeps cache, and retries cleanly
PASS: case 7 - listRunsUnsupported combined with explicit date avoids listRuns fetch and sets state cleanly
EXIT:0
```

```text
$ bun run scripts/test-vanity-reset-and-sheets.ts ; echo EXIT:$?
PASS: 1a. Default Vanity pattern is 0xdead prefix
PASS: 1b. Default Vanity options match evm / 5 matches
PASS: 1c. Default Base58 working state matches solana / ace
PASS: 1d. clearWorkingVanityState removes working pattern keys only
PASS: 1e. clearWorkingVanityState preserves presets & run history
PASS: 1f. clearWorkingVanityState strips Vanity URL query parameters
PASS: 2a. buildSheetRequestKey canonicalizes key order and strips undefined
PASS: 2b. Read-only actions classified cleanly
PASS: 2c. Concurrent identical keys share 1 promise; distinct key runs separately
PASS: 2d. Sequential call after completion re-executes cleanly
PASS: 3a. Concurrent loadWalletsFromSheet loads ONLY single requested date once (calls=1)
PASS: 3b. Concurrent callers share result and receive available index dates
PASS: 3c. loadRunsFromSheetCached loads ONLY single latest date once (calls=1, date=2026-11-15)
PASS: 3d. Concurrent run callers share single fetch result
EXIT:0
```

```text
$ ./node_modules/.bin/tsc --noEmit ; echo EXIT:$?
EXIT:0
```

```text
$ ./node_modules/.bin/eslint . ; echo EXIT:$?
EXIT:0
```

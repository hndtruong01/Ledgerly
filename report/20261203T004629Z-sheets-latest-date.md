# Sheets Latest Populated Date Regression Fix Report

- **Timestamp (UTC)**: `2026-12-03T00:46:29Z`
- **Rules followed**: `RULES.md` (§3 file size caps, §4 module boundaries, §8 no `any`/casts/`ts-ignore`, §9 literal command outputs with `; echo EXIT:$?`).

## Summary of Changes

- Extracted pure date-normalization and index selection helpers into `lib/sheets/date-selection.ts`:
  - `toHoChiMinhDateKey` (canonical `Asia/Ho_Chi_Minh` `YYYY-MM-DD` formatter, re-exported by `lib/sheets/wallets-migrate.ts` and `lib/sheets/wallets-sync.ts`).
  - `sortSheetIndexDesc` (sorts a shallow copy of index items newest-first using normalized date keys).
  - `selectSheetIndexDateEntry(indexItems, metric, requestedDate?)`, `resolveTargetDateEntry(indexItems, requestedDate?)` (`metric = 'wallets'`), and `resolveTargetRunDateEntry(indexItems, requestedDate?)` (`metric = 'runs'`):
    - When `requestedDate` is non-empty, picks the matching normalized date entry from `indexItems` or synthesizes a zero-count entry for that date.
    - When `requestedDate` is omitted/blank, sorts descending by date and picks the newest entry where `wallets > 0` (or `runs > 0` for runs), falling back to the newest entry (`sorted[0]`), then `null` when the index is empty.
- Updated `lib/sheets/wallets-sync.ts` to use & re-export `resolveTargetDateEntry`, and reset `inMemorySheetSyncState.activeDate = null` when `targetEntry` is `null`.
- Updated `lib/sheets/runs-client.ts` to use & re-export `resolveTargetRunDateEntry`, avoiding any blind `sheetListRuns` fetch on empty index and ensuring an empty today (`runs: 0`) never hides yesterday's populated runs (`runs > 0`).
- Added offline tests in `scripts/test-sheets-latest-date.ts` covering:
  1. Today empty + yesterday populated (both wallets and runs, sorted & unsorted index inputs).
  2. Only an empty day (and multiple empty days falling back to newest date).
  3. Empty index (`null`).
  4. Explicit date (matching empty entry, missing synthesized entry, ISO HCMC conversion, blank string fallback).

## Changed & Added Files

| File | Action | Lines | SHA-256 |
| --- | --- | ---: | --- |
| `lib/sheets/date-selection.ts` | Added | 59 | `c73e41de133d51aa80d2562a2c0862959a44717e09fa511590fa1e14ed4b4334` |
| `lib/sheets/wallets-sync.ts` | Modified | 117 | `9ebd59b673a23f552cd4f125093d1d138ae89b537eb98b1c1d5389026677f8af` |
| `lib/sheets/runs-client.ts` | Modified | 147 | `5441833f9eebd6cde9628745a5a2fcafe17ea3dfbfe9eabe2044bf3720cf3050` |
| `lib/sheets/wallets-migrate.ts` | Modified | 115 | `26115b52ca64d08c8b29b59539915e1a8b5951c2df783b95d75dccabd8aa244a` |
| `scripts/test-sheets-latest-date.ts` | Added | 89 | `eb338a3cf5b06c04cbe6a542eb727ee71a3a12f20f176e4d13f2abeed5e8ac74` |

## Diff

### Modified Files

```diff
--- a/lib/sheets/wallets-sync.ts
+++ b/lib/sheets/wallets-sync.ts
@@ -1,11 +1,12 @@
 // lib/sheets/wallets-sync.ts — In-memory single-file Sheet Wallets loader, cache helpers, and re-exported migration helpers
 import { sheetList, sheetListIndex, sheetPing, type SheetIndexItem } from '@/lib/sheets/client'
+import { resolveTargetDateEntry, sortSheetIndexDesc, toHoChiMinhDateKey } from '@/lib/sheets/date-selection'
 import { createInFlightDeduplicator } from '@/lib/sheets/in-flight-dedup'
 import { isWalletMarkedDeleted, recordWalletOrigins } from '@/lib/sheets/wallet-origin'
-import { toHoChiMinhDateKey } from '@/lib/sheets/wallets-migrate'
 import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
 import type { RemoteAddressDto } from '@/types/wallet'
 
+export { resolveTargetDateEntry }
 export {
   migrateMongoWalletsToSheet,
   selectTestBatchWallets,
@@ -48,19 +49,11 @@
     for (const k of ['overviewUrl', 'masterUrl', 'indexUrl', 'sheetUrl', 'url']) { const v = raw[k]; if (typeof v === 'string' && v.trim()) return v.trim() }
     for (const k of ['overviewFileId', 'overviewId', 'masterFileId', 'spreadsheetId', 'fileId']) { const v = raw[k]; if (typeof v === 'string' && v.trim()) return `https://docs.google.com/spreadsheets/d/${v.trim()}/edit` }
   }
-  const todayKey = toHoChiMinhDateKey(), sorted = [...indexItems].sort((a, b) => b.date.localeCompare(a.date))
+  const todayKey = toHoChiMinhDateKey(), sorted = sortSheetIndexDesc(indexItems)
   const todayItem = sorted.find((i) => i.date === todayKey && (i.url.length > 0 || i.fileId.length > 0)), best = todayItem ?? sorted.find((i) => i.url.length > 0 || i.fileId.length > 0)
   return best ? (best.url || `https://docs.google.com/spreadsheets/d/${best.fileId}/edit`) : null
 }
 
-const resolveTargetDateEntry = (indexItems: readonly SheetIndexItem[], requestedDate?: string): SheetIndexItem | null => {
-  if (requestedDate) {
-    const key = toHoChiMinhDateKey(requestedDate)
-    return indexItems.find((i) => toHoChiMinhDateKey(i.date) === key) ?? { date: key, fileId: '', url: '', wallets: 0, runs: 0, checked: 0, funded: 0 }
-  }
-  return indexItems[0] ?? null
-}
-
 export const loadWalletsFromSheet = async (
   arg?: LoadWalletsFromSheetOptions | ((loaded: number, totalEst: number) => void),
 ): Promise<{ items: RemoteAddressDto[]; state: SheetSyncState }> => {
@@ -77,7 +70,7 @@
     try {
       const indexRes = await sheetListIndex()
       if (!indexRes.ok) throw new Error(indexRes.error || `HTTP ${indexRes.status}`)
-      const indexItems = [...indexRes.items].sort((a, b) => b.date.localeCompare(a.date)), dates = indexItems.map((i) => i.date)
+      const indexItems = sortSheetIndexDesc(indexRes.items), dates = indexItems.map((i) => i.date)
       const targetEntry = resolveTargetDateEntry(indexItems, opts.date)
       inMemorySheetSyncState.dates = dates; inMemorySheetSyncState.indexItems = indexItems
       inMemorySheetSyncState.overviewUrl = extractOverviewUrl(indexRes.raw, indexItems) ?? indexRes.overviewUrl
@@ -96,6 +89,8 @@
           else offset += PAGE_LIMIT
         }
         loadedWalletsByDate.set(targetDate, collected); inMemorySheetSyncState.activeDate = targetDate
+      } else {
+        inMemorySheetSyncState.activeDate = null
       }
       inMemorySheetWalletsCache = collected; inMemorySheetSyncState.totalItems = collected.length; inMemorySheetSyncState.lastSyncedAt = formatVietnamIsoTimestamp()
       inMemorySheetSyncState.lastStatus = `OK · Loaded ${collected.length} wallets (${inMemorySheetSyncState.activeDate ?? 'none'})`; inMemorySheetSyncState.isLoading = false

--- a/lib/sheets/runs-client.ts
+++ b/lib/sheets/runs-client.ts
@@ -3,6 +3,7 @@
 import type { VanityRunHistoryEntry } from '@/lib/vanity-presets'
 import type { PersistedBalanceSnapshot } from '@/types/wallet'
 import { isRecord, postSheetStoreAction, resolveSheetSpecialScore, sheetListIndex, toRemoteAddressDto } from './client'
+import { resolveTargetRunDateEntry, sortSheetIndexDesc, toHoChiMinhDateKey } from './date-selection'
 import { createInFlightDeduplicator } from './in-flight-dedup'
 import {
   mergeMongoAndSheetRuns as mergeMongoAndSheetRunsImpl,
@@ -12,7 +13,8 @@
   toSheetRunRecord,
 } from './runs-mappers'
 import { recordWalletOrigins } from './wallet-origin'
-import { toHoChiMinhDateKey } from './wallets-sync'
+
+export { resolveTargetRunDateEntry }
 
 export { toSheetRunPayload, toSheetRunRecord, type MergedVanityRunEntry, type RunWalletPublicItem, type SheetRunPayload } from './runs-mappers'
 
@@ -77,9 +79,15 @@
   if (!forceRefresh && !reqDate && hasLoadedSheetRunsOnce) return getInMemorySheetRuns()
   return runsLoadDedup.run(`${reqDate || '__latest__'}:${forceRefresh ? '1' : '0'}`, async () => {
     const indexRes = await sheetListIndex().catch(() => null)
-    const datesWithRuns = listRunsUnsupported ? [] : (indexRes?.items ?? []).filter((d) => d.runs > 0).map((d) => toHoChiMinhDateKey(d.date)).sort((a, b) => b.localeCompare(a))
-    availableRunDates = datesWithRuns.length > 0 ? datesWithRuns : (indexRes?.items ?? []).map((d) => toHoChiMinhDateKey(d.date)).sort((a, b) => b.localeCompare(a))
-    const targetDate = reqDate || (datesWithRuns[0] ?? availableRunDates[0] ?? toHoChiMinhDateKey())
+    const indexItems = sortSheetIndexDesc(indexRes?.items ?? [])
+    const datesWithRuns = listRunsUnsupported ? [] : indexItems.filter((d) => d.runs > 0).map((d) => toHoChiMinhDateKey(d.date))
+    availableRunDates = datesWithRuns.length > 0 ? datesWithRuns : indexItems.map((d) => toHoChiMinhDateKey(d.date))
+    const targetEntry = resolveTargetRunDateEntry(listRunsUnsupported ? [] : indexItems, reqDate || undefined)
+    if (!targetEntry) {
+      activeLoadedRunDate = null; inMemorySheetRunsCache = []; hasLoadedSheetRunsOnce = true
+      return []
+    }
+    const targetDate = toHoChiMinhDateKey(targetEntry.date)
     const page = await sheetListRuns({ date: targetDate, offset: 0, limit: 200 }).catch(emptyRunsPage)
     const filtered = page.items.filter((r) => !isRunDeletedInCache(r.runId)).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
     loadedRunsByDate.set(targetDate, filtered); activeLoadedRunDate = targetDate

--- a/lib/sheets/wallets-migrate.ts
+++ b/lib/sheets/wallets-migrate.ts
@@ -1,9 +1,12 @@
 // lib/sheets/wallets-migrate.ts — 200-batch MongoDB-to-Sheet wallet migration with per-date index verification
 import { resolveSheetSpecialScore, sheetListIndex, sheetUpsertWallets, type SheetWalletItem } from '@/lib/sheets/client'
+import { toHoChiMinhDateKey } from '@/lib/sheets/date-selection'
 import { isWalletOwnedByStore, recordWalletOrigins } from '@/lib/sheets/wallet-origin'
 import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
 import type { Wallet } from '@/types/wallet'
 
+export { toHoChiMinhDateKey }
+
 export interface SheetMigrationRefusedWallet { id: string; label: string; address: string; chain: string }
 export interface SheetDateCountComparison { date: string; sentCount: number; sheetCount: number; matched: boolean }
 export interface SheetMigrationProgress {
@@ -13,16 +16,6 @@
   verifiedSheetTotal: number | null; status: 'idle' | 'running' | 'verifying' | 'completed' | 'failed'; message: string
 }
 
-const HCMC_PARTS_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
-export const toHoChiMinhDateKey = (isoOrDate?: string): string => {
-  const trimmed = (isoOrDate ?? '').trim()
-  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
-  const parsed = trimmed ? new Date(trimmed) : new Date(), safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed
-  const parts = HCMC_PARTS_FMT.formatToParts(safeDate)
-  const y = parts.find((p) => p.type === 'year')?.value ?? '1970', m = parts.find((p) => p.type === 'month')?.value ?? '01', d = parts.find((p) => p.type === 'day')?.value ?? '01'
-  return `${y}-${m}-${d}`
-}
-
 export const selectTestBatchWallets = (
   wallets: readonly Wallet[],
   revealSecretFn: (id: string) => { secret?: string; privateKey?: string; seedPhrase?: string; wif?: string } | null,
```

## Call-Site Grep & Trigger Classification

Literal command output:

```text
$ grep -rnE 'loadWalletsFromSheet|ensureSheetWalletsLoaded|loadRunsFromSheetCached|sheetListIndex' app components hooks lib store scripts --exclude-dir=node_modules --exclude-dir=.next ; echo EXIT:$?
components/vault/wallets-storage-popover.tsx:13:  loadWalletsFromSheet,
components/vault/wallets-storage-popover.tsx:74:      const res = await loadWalletsFromSheet({ forceRefresh: true })
components/vault/vanity-history-tab.tsx:9:import { getInMemorySheetRuns, getSheetRunsMeta, loadRunsFromSheetCached, markRunsDeletedInCache, mergeMongoAndSheetRuns, type MergedVanityRunEntry, type SheetRunPayload } from '@/lib/sheets/runs-client'
components/vault/vanity-history-tab.tsx:50:      setSheetRuns(await loadRunsFromSheetCached({ ...(dateArg ? { date: dateArg } : {}), forceRefresh: force }))
hooks/use-run-results-sheet-loader.ts:5:import { getInMemorySheetSyncState, getInMemorySheetWallets, loadWalletsFromSheet } from '@/lib/sheets/wallets-sync'
hooks/use-run-results-sheet-loader.ts:30:      const res = await loadWalletsFromSheet({ ...(targetDate ? { date: targetDate } : {}), forceRefresh })
hooks/use-pickable-wallets.ts:17:  ensureSheetWalletsLoaded, filterPickableWallets, isSheetWalletsCacheLoading,
hooks/use-pickable-wallets.ts:97:    if (includeSheet) tasks.push(ensureSheetWalletsLoaded(true))
lib/sheets/activity-reconcile.ts:4:import { sheetList, sheetListIndex } from './client'
lib/sheets/activity-reconcile.ts:136:  const indexRes = await sheetListIndex()
lib/sheets/wallets-migrate.ts:2:import { resolveSheetSpecialScore, sheetListIndex, sheetUpsertWallets, type SheetWalletItem } from '@/lib/sheets/client'
lib/sheets/wallets-migrate.ts:97:    const idx = await sheetListIndex()
lib/sheets/runs-client.ts:1:// lib/sheets/runs-client.ts — Client actions for Sheet runs (single-date loadRunsFromSheetCached, listByRun) with in-memory cache and in-flight dedup
lib/sheets/runs-client.ts:5:import { isRecord, postSheetStoreAction, resolveSheetSpecialScore, sheetListIndex, toRemoteAddressDto } from './client'
lib/sheets/runs-client.ts:72:export const loadRunsFromSheetCached = async (arg: boolean | { date?: string; forceRefresh?: boolean } = false): Promise<SheetRunPayload[]> => {
lib/sheets/runs-client.ts:81:    const indexRes = await sheetListIndex().catch(() => null)
lib/sheets/client.ts:150:export const sheetListIndex = async (): Promise<SheetListIndexResult> => {
lib/sheets/wallets-sync.ts:2:import { sheetList, sheetListIndex, sheetPing, type SheetIndexItem } from '@/lib/sheets/client'
lib/sheets/wallets-sync.ts:57:export const loadWalletsFromSheet = async (
lib/sheets/wallets-sync.ts:71:      const indexRes = await sheetListIndex()
lib/sheets/wallets-sync.ts:107:    const [ping, idx] = await Promise.all([sheetPing(), sheetListIndex().catch(() => null)])
lib/pickable-wallets.ts:11:import { getInMemorySheetWallets, loadWalletsFromSheet } from '@/lib/sheets/wallets-sync'
lib/pickable-wallets.ts:39:export const ensureSheetWalletsLoaded = async (force: boolean = false): Promise<RemoteAddressDto[]> => {
lib/pickable-wallets.ts:44:  inFlightSheetLoad = loadWalletsFromSheet({ forceRefresh: true })
scripts/test-vanity-reset-and-sheets.ts:3:import { loadRunsFromSheetCached } from '../lib/sheets/runs-client'
scripts/test-vanity-reset-and-sheets.ts:4:import { loadWalletsFromSheet } from '../lib/sheets/wallets-sync'
scripts/test-vanity-reset-and-sheets.ts:115:      loadWalletsFromSheet({ date: '2026-11-14', forceRefresh: true }),
scripts/test-vanity-reset-and-sheets.ts:116:      loadWalletsFromSheet({ date: '2026-11-14', forceRefresh: true }),
scripts/test-vanity-reset-and-sheets.ts:119:    assert(walletListCalls.length === 1 && walletListCalls[0].date === '2026-11-14', `3a. Concurrent loadWalletsFromSheet loads ONLY single requested date once (calls=${walletListCalls.length})`)
scripts/test-vanity-reset-and-sheets.ts:124:      loadRunsFromSheetCached({ forceRefresh: true }),
scripts/test-vanity-reset-and-sheets.ts:125:      loadRunsFromSheetCached({ forceRefresh: true }),
scripts/test-vanity-reset-and-sheets.ts:128:    assert(runListCalls.length === 1 && runListCalls[0].date === '2026-11-15', `3c. loadRunsFromSheetCached loads ONLY single latest date once (calls=${runListCalls.length}, date=${runListCalls[0]?.date})`)
EXIT:0
```

| Call site | Symbol | Trigger | Notes |
| --- | --- | --- | --- |
| `components/vault/wallets-storage-popover.tsx:74` | `loadWalletsFromSheet` | **click** | Runs inside `handleSyncFromSheet` on clicking **Sync Sheet**. |
| `hooks/use-run-results-sheet-loader.ts:30` | `loadWalletsFromSheet` | **tab open** / **click** | `useEffect` fires only when `ownershipTab === 'run-results'` is open; date select & refresh button trigger on **click**. |
| `lib/pickable-wallets.ts:44` | `loadWalletsFromSheet` | **click** (via caller) | `ensureSheetWalletsLoaded(force)` returns in-memory cache unless `force === true`. |
| `hooks/use-pickable-wallets.ts:97` | `ensureSheetWalletsLoaded` | **click** | Runs inside `refresh()` only when user clicks the refresh icon in `PickFromWallets` (not on mount or dropdown open). |
| `components/vault/vanity-history-tab.tsx:50` | `loadRunsFromSheetCached` | **tab open** / **click** | `useEffect` (`autoLoadSheet`) mounts only when `VanitySecondaryPanels` opens `presets-history` tab; also on date select / Refresh **click**. |
| `lib/sheets/activity-reconcile.ts:136` | `sheetListIndex` | **click** | Inside `reconcileLedgerlyWithSheet`, called only on **Reconcile** button click. |
| `lib/sheets/wallets-migrate.ts:97` | `sheetListIndex` | **click** | Inside `migrateMongoWalletsToSheet`, called only on **Migrate** button click. |
| `lib/sheets/wallets-sync.ts:71` | `sheetListIndex` | **tab open** / **click** | Internal step of `loadWalletsFromSheet`. |
| `lib/sheets/wallets-sync.ts:107` | `sheetListIndex` | **click** | Inside `checkSheetPingStatus`, called only on **Ping** button click. |
| `lib/sheets/runs-client.ts:81` | `sheetListIndex` | **tab open** / **click** | Internal step of `loadRunsFromSheetCached`. |
| `scripts/test-vanity-reset-and-sheets.ts:115-125` | `loadWalletsFromSheet`, `loadRunsFromSheetCached` | **manual test** | CLI unit test harness (`mockFetch`). |

Zero `mount` triggers remain across `app`, `components`, `hooks`, `lib`, or `store`.

## Command Verification Outputs

```text
$ bun run scripts/test-sheets-latest-date.ts ; echo EXIT:$?
PASS: test-sheets-latest-date (today empty + yesterday populated, only empty day, empty index, explicit date)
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

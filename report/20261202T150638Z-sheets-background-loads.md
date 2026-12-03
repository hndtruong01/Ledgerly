# Remove Background Google Sheets Loads Report

- **Timestamp (UTC)**: `2026-12-02T15:06:38Z`
- **Rules followed**: `RULES.md` (§3 file size caps, §8 no `any`/casts/`ts-ignore`, §9 literal command outputs with `; echo EXIT:$?`).
- **MongoDB paths**: Untouched.
- **`next build` status**: Skipped due to low available memory (`free -m`: 5120 MB total, 2875 MB available, 0 MB swap).

## Per-Site Before & After Trigger Audit

### 1. `components/vault/wallets-storage-popover.tsx`
- **Before**:
  - Line 50–60 (`handleTogglePopover`): Opening the Storage popover automatically invoked `void checkSheetPingStatus().then(...)` (triggering `sheetPing()` + `sheetListIndex()` on every popover open).
  - Line 66 (`handleSyncFromSheet`): Explicit `Sync Sheet` button click called `loadWalletsFromSheet({ forceRefresh: true })`.
- **After**:
  - Line 50–52 (`handleTogglePopover`): Strictly toggles `setOpen((prev) => !prev)` — zero Sheet network calls on mount or popover open.
  - Line 54–67 (`handlePingSheet`) & Line 122–129 (`Ping` button): `checkSheetPingStatus()` runs only when the user explicitly clicks **Ping**.
  - Line 70–85 (`handleSyncFromSheet`): Runs only on explicit **Sync Sheet** click (and loads only the latest date).

### 2. `components/vault/sheet-migration-dialog.tsx`
- **Before**:
  - Line 31–35 (`useEffect([open])`): Only resets local modal state when closed; no Sheet ping/load on mount or dialog open.
  - Line 37–43 (`handleCheckSheetStatus`, wired to `Ping` button at line 116): Explicit click only.
  - Line 47–60 (`handleStartMigration`, wired to test/full migrate buttons at lines 184 & 187): Explicit click only.
- **After**:
  - Verified strictly explicit-click-only; no mount/open background Sheet loads present. Left unchanged.

### 3. `lib/sheets/activity-reconcile.ts`
- **Before**:
  - Line 132–190 (`reconcileLedgerlyWithSheet`): Triggered only by explicit **Reconcile** button click (`components/vault/sheet-activity-reconcile-panel.tsx:68-84`); single-date only (`if (chosenDate)` — no loop over all dates), but line 159 preferred `todayKey` from merged local+index dates rather than strictly the latest date.
- **After**:
  - Line 158–161: Resolves strictly the single latest date (`const chosenDate = options.date ? toHoChiMinhDateKey(options.date) : (indexDatesDesc[0] ?? expectedDatesDesc[0])`) and processes only that single date (`if (chosenDate)`). Never loops over all dates.

### 4. `lib/pickable-wallets.ts` & `hooks/use-pickable-wallets.ts` (`ensureSheetWalletsLoaded`)
- **Before**:
  - `lib/pickable-wallets.ts:39-49`: `ensureSheetWalletsLoaded(force = false)` called `loadWalletsFromSheet({ forceRefresh: force })` even when `force === false` if the cache had not been loaded once yet.
  - `hooks/use-pickable-wallets.ts:72-89`: Mount and `open` effects only hydrated MongoDB, Named Lists, and Address Book (never Sheets); line 97 called `ensureSheetWalletsLoaded(true)` only inside explicit `refresh()`.
- **After**:
  - `lib/pickable-wallets.ts:39-49`: `if (!force) return existing` — non-explicit calls return in-memory Sheet wallets only and never issue a Sheet network request. Only explicit user refresh (`force === true`) calls `loadWalletsFromSheet({ forceRefresh: true })` (latest date only).
  - `hooks/use-pickable-wallets.ts`: Unchanged (MongoDB paths untouched; Sheet load occurs strictly on explicit `refresh()` when `includeSheet` is true).

### 5. `lib/storage-backend/sheet-backend.ts`
- **Before**:
  - Line 94–101 (`list()`): Returns `getInMemorySheetWallets()` only (zero network calls). `save`, `updateBalance`, and `revealSecret` are explicit actions.
- **After**:
  - Verified strictly cache-only in `list()` with zero background Sheet loads. Left unchanged.

### 6. `setInterval` in `components/vault/activity-network-feed-tab.tsx` & `components/vault/wallets-batches-tab.tsx`
- **`components/vault/activity-network-feed-tab.tsx`**:
  - **Before**: Line 64–72 ran `setInterval` when user explicitly toggled Live mode ON, calling `loadFeed()` (`fetchNetworkFeedSnapshot` via RPC only — does not touch Sheets), but continued ticking when the browser tab was hidden.
  - **After**: Verified zero Sheet calls in `loadFeed()` / `lib/activity-rpc.ts`, and added `if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return` at line 68 so the interval runs only while the tab is visibly open.
- **`components/vault/wallets-batches-tab.tsx`**:
  - **Before**: Line 45–58 ran a 250ms `setInterval` strictly for the local 10-second `BulkDeleteUndoToast` countdown (`undoState.secondsLeft`). Touches no Sheets or network endpoints.
  - **After**: Verified zero Sheet calls; left unchanged.

### 7. Undated Loads Fetch Strictly Latest Date Only
- **`lib/sheets/wallets-sync.ts`** (`resolveTargetDateEntry`):
  - **Before** (lines 61–63): Preferred `todayItem` or first non-empty date instead of strictly the latest date.
  - **After** (line 61): `return indexItems[0] ?? null` (where `indexItems` is sorted descending by date `b.date.localeCompare(a.date)`), guaranteeing undated loads fetch only the single latest date.
- **`lib/sheets/runs-client.ts`** (`loadRunsFromSheetCached`):
  - **Before** (lines 82–83): Preferred `todayKey` over `datesWithRuns[0]`.
  - **After** (line 82): `const targetDate = reqDate || (datesWithRuns[0] ?? availableRunDates[0] ?? toHoChiMinhDateKey())`, fetching strictly the single latest date when `date` is omitted.
- **Tab-visible Sheet loaders verified**:
  - `hooks/use-run-results-sheet-loader.ts:43-48`: Runs only while `ownershipTab === 'run-results'` is open.
  - `components/vault/vanity-history-tab.tsx:55` (mounted via `components/vault/vanity-secondary-panels.tsx:45-52`): Runs only while `activeTab === 'presets-history'` is visibly open.

## Changed Files & SHA-256

| File | SHA-256 |
| --- | --- |
| `components/vault/wallets-storage-popover.tsx` | `ad725564204b824ca1e28b07ff5cf57b90cbe054b0159984ef8c3307f98416f9` |
| `lib/sheets/activity-reconcile.ts` | `2c1bab5cc67efd7f471ca54c56e66a0b18da3965965ace334d10386016f3ee20` |
| `lib/pickable-wallets.ts` | `5226e22df9697b6c9f0b195ac2bafe759fb39d13f1488b639b9e7f87880f8f95` |
| `lib/sheets/wallets-sync.ts` | `94f77924dbe3e91832c69eab4291b96c79513e02c1b9dff8562821f7fe3e8a31` |
| `lib/sheets/runs-client.ts` | `e9e58b7982e8e94f4490fff73fff97a0da8c80e5b7e770b1442834d6c7bbece2` |
| `components/vault/activity-network-feed-tab.tsx` | `e250655a15c5246d8d755c8467ab8e32032e2e4796c11be77cb8cd1a725b59c9` |

## Diff

```diff
--- a/components/vault/wallets-storage-popover.tsx
+++ b/components/vault/wallets-storage-popover.tsx
@@ -26,6 +26,7 @@
   const [open, setOpen] = useState<boolean>(false)
   const [syncState, setSyncState] = useState<SheetSyncState>(() => getInMemorySheetSyncState())
   const [isSyncing, setIsSyncing] = useState<boolean>(false)
+  const [isPinging, setIsPinging] = useState<boolean>(false)
   const [statusText, setStatusText] = useState<string>(() => getInMemorySheetSyncState().lastStatus ?? 'Ready')
   const [overviewUrl, setOverviewUrl] = useState<string | null>(() => getInMemorySheetSyncState().overviewUrl)
   const [todayUrl, setTodayUrl] = useState<string | null>(null)
@@ -48,15 +49,22 @@
   }, [open])
 
   const handleTogglePopover = (): void => {
-    const nextOpen = !open
-    setOpen(nextOpen)
-    if (!nextOpen) return
-    void checkSheetPingStatus().then((res) => {
+    setOpen((prev) => !prev)
+  }
+
+  const handlePingSheet = async (): Promise<void> => {
+    if (isPinging) return
+    setIsPinging(true)
+    setStatusText('Checking…')
+    try {
+      const res = await checkSheetPingStatus()
       setStatusText(res.status)
       if (res.overviewUrl) setOverviewUrl(res.overviewUrl)
       if (res.todayUrl) setTodayUrl(res.todayUrl)
       if (res.todayDate) setTodayDate(res.todayDate)
-    })
+    } finally {
+      setIsPinging(false)
+    }
   }
 
   const handleSyncFromSheet = async (): Promise<void> => {
@@ -106,9 +114,19 @@
               <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
               <span>Storage &amp; Sheet Sync</span>
             </span>
-            <span className="font-mono text-[11px] text-slate-400">
-              <strong className={isHealthy ? 'text-emerald-300' : 'text-slate-300'}>{statusText}</strong>
-              {syncState.totalItems > 0 ? ` (${syncState.totalItems})` : ''}
+            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
+              <span>
+                <strong className={isHealthy ? 'text-emerald-300' : 'text-slate-300'}>{statusText}</strong>
+                {syncState.totalItems > 0 ? ` (${syncState.totalItems})` : ''}
+              </span>
+              <button
+                type="button"
+                disabled={isPinging}
+                onClick={() => void handlePingSheet()}
+                className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] text-sky-300 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
+              >
+                {isPinging ? '…' : 'Ping'}
+              </button>
             </span>
           </div>

--- a/lib/sheets/activity-reconcile.ts
+++ b/lib/sheets/activity-reconcile.ts
@@ -155,8 +155,9 @@
   const indexCountByDate = new Map<string, number>()
   for (const item of indexRes.items) indexCountByDate.set(item.date, Math.max(0, item.wallets))
 
-  const allDates = Array.from(new Set([...expectedByDate.keys(), ...indexCountByDate.keys()])).sort((a, b) => b.localeCompare(a))
-  const todayKey = toHoChiMinhDateKey(), chosenDate = options.date ? toHoChiMinhDateKey(options.date) : (allDates.includes(todayKey) ? todayKey : allDates[0])
+  const indexDatesDesc = Array.from(indexCountByDate.keys()).sort((a, b) => b.localeCompare(a))
+  const expectedDatesDesc = Array.from(expectedByDate.keys()).sort((a, b) => b.localeCompare(a))
+  const chosenDate = options.date ? toHoChiMinhDateKey(options.date) : (indexDatesDesc[0] ?? expectedDatesDesc[0])
   const rows: SheetDateReconcileRow[] = []
   if (chosenDate) {
     const date = chosenDate

--- a/lib/pickable-wallets.ts
+++ b/lib/pickable-wallets.ts
@@ -38,10 +38,10 @@
 
 export const ensureSheetWalletsLoaded = async (force: boolean = false): Promise<RemoteAddressDto[]> => {
   const existing = getInMemorySheetWallets()
-  if (!force && (sheetLoadedOnce || existing.length > 0)) { sheetLoadedOnce = true; return existing }
+  if (!force) return existing
   if (inFlightSheetLoad) return inFlightSheetLoad
   sheetLoading = true; notifySheetListeners()
-  inFlightSheetLoad = loadWalletsFromSheet({ forceRefresh: force })
+  inFlightSheetLoad = loadWalletsFromSheet({ forceRefresh: true })
     .then((res) => res.items)
     .catch(() => getInMemorySheetWallets())
     .finally(() => { sheetLoadedOnce = true; sheetLoading = false; inFlightSheetLoad = null; notifySheetListeners() })

--- a/lib/sheets/wallets-sync.ts
+++ b/lib/sheets/wallets-sync.ts
@@ -58,9 +58,7 @@
     const key = toHoChiMinhDateKey(requestedDate)
     return indexItems.find((i) => toHoChiMinhDateKey(i.date) === key) ?? { date: key, fileId: '', url: '', wallets: 0, runs: 0, checked: 0, funded: 0 }
   }
-  const todayKey = toHoChiMinhDateKey(), todayItem = indexItems.find((i) => toHoChiMinhDateKey(i.date) === todayKey)
-  if (todayItem && (todayItem.wallets > 0 || indexItems.length === 1)) return todayItem
-  return indexItems.find((i) => i.wallets > 0) ?? todayItem ?? indexItems[0] ?? null
+  return indexItems[0] ?? null
 }
 
 export const loadWalletsFromSheet = async (

--- a/lib/sheets/runs-client.ts
+++ b/lib/sheets/runs-client.ts
@@ -79,8 +79,7 @@
     const indexRes = await sheetListIndex().catch(() => null)
     const datesWithRuns = listRunsUnsupported ? [] : (indexRes?.items ?? []).filter((d) => d.runs > 0).map((d) => toHoChiMinhDateKey(d.date)).sort((a, b) => b.localeCompare(a))
     availableRunDates = datesWithRuns.length > 0 ? datesWithRuns : (indexRes?.items ?? []).map((d) => toHoChiMinhDateKey(d.date)).sort((a, b) => b.localeCompare(a))
-    const todayKey = toHoChiMinhDateKey()
-    const targetDate = reqDate || (datesWithRuns.includes(todayKey) ? todayKey : datesWithRuns[0] ?? todayKey)
+    const targetDate = reqDate || (datesWithRuns[0] ?? availableRunDates[0] ?? toHoChiMinhDateKey())
     const page = await sheetListRuns({ date: targetDate, offset: 0, limit: 200 }).catch(emptyRunsPage)
     const filtered = page.items.filter((r) => !isRunDeletedInCache(r.runId)).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
     loadedRunsByDate.set(targetDate, filtered); activeLoadedRunDate = targetDate

--- a/components/vault/activity-network-feed-tab.tsx
+++ b/components/vault/activity-network-feed-tab.tsx
@@ -65,6 +65,7 @@
     if (!isLive) { if (timerRef.current) clearInterval(timerRef.current); return }
     setSecRemaining(AUTO_STOP_SEC)
     timerRef.current = setInterval(() => {
+      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
       setSecRemaining((prev) => { if (prev <= 1) { setIsLive(false); return 0 }; return prev - 1 })
       void loadFeed()
     }, POLL_INTERVAL_MS)
```

## TypeScript & ESLint Outputs

```text
$ ./node_modules/.bin/tsc --noEmit ; echo EXIT:$?
EXIT:0
```

```text
$ ./node_modules/.bin/eslint . ; echo EXIT:$?
EXIT:0
```

```text
$ free -m
               total        used        free      shared  buff/cache   available
Mem:            5120        1148        2875         960        1095        2875
Swap:              0           0           0
```
(`next build` skipped due to low available RAM with 0 MB swap.)

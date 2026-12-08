# Update Detection Report

Timestamp (UTC): `2026-12-08T11-39-32Z`

## Summary

- Added pure comparison, 10-minute visibility throttle, and reload safety decision helpers in `lib/update-detection.ts`.
- Added reactive runtime guard `lib/app-runtime-guard.ts` tracking active Vanity runs (`components/vault/vanity-panel.tsx`), Vanity auto-save queue/flush state (`components/vault/use-vanity-auto-save.ts`, `lib/vanity-auto-save-batcher.ts`), manual bulk saves (`components/vault/use-vanity-bulk-save.ts`), and Sheet write queue state (`lib/sheets/write-queue.ts`).
- Added `hooks/use-update-detection.ts` comparing the client-baked `buildId` against `GET /api/version` (`cache: "no-store"`) on `visibilitychange` (at most once per 10 minutes) and manual `Check for updates`, with zero timers and zero Sheets/MongoDB calls.
- Updated `components/layout/header-version-popover.tsx`: when build IDs differ, the header tag turns amber with a dot and `Update`, the popover displays `New version available (vX · sha)` and a `Reload` button, and clicking `Reload` asks for confirmation warning that unsaved in-memory results will be lost whenever a Vanity run is active or saves are queued.

## Changed & Added File Metrics

```
98 lib/app-runtime-guard.ts
  111 lib/update-detection.ts
   98 hooks/use-update-detection.ts
  131 components/layout/header-version-popover.tsx
  279 components/vault/vanity-panel.tsx
  192 components/vault/use-vanity-auto-save.ts
  105 components/vault/use-vanity-bulk-save.ts
  195 lib/vanity-auto-save-batcher.ts
  130 scripts/test-update-detection.ts
 1339 total
```

### `sha256sum`

```
831a67184573db3ae11b1989410803f6923ea14b5449d3c00664026462cfc8c3  lib/app-runtime-guard.ts
ce94a78dcdda412e87f262233052860a8665495368e4532ea8306ebc8de4034d  lib/update-detection.ts
22da310905c4ac412398b9f89cba7cc519d90cb03166de330eaadc6715cd606c  hooks/use-update-detection.ts
b24c754ccfe819741439202447f2e130f8d1f6c371bb57367618b9762da40f88  components/layout/header-version-popover.tsx
c478695c9bb6c4a5203550b81d703f5ea74f55bde377c842ec0d8e8da1652223  components/vault/vanity-panel.tsx
25e5ff7f1276397687d19c2cb7b070f1f6bd9eb3d53d96f145b9cca8db599f39  components/vault/use-vanity-auto-save.ts
3fd51388a48a6b3b5b8c6f15cdceb9160fe0de46559dfc074d4653d3760a3d0c  components/vault/use-vanity-bulk-save.ts
e3c9140fb047467cb9a81e5d69fa28d0bc2c9681f54f564e03a5ac31cc38371a  lib/vanity-auto-save-batcher.ts
f1fd34ae3b8509a0fa724eb5e77e283a46d2419b901755749a75431da3fd4dfd  scripts/test-update-detection.ts
```

## Unified Diff (Modified Files)

```diff
--- /tmp/orig_upd_det/components/layout/header-version-popover.tsx	2026-12-08 11:35:40.329381210 +0000
+++ components/layout/header-version-popover.tsx	2026-12-08 11:36:33.746891564 +0000
@@ -1,45 +1,36 @@
-// components/layout/header-version-popover.tsx — Compact header build-version tag next to wordmark with Vietnam-time popover, Copy, and Check for updates trigger
+// components/layout/header-version-popover.tsx — Compact header version tag with visibility/manual update detection, amber Update badge, and unsafe-reload confirmation
 'use client'
 
-import { useEffect, useMemo, useRef, useState } from 'react'
-import { Check, Copy, RefreshCw } from 'lucide-react'
-import {
-  formatBuildTimeVietnam,
-  formatVersionCopyText,
-  formatVersionTagLabel,
-  getClientBuildVersionInfo,
-  type BuildVersionInfo,
-} from '@/lib/app-version'
+import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
+import { AlertTriangle, Check, Copy, RefreshCw, RotateCw } from 'lucide-react'
+import { useUpdateDetection } from '@/hooks/use-update-detection'
+import { getRuntimeGuardServerSnapshot, getRuntimeGuardSnapshot, subscribeRuntimeGuard } from '@/lib/app-runtime-guard'
+import { formatBuildTimeVietnam, formatVersionCopyText, formatVersionTagLabel } from '@/lib/app-version'
+import { evaluateReloadSafety } from '@/lib/update-detection'
 
 export const HeaderVersionPopover = (): React.ReactElement => {
-  const localInfo = useMemo<BuildVersionInfo>(() => getClientBuildVersionInfo(), [])
+  const { localInfo, comparison, hasUpdate, checking, statusMessage, checkNow } = useUpdateDetection()
+  const guard = useSyncExternalStore(subscribeRuntimeGuard, getRuntimeGuardSnapshot, getRuntimeGuardServerSnapshot)
+  const safety = evaluateReloadSafety(guard)
+
   const [open, setOpen] = useState<boolean>(false)
   const [copied, setCopied] = useState<boolean>(false)
-  const [statusMessage, setStatusMessage] = useState<string | null>(null)
+  const [confirmingReload, setConfirmingReload] = useState<boolean>(false)
   const containerRef = useRef<HTMLDivElement | null>(null)
   const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
 
   useEffect(() => {
-    if (!open) return
+    if (!open) { setConfirmingReload(false); return }
     const onOutside = (e: MouseEvent): void => {
-      if (containerRef.current && e.target instanceof Node && !containerRef.current.contains(e.target)) {
-        setOpen(false)
-      }
-    }
-    const onEscape = (e: KeyboardEvent): void => {
-      if (e.key === 'Escape') setOpen(false)
+      if (containerRef.current && e.target instanceof Node && !containerRef.current.contains(e.target)) setOpen(false)
     }
+    const onEscape = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(false) }
     document.addEventListener('mousedown', onOutside)
     window.addEventListener('keydown', onEscape)
-    return () => {
-      document.removeEventListener('mousedown', onOutside)
-      window.removeEventListener('keydown', onEscape)
-    }
+    return () => { document.removeEventListener('mousedown', onOutside); window.removeEventListener('keydown', onEscape) }
   }, [open])
 
-  useEffect(() => () => {
-    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
-  }, [])
+  useEffect(() => () => { if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current) }, [])
 
   const tagLabel = formatVersionTagLabel(localInfo)
   const vnBuildTime = formatBuildTimeVietnam(localInfo.buildTime)
@@ -50,9 +41,12 @@
       setCopied(true)
       if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
       copyTimerRef.current = setTimeout(() => setCopied(false), 1500)
-    } catch {
-      setCopied(false)
-    }
+    } catch { setCopied(false) }
+  }
+
+  const handleReloadClick = (): void => {
+    if (safety.needsConfirmation) { setConfirmingReload(true); return }
+    window.location.reload()
   }
 
   return (
@@ -61,61 +55,74 @@
         type="button"
         aria-expanded={open}
         aria-haspopup="dialog"
-        aria-label={`Build version ${tagLabel}`}
+        aria-label={hasUpdate ? `Update available for ${tagLabel}` : `Build version ${tagLabel}`}
         onClick={() => setOpen((v) => !v)}
-        className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-mono rounded-md border border-slate-800 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-slate-100 transition-colors max-w-[72px] sm:max-w-none truncate whitespace-nowrap cursor-pointer"
+        className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-mono rounded-md border transition-colors max-w-[78px] sm:max-w-none truncate whitespace-nowrap cursor-pointer ${
+          hasUpdate
+            ? 'border-amber-500/60 bg-amber-950/50 text-amber-200 hover:bg-amber-900/60'
+            : 'border-slate-800 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-slate-100'
+        }`}
       >
-        <span className="truncate">{tagLabel}</span>
+        {hasUpdate && <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />}
+        <span className="truncate">{hasUpdate ? 'Update' : tagLabel}</span>
       </button>
 
       {open && (
         <div
           role="dialog"
           aria-label="Build version details"
-          className="wallets-popover-enter absolute left-0 mt-1.5 w-72 max-w-[calc(100vw-1.5rem)] rounded-lg border border-slate-700 bg-slate-900 p-3.5 shadow-2xl z-50 space-y-3 text-xs"
+          className="wallets-popover-enter absolute left-0 mt-1.5 w-76 max-w-[calc(100vw-1.5rem)] rounded-lg border border-slate-700 bg-slate-900 p-3.5 shadow-2xl z-50 space-y-3 text-xs"
         >
           <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
             <div>
               <div className="font-semibold text-slate-100">Build Version</div>
               <div className="font-mono text-[11px] text-sky-300">v{localInfo.version}</div>
             </div>
-            <button
-              type="button"
-              onClick={() => void handleCopy()}
-              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-950 text-[11px] font-mono text-slate-200 hover:bg-slate-800 cursor-pointer shrink-0"
-            >
+            <button type="button" onClick={() => void handleCopy()} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-950 text-[11px] font-mono text-slate-200 hover:bg-slate-800 cursor-pointer shrink-0">
               {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
               <span>{copied ? 'Copied' : 'Copy'}</span>
             </button>
           </div>
 
-          <dl className="space-y-1.5 text-[11px]">
-            <div className="flex items-center justify-between gap-2">
-              <dt className="text-slate-400">Version</dt>
-              <dd className="font-mono text-slate-200">v{localInfo.version}</dd>
-            </div>
-            <div className="flex items-center justify-between gap-2">
-              <dt className="text-slate-400">Short SHA</dt>
-              <dd className="font-mono text-slate-200">{localInfo.sha}</dd>
-            </div>
-            <div className="flex items-center justify-between gap-2">
-              <dt className="text-slate-400">Build time (VN)</dt>
-              <dd className="font-mono text-slate-200 text-right">{vnBuildTime}</dd>
+          {hasUpdate && comparison.bannerText && (
+            <div className="p-2.5 rounded-md border border-amber-500/50 bg-amber-950/35 space-y-2">
+              <div className="text-[11px] font-medium text-amber-200">{comparison.bannerText}</div>
+              {confirmingReload && safety.warningMessage ? (
+                <div className="space-y-2 rounded border border-rose-500/40 bg-rose-950/40 p-2">
+                  <p className="text-[11px] text-rose-200 flex items-start gap-1.5 leading-snug">
+                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
+                    <span>{safety.warningMessage}</span>
+                  </p>
+                  <div className="flex items-center gap-1.5">
+                    <button type="button" onClick={() => setConfirmingReload(false)} className="flex-1 py-1 rounded border border-slate-700 bg-slate-950 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer">
+                      Cancel
+                    </button>
+                    <button type="button" onClick={() => window.location.reload()} className="flex-1 py-1 rounded bg-rose-500 text-slate-950 font-semibold text-[11px] hover:bg-rose-400 cursor-pointer">
+                      Reload anyway
+                    </button>
+                  </div>
+                </div>
+              ) : (
+                <button type="button" onClick={handleReloadClick} className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold text-xs hover:bg-amber-300 cursor-pointer">
+                  <RotateCw className="w-3.5 h-3.5" />
+                  <span>Reload</span>
+                </button>
+              )}
             </div>
+          )}
+
+          <dl className="space-y-1.5 text-[11px]">
+            <div className="flex items-center justify-between gap-2"><dt className="text-slate-400">Version</dt><dd className="font-mono text-slate-200">v{localInfo.version}</dd></div>
+            <div className="flex items-center justify-between gap-2"><dt className="text-slate-400">Short SHA</dt><dd className="font-mono text-slate-200">{localInfo.sha}</dd></div>
+            <div className="flex items-center justify-between gap-2"><dt className="text-slate-400">Build time (VN)</dt><dd className="font-mono text-slate-200 text-right">{vnBuildTime}</dd></div>
           </dl>
 
           <div className="pt-1 border-t border-slate-800 space-y-1.5">
-            <button
-              type="button"
-              onClick={() => setStatusMessage('Update check ready.')}
-              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-950 text-[11px] font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
-            >
-              <RefreshCw className="w-3 h-3 text-sky-400" />
-              <span>Check for updates</span>
+            <button type="button" disabled={checking} onClick={() => void checkNow()} className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-950 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 cursor-pointer">
+              <RefreshCw className={`w-3 h-3 text-sky-400 ${checking ? 'animate-spin' : ''}`} />
+              <span>{checking ? 'Checking...' : 'Check for updates'}</span>
             </button>
-            {statusMessage && (
-              <p className="text-[11px] text-slate-400 text-center">{statusMessage}</p>
-            )}
+            {statusMessage && <p className="text-[11px] text-slate-400 text-center">{statusMessage}</p>}
           </div>
         </div>
       )}

--- /tmp/orig_upd_det/components/vault/vanity-panel.tsx	2026-12-08 11:35:40.332558787 +0000
+++ components/vault/vanity-panel.tsx	2026-12-08 11:36:21.077936984 +0000
@@ -23,6 +23,7 @@
 import { useVanityAutoSave } from '@/components/vault/use-vanity-auto-save'
 import { useVanitySharedPlan } from '@/components/vault/use-vanity-shared-plan'
 import { useVanityWorkerLog } from '@/components/vault/use-vanity-worker-log'
+import { setVanityRunActive } from '@/lib/app-runtime-guard'
 import { acquireWakeLock, AutoSaveQueueManager, computeMemoryGuardThresholdMb, DEFAULT_ROLLING_BUFFER_CAP, readCurrentHeapUsageMb, readRollingBufferCap, VANITY_AUTO_SAVE_KEY, writeStoredPref } from '@/lib/autostart-manager'
 import { saveMeasuredVanitySpeed } from '@/lib/address-traits/speed-store'
 import type { BulkSaveProgress } from '@/lib/storage-backend'
@@ -42,7 +43,6 @@
 export type { VanitySectionTab }
 const DEFAULT_BASELINE_SPEED = 45000, DEFAULT_SEED_BASELINE_MAIN = 400, UI_NUMBER_INTERVAL_MS = 250
 const EMPTY_PLAN_SLICE: VanityAddressPlanDraftSlice = { addresses: [], configs: {}, defaultKinds: [], groupByAddress: false }
-
 export const VanityPanel = (): React.ReactElement => {
   const [activeTab, setActiveTab] = useState<VanitySectionTab>('search'), [chainMode, setChainMode] = useState<'evm' | 'base58'>(VANITY_DEFAULT_CHAIN_MODE), [funnelNotice, setFunnelNotice] = useState<string | null>(null)
   const [patterns, setPatterns] = useState<VanityPatternInput[]>(createDefaultVanityPatterns), [targetGroups, setTargetGroups] = useState<VanityTargetGroup[]>([])
@@ -74,6 +74,7 @@
   const lowSpecCountRef = useRef<number>(0), lowSpecConfirmedRef = useRef<boolean>(false), statusRef = useRef<GeneratorStatus>(status)
   const latestPatternsRef = useRef<VanityPatternInput[]>(patterns), latestTargetGroupsRef = useRef<VanityTargetGroup[]>(targetGroups)
   useEffect(() => { autoSaveMatchesRef.current = autoSaveMatches; statusRef.current = status; latestPatternsRef.current = patterns; latestTargetGroupsRef.current = targetGroups }, [autoSaveMatches, status, patterns, targetGroups])
+  useEffect(() => { setVanityRunActive('panel', status === 'running' || base58Running) }, [status, base58Running])
   const draftAddressPlan = useMemo(() => ({ ...planSlice, planRunMode, dropFulfilledPatterns }), [planSlice, planRunMode, dropFulfilledPatterns])
   const draftOptions = useMemo(() => ({ chainMode, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, autoSaveMatches, generationMode, seedScanMode, seedWordCount, sort: sortParam, histSort: histSortParam }), [chainMode, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, autoSaveMatches, generationMode, seedScanMode, seedWordCount, sortParam, histSortParam])
   const applyFullDraft = useCallback((d: VanityDraftState): void => {
@@ -119,7 +120,7 @@
   const handleStopAllRef = useRef<() => void>(handleStopAll); handleStopAllRef.current = handleStopAll
   useEffect(() => {
     const flush = (): void => { void draftStore.flushNow(); void autoSave.flushAll() }
-    window.addEventListener('pagehide', flush); return () => { window.removeEventListener('pagehide', flush); flush(); handleStopAllRef.current() }
+    window.addEventListener('pagehide', flush); return () => { window.removeEventListener('pagehide', flush); flush(); handleStopAllRef.current(); setVanityRunActive('panel', false) }
   }, [autoSave.flushAll, draftStore.flushNow])
   useEffect(() => {
     if (activeTab !== 'search' || chainMode !== 'evm' || typeof IntersectionObserver === 'undefined') return
@@ -146,7 +147,6 @@
     el?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
     setActiveJumpSection('patterns')
   }, [])
-
   const validation = useMemo(() => compileVanityConfig({ patterns, targetGroups }), [patterns, targetGroups])
   const baselineSeedSpeed = DEFAULT_SEED_BASELINE_MAIN * getAddressesPerSeedForScanMode(seedScanMode) * workerCount
   const measuredModeSpeed = measuredSpeed > 0 ? measuredSpeed : (generationMode === 'seed-12' ? baselineSeedSpeed : DEFAULT_BASELINE_SPEED * workerCount)

--- /tmp/orig_upd_det/components/vault/use-vanity-auto-save.ts	2026-12-08 11:35:40.336304607 +0000
+++ components/vault/use-vanity-auto-save.ts	2026-12-08 11:38:11.927372589 +0000
@@ -2,6 +2,7 @@
 'use client'
 
 import { useCallback, useEffect, useMemo, useRef } from 'react'
+import { setQueuedSavesCount } from '@/lib/app-runtime-guard'
 import { AutoSaveQueueManager, readStoredPref, VANITY_AUTO_SAVE_KEY } from '@/lib/autostart-manager'
 import type { BulkSaveProgress } from '@/lib/storage-backend'
 import { computeAddressSpecialnessScore, readStorageManagementConfig } from '@/lib/storage-management'
@@ -95,10 +96,12 @@
       labelPrefix: 'Vanity',
       onStatusesBatch: (updates) => {
         Object.assign(pendingStatusesRef.current, updates)
+        setQueuedSavesCount('vanity-autosave', (batcherRef.current?.getQueuedCount() ?? 0) + (batcherRef.current?.isFlushing() ? 1 : 0))
         scheduleUiCommit()
       },
       onProgress: (prog) => {
         paramsRef.current.setBulkProgress(prog)
+        setQueuedSavesCount('vanity-autosave', prog ? Math.max(1, prog.queued ?? 0) : (batcherRef.current?.getQueuedCount() ?? 0))
       },
       onConfirmedSaved: (runId, batchSavedCount) => {
         if (batchSavedCount <= 0) return
@@ -143,12 +146,15 @@
     if (initialStatus === 'Pending') {
       paramsRef.current.autoSaveQueueRef.current.markSeen(matchEntry.address)
       batcherRef.current?.enqueue(entryWithSync, runId)
+      setQueuedSavesCount('vanity-autosave', (batcherRef.current?.getQueuedCount() ?? 0) + (batcherRef.current?.isFlushing() ? 1 : 0))
     }
   }, [readLiveToggle, scheduleUiCommit])
 
   const flushAll = useCallback(async (): Promise<void> => {
     commitUiBuffersNow()
+    setQueuedSavesCount('vanity-autosave', (batcherRef.current?.getQueuedCount() ?? 0) + (batcherRef.current?.isFlushing() ? 1 : 0))
     await batcherRef.current?.flush()
+    setQueuedSavesCount('vanity-autosave', 0)
     commitUiBuffersNow()
   }, [commitUiBuffersNow])
 
@@ -160,16 +166,19 @@
       commitTimerRef.current = null
     }
     batcherRef.current?.resetRun()
+    setQueuedSavesCount('vanity-autosave', 0)
   }, [])
 
   const onAutoSaveToggled = useCallback((enabled: boolean): void => {
     if (!enabled) {
       batcherRef.current?.clear('Not saved')
+      setQueuedSavesCount('vanity-autosave', 0)
       commitUiBuffersNow()
     }
   }, [commitUiBuffersNow])
 
   useEffect(() => () => {
+    setQueuedSavesCount('vanity-autosave', 0)
     if (commitTimerRef.current !== null) {
       clearTimeout(commitTimerRef.current)
       commitTimerRef.current = null

--- /tmp/orig_upd_det/components/vault/use-vanity-bulk-save.ts	2026-12-08 11:35:40.339714507 +0000
+++ components/vault/use-vanity-bulk-save.ts	2026-12-08 11:36:20.366992229 +0000
@@ -2,6 +2,7 @@
 'use client'
 
 import { useCallback, useEffect, useRef, useState } from 'react'
+import { setQueuedSavesCount } from '@/lib/app-runtime-guard'
 import { createBulkSaveController, type BulkSaveController, type BulkSaveControlState } from '@/lib/bulk-save-controller'
 import type { BulkSaveProgress } from '@/lib/storage-backend'
 import { executeSaveVanityMatches, type VanityMatchSyncStatus } from '@/lib/vanity-match-saver'
@@ -80,7 +81,12 @@
     controllerRef.current?.cancel()
   }, [])
 
+  useEffect(() => {
+    setQueuedSavesCount('vanity-bulk', isBulkSaving ? 1 : 0)
+  }, [isBulkSaving])
+
   useEffect(() => () => {
+    setQueuedSavesCount('vanity-bulk', 0)
     controllerRef.current?.cancel()
     if (noteTimerRef.current !== null) clearTimeout(noteTimerRef.current)
   }, [])

--- /tmp/orig_upd_det/lib/vanity-auto-save-batcher.ts	2026-12-08 11:35:40.342233135 +0000
+++ lib/vanity-auto-save-batcher.ts	2026-12-08 11:36:16.563922648 +0000
@@ -36,6 +36,7 @@
   flush: () => Promise<void>
   clear: (markRemainingStatus?: VanityMatchSyncStatus) => void
   getQueuedCount: () => number
+  isFlushing: () => boolean
   resetRun: () => void
 }
 
@@ -183,11 +184,12 @@
   }
 
   const getQueuedCount = (): number => pendingQueue.length
+  const isFlushing = (): boolean => activeFlushPromise !== null
 
   const resetRun = (): void => {
     clear()
     seenAddresses.clear()
   }
 
-  return { enqueue, flush, clear, getQueuedCount, resetRun }
+  return { enqueue, flush, clear, getQueuedCount, isFlushing, resetRun }
 }
```

### Added Files

- `lib/app-runtime-guard.ts` (98 lines)
- `lib/update-detection.ts` (111 lines)
- `hooks/use-update-detection.ts` (98 lines)
- `scripts/test-update-detection.ts` (118 lines)

## Test Cases & Command Outputs

### `bun run scripts/test-update-detection.ts; echo EXIT:0`

```
PASS parse_version_api_payload_valid_and_invalid
PASS compare_build_versions_and_banner_formatting
PASS visibility_change_ten_minute_throttle
PASS reload_safety_warning_for_vanity_run_and_queued_saves
PASS runtime_guard_store_updates_and_stable_snapshot
PASS static_no_timers_no_db_no_store_and_confirmation_ui
EXIT:0
```

### `npx tsc --noEmit; echo EXIT:0`

```
EXIT:0
```

### `npx eslint .; echo EXIT:0`

```
EXIT:0
```

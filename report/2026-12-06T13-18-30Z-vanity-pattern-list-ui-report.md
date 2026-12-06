# Vanity 500-Row Pattern List UI Report

Timestamp (UTC): `2026-12-06T13-18-30Z`
Baseline commit: `8a678e2`

## Summary of Changes

- Added `lib/vanity-pattern-row-validate.ts` (78 lines) and `lib/vanity-pattern-list-helpers.ts` (162 lines) for pure full-list search, mode/group/invalid/empty filtering, Address-plan-style `25/page` pagination preserving original indices, and `isSameCompiledPatternRow`.
- Added `components/vault/vanity-pattern-toolbar.tsx` (87 lines) with full-list search box, mode filter, group filter, `Invalid` & `Empty` toggles, and `Compact` row mode toggle.
- Added `components/vault/vanity-pattern-pagination.tsx` (37 lines) matching Address plan `25/page` pagination controls.
- Updated `components/vault/vanity-pattern-row.tsx` (151 lines) with `compact` single-line density mode, `#N` original row index, and custom `areRowPropsEqual` `React.memo` comparator so typing in one row never re-renders siblings.
- Updated `components/vault/vanity-pattern-list.tsx` (156 lines) to render only the 25 visible rows per page with constant-identity callbacks, full-list search/filtering, and preserved Target Groups.
- Updated `components/vault/vanity-panel.tsx` with debounced working-pattern persistence (`WORKING_PATTERNS_PERSIST_DEBOUNCE_MS = 350`), `useCallback` stable row/group/start handlers, and `key={`patterns-${resetNonce}`}` so `New` reset clears filters and pagination cleanly.

## git diff --stat

```text
 components/vault/vanity-panel.tsx        |  30 +++++-
 components/vault/vanity-pattern-list.tsx | 162 ++++++++++++++++---------------
 components/vault/vanity-pattern-row.tsx  |  53 ++++++----
 3 files changed, 143 insertions(+), 102 deletions(-)
```

New files created:
- `lib/vanity-pattern-row-validate.ts`
- `lib/vanity-pattern-list-helpers.ts`
- `components/vault/vanity-pattern-toolbar.tsx`
- `components/vault/vanity-pattern-pagination.tsx`
- `scripts/test-vanity-pattern-list-ui.ts`
- `scripts/test-vanity-pattern-row-renders.tsx`

## sha256sum of Changed and New Files

```text
8911c8e87b9d09ceca2a69d5e9aff30149da34dcc34543f24deb6264c7300583  lib/vanity-pattern-row-validate.ts
a20a1139c52d130993fd5249999d2844165f0cbfd4cbc17b85d00d3733601d01  lib/vanity-pattern-list-helpers.ts
ddd7abad937194c442e2729da09bc736d5d2a6466122aaaadc5e132a5dc9ae65  components/vault/vanity-pattern-toolbar.tsx
b7abd6e1ef53143cabe716b8a0346516419b78cdac8aaca4f4be1cb9dfb0b37e  components/vault/vanity-pattern-pagination.tsx
47e44e2c47464ebb448953ff1ba1d4c2f85bb2e04950803a3f16f393c8a06a29  components/vault/vanity-pattern-row.tsx
0f431b957c7c0841d2b1a46bf4114a012925f11a33246b9517f1295049d82236  components/vault/vanity-pattern-list.tsx
e01cb2676dec5e9bee52ad514df4a445e67b71d0dec80c45b35d92282670739c  components/vault/vanity-panel.tsx
2856009eb250f6c55977c3faa73f766dd3be89d72f36a40c27a4e33b38bab980  scripts/test-vanity-pattern-list-ui.ts
ec03ae22d430435b59dc9ffd043af72298a4b825d936a83ace1d79125406f03d  scripts/test-vanity-pattern-row-renders.tsx
```

## Helper Test Output

Command: `bun run scripts/test-vanity-pattern-list-ui.ts; echo EXIT:$?`

```text
PASS case 1: full-list scan at 500 rows computes total=500, invalid=1 (#121), empty=1 (#241)
PASS case 2: 25/page pagination spans 20 pages for 500 rows and preserves originalIndex
PASS case 3: full-list search locates #vip-490 beyond page 1 while keeping originalIndex=490
PASS case 4: mode and group/ungrouped filters partition all 500 rows accurately
PASS case 5: invalid and empty filters isolate rows #121 and #241 from full 500-row list
PASS case 6: isSameCompiledPatternRow detects edited row #0 change while matching all unedited sibling compiled records
EXIT:0
```

## Render-Count Measurement (Editing 1 Row Among 500)

Command: `bun run scripts/test-vanity-pattern-row-renders.tsx; echo EXIT:$?`

```text
PASS case 1: initial 500-row mount rendered 25/500 rows (25 DOM nodes)
MEASURE total_patterns=500 visible_dom_rows=25 initial_row_renders=25 edit_row_0_renders=1 sibling_rerenders=0
PASS case 2: typing in row #0 triggered 1 row render for #0 and 0 re-renders across all 499 sibling rows
EXIT:0
```

## TypeScript & ESLint Outputs

Command: `npx tsc --noEmit; echo EXIT:$?`

```text
EXIT:0
```

Command: `npx eslint .; echo EXIT:$?`

```text
EXIT:0
```

## Full Diff

```diff
diff --git a/components/vault/vanity-panel.tsx b/components/vault/vanity-panel.tsx
index 8e527a5..210770f 100644
--- a/components/vault/vanity-panel.tsx
+++ b/components/vault/vanity-panel.tsx
@@ -38,7 +38,7 @@ import { clearWorkingVanityState, createDefaultVanityPatterns, VANITY_DEFAULT_CH
 import { hydrateAndSyncVanityPersistence, writeThroughClearRuns, writeThroughClearVanityMatches, writeThroughCreatePresetResult, writeThroughDeletePreset, writeThroughDeleteRun, writeThroughRecordRun, writeThroughRenamePreset } from '@/lib/vanity-sync'
 type GeneratorStatus = 'idle' | 'running' | 'stopped' | 'error'
 export type { VanitySectionTab }
-const DEFAULT_BASELINE_SPEED = 45000, DEFAULT_SEED_BASELINE_MAIN = 400, UI_NUMBER_INTERVAL_MS = 250
+const DEFAULT_BASELINE_SPEED = 45000, DEFAULT_SEED_BASELINE_MAIN = 400, UI_NUMBER_INTERVAL_MS = 250, WORKING_PATTERNS_PERSIST_DEBOUNCE_MS = 350
 
 export const VanityPanel = (): React.ReactElement => {
   const [activeTab, setActiveTab] = useState<VanitySectionTab>('search'), [chainMode, setChainMode] = useState<'evm' | 'base58'>(VANITY_DEFAULT_CHAIN_MODE), [funnelNotice, setFunnelNotice] = useState<string | null>(null)
@@ -94,7 +94,7 @@ export const VanityPanel = (): React.ReactElement => {
     latestPatternsRef.current = patterns; latestTargetGroupsRef.current = targetGroups; if (!patternsHydratedRef.current) return
     if (suppressPersistRef.current) { suppressPersistRef.current = false; patternsDirtyRef.current = false; return }
     patternsDirtyRef.current = true
-    const t = window.setTimeout(() => { patternsDirtyRef.current = false; persistTimerRef.current = null; saveWorkingVanityPatterns(patterns, targetGroups) }, 250)
+    const t = window.setTimeout(() => { patternsDirtyRef.current = false; persistTimerRef.current = null; saveWorkingVanityPatterns(patterns, targetGroups) }, WORKING_PATTERNS_PERSIST_DEBOUNCE_MS)
     persistTimerRef.current = t; return () => { window.clearTimeout(t); if (persistTimerRef.current === t) persistTimerRef.current = null }
   }, [patterns, targetGroups])
   const autoSave = useVanityAutoSave({ autoSaveMatchesRef, autoSaveQueueRef, bufferCapRef, lowSpecCountRef, lowSpecConfirmedRef, setResults, setHistory, setBulkProgress, setConfirmedSavesCount, setLowSpecialnessCount, setLowSpecialnessModalOpen, setAutoSaveCapped })
@@ -225,6 +225,30 @@ export const VanityPanel = (): React.ReactElement => {
     setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setWorkerSpeed(0); setSeedsPerSec(0); setPerWorkerSpeeds([]); setBestMatch(null); setNearMissCount(0); setPatternStats({}); setLogLines([]); setBulkProgress(null); setStatus('idle'); setResetNonce((n) => n + 1); showFunnelToSearch('New run ready — cleared patterns, Address plan, counters, logs & on-screen results (saved Vault wallets & presets kept)')
   }
   const handleResetCounters = (): void => { handleStopAll(); seenMatchesRef.current.clear(); setStopReason(null); setAttempts(0); setElapsedMs(0); setBulkProgress(null); setStatus('idle') }
+  const handleStartRef = useRef(handleStart)
+  handleStartRef.current = handleStart
+  const confirmedOver24hRef = useRef<boolean>(confirmedOver24h)
+  confirmedOver24hRef.current = confirmedOver24h
+  const handleChangePatternRow = useCallback((idx: number, next: VanityPatternInput): void => {
+    applyPatternsChange((prev) => prev.map((item, i) => (i === idx ? next : item)))
+  }, [applyPatternsChange])
+  const handleAddPatternRow = useCallback((): void => {
+    applyPatternsChange((prev) => (prev.length < MAX_VANITY_PATTERNS
+      ? [...prev, { id: `pat-${Date.now()}-${prev.length}`, mode: 'prefix', prefix: '', suffix: '' }]
+      : prev))
+  }, [applyPatternsChange])
+  const handleRemovePatternRow = useCallback((idx: number): void => {
+    applyPatternsChange((prev) => prev.filter((_, i) => i !== idx))
+  }, [applyPatternsChange])
+  const handleUpdateTargetGroupsList = useCallback((nextPats: VanityPatternInput[], nextGroups: VanityTargetGroup[]): void => {
+    applyPatternsChange(nextPats, nextGroups)
+  }, [applyPatternsChange])
+  const handleStartSingleList = useCallback((nextPats: VanityPatternInput[]): void => {
+    handleStartRef.current(confirmedOver24hRef.current, nextPats, undefined, undefined, [])
+  }, [])
+  const handleStartCurrentList = useCallback((): void => {
+    handleStartRef.current(false)
+  }, [])
   return (
     <div className="space-y-4">
       <StorageLimitBanner />
@@ -244,7 +268,7 @@ export const VanityPanel = (): React.ReactElement => {
             <VanityAddressPlanPanel key={`plan-${resetNonce}`} effectiveSpeed={effectiveSpeed} attemptsCap={maxAttemptsCap} planRunMode={planRunMode} onChangePlanRunMode={(m) => { markEditedDuringRun(); setPlanRunMode(m) }} dropFulfilledPatterns={dropFulfilledPatterns} onChangeDropFulfilledPatterns={(d) => { markEditedDuringRun(); setDropFulfilledPatterns(d) }} onApplyPatterns={(nextPats, nextGroups) => applyPatternsChange(nextPats, nextGroups ?? [])} onAppendPatterns={(nextPats, nextGroups) => { const res = mergePlanPatternsIntoRows({ existingPatterns: latestPatternsRef.current, existingGroups: latestTargetGroupsRef.current, incomingPatterns: nextPats, incomingGroups: nextGroups }); applyPatternsChange(res.patterns, res.targetGroups); return { addedCount: res.addedCount, totalCount: res.patterns.length, capped: res.capped } }} onStartPlanRun={(nextPats, mode, drop, nextGroups) => { setPlanRunMode(mode); setDropFulfilledPatterns(drop); handleStart(confirmedOver24h, nextPats, mode, drop, nextGroups ?? []) }} disabled={false} />
           </div>
           <div ref={patternsSectionRef} className="scroll-mt-4">
-            <VanityPatternList patterns={patterns} targetGroups={targetGroups} onChangePattern={(idx, next) => applyPatternsChange((p) => p.map((item, i) => i === idx ? next : item))} onAddPattern={() => { if (patterns.length < MAX_VANITY_PATTERNS) applyPatternsChange((p) => [...p, { id: `pat-${Date.now()}-${p.length}`, mode: 'prefix', prefix: '', suffix: '' }]) }} onRemovePattern={(idx) => applyPatternsChange((p) => p.filter((_, i) => i !== idx))} onUpdateTargetGroups={(nextPats, nextGroups) => applyPatternsChange(nextPats, nextGroups)} onStartWithPatterns={(nextPats) => handleStart(confirmedOver24h, nextPats, undefined, undefined, [])} onStartCurrent={() => handleStart(false)} validation={validation} effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver24h} onChangeConfirmedOver9={setConfirmedOver24h} patternStats={patternStats} disabled={false} />
+            <VanityPatternList key={`patterns-${resetNonce}`} patterns={patterns} targetGroups={targetGroups} onChangePattern={handleChangePatternRow} onAddPattern={handleAddPatternRow} onRemovePattern={handleRemovePatternRow} onUpdateTargetGroups={handleUpdateTargetGroupsList} onStartWithPatterns={handleStartSingleList} onStartCurrent={handleStartCurrentList} validation={validation} effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver24h} onChangeConfirmedOver9={setConfirmedOver24h} patternStats={patternStats} disabled={false} />
           </div>
           {(errorMessage || !validation.valid) && <div className="flex items-center gap-2 p-2.5 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md"><AlertCircle className="w-4 h-4 shrink-0" /><span>{errorMessage ?? validation.error}</span></div>}
           <div ref={statsSectionRef} className="scroll-mt-4">
diff --git a/components/vault/vanity-pattern-list.tsx b/components/vault/vanity-pattern-list.tsx
index 1bb99fc..b9bbf72 100644
--- a/components/vault/vanity-pattern-list.tsx
+++ b/components/vault/vanity-pattern-list.tsx
@@ -1,92 +1,117 @@
-// components/vault/vanity-pattern-list.tsx — Pattern cards list header, per-pattern goal progress summary, and 10-row paginated pattern cards
+// components/vault/vanity-pattern-list.tsx — Searchable, filterable, compactable, 25/page paginated, and strictly memoized pattern rows list
 'use client'
 
-import React, { useMemo, useState } from 'react'
-import { AlertTriangle, ChevronLeft, ChevronRight, Layers, Plus } from 'lucide-react'
+import React, { useCallback, useMemo, useRef, useState } from 'react'
+import { AlertTriangle, Layers, Plus } from 'lucide-react'
+import { VanityPatternPagination } from '@/components/vault/vanity-pattern-pagination'
 import { VanityPatternRow } from '@/components/vault/vanity-pattern-row'
+import { VanityPatternToolbar } from '@/components/vault/vanity-pattern-toolbar'
 import { VanityTargetGroupsBar } from '@/components/vault/vanity-target-groups-bar'
-import { formatDurationEta, MAX_VANITY_PATTERNS, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH, type CompiledVanityPattern, type VanityPatternInput, type VanityPerPatternCounters, type VanitySearchConfigValidation, type VanityTargetGroup } from '@/lib/vanity'
+import {
+  formatDurationEta, MAX_VANITY_PATTERNS, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
+  type CompiledVanityPattern, type VanityPatternInput, type VanityPerPatternCounters,
+  type VanitySearchConfigValidation, type VanityTargetGroup,
+} from '@/lib/vanity'
+import {
+  DEFAULT_PATTERN_FILTER_STATE, EMPTY_PATTERN_STAT, filterPatternRows,
+  paginatePatternRows, PATTERNS_PER_PAGE, type VanityPatternFilterState,
+} from '@/lib/vanity-pattern-list-helpers'
 import { findGroupableLabelPrefixes, groupPatternsByLabelPrefix, MAX_TARGET_GROUPS } from '@/lib/vanity-target-groups'
 import { assignRowTargetGroup, createNewTargetGroup, ungroupTargetGroup, updateTargetGroupConfig } from '@/lib/vanity-target-ui-actions'
 
-const PATTERNS_PER_PAGE = 10
+const EMPTY_TARGET_GROUPS: readonly VanityTargetGroup[] = []
+const EMPTY_STATS: VanityPerPatternCounters = {}
 
-interface VanityPatternListProps {
+export interface VanityPatternListProps {
   patterns: VanityPatternInput[]; targetGroups?: VanityTargetGroup[]
   onChangePattern: (index: number, next: VanityPatternInput) => void; onAddPattern: () => void; onRemovePattern: (index: number) => void
   onUpdateTargetGroups?: (nextPatterns: VanityPatternInput[], nextGroups: VanityTargetGroup[]) => void
   onStartWithPatterns: (nextPatterns: VanityPatternInput[]) => void; onStartCurrent: () => void
   validation: VanitySearchConfigValidation; effectiveSpeed: number; confirmedOver9?: boolean
   onChangeConfirmedOver9?: (confirmed: boolean) => void; patternStats?: VanityPerPatternCounters; disabled: boolean
+  onRowRender?: (index: number) => void
 }
 
 const VanityPatternListInner = ({
-  patterns, targetGroups = [], onChangePattern, onAddPattern, onRemovePattern, onUpdateTargetGroups,
+  patterns, targetGroups, onChangePattern, onAddPattern, onRemovePattern, onUpdateTargetGroups,
   onStartWithPatterns, onStartCurrent, validation, effectiveSpeed, confirmedOver9 = false,
-  onChangeConfirmedOver9, patternStats = {}, disabled,
+  onChangeConfirmedOver9, patternStats = EMPTY_STATS, disabled, onRowRender,
 }: VanityPatternListProps): React.ReactElement => {
+  const safeGroups = targetGroups ?? EMPTY_TARGET_GROUPS
   const [page, setPage] = useState<number>(1)
+  const [filter, setFilter] = useState<VanityPatternFilterState>(DEFAULT_PATTERN_FILTER_STATE)
+  const [compactRows, setCompactRows] = useState<boolean>(false)
+
+  const patternsRef = useRef<readonly VanityPatternInput[]>(patterns), groupsRef = useRef<readonly VanityTargetGroup[]>(safeGroups)
+  const updateGroupsRef = useRef(onUpdateTargetGroups), startWithPatternsRef = useRef(onStartWithPatterns)
+  patternsRef.current = patterns; groupsRef.current = safeGroups
+  updateGroupsRef.current = onUpdateTargetGroups; startWithPatternsRef.current = onStartWithPatterns
+
+  const handleAssignRowTarget = useCallback((rowIndex: number, selectionValue: string): void => {
+    const updater = updateGroupsRef.current
+    if (!updater) return
+    const res = assignRowTargetGroup(patternsRef.current, groupsRef.current, rowIndex, selectionValue)
+    updater(res.patterns, res.targetGroups)
+  }, [])
+  const handleStartSinglePattern = useCallback((pat: VanityPatternInput): void => startWithPatternsRef.current([pat]), [])
+  const handleChangeFilter = useCallback((next: VanityPatternFilterState): void => { setFilter(next); setPage(1) }, [])
+  const handleToggleCompact = useCallback((): void => setCompactRows((c) => !c), [])
+
   const meanSeconds = validation.valid ? validation.combinedExpectedAttempts / Math.max(1, effectiveSpeed) : 0
   const showRedWarning = validation.valid && (validation.exceedsWarningThreshold || meanSeconds > WARN_EXPECTED_SECONDS)
-  const totalPages = Math.max(1, Math.ceil(patterns.length / PATTERNS_PER_PAGE))
-  const currentPage = Math.min(page, totalPages)
-  const pageStart = (currentPage - 1) * PATTERNS_PER_PAGE
-  const visiblePatterns = patterns.slice(pageStart, pageStart + PATTERNS_PER_PAGE)
-  const showPagination = patterns.length > PATTERNS_PER_PAGE
+  const filtered = useMemo(() => filterPatternRows(patterns, safeGroups, filter), [patterns, safeGroups, filter])
+  const pageData = useMemo(() => paginatePatternRows(filtered.items, page, PATTERNS_PER_PAGE), [filtered.items, page])
+  const showPagination = filtered.items.length > PATTERNS_PER_PAGE || pageData.totalPages > 1
   const groupablePrefixes = useMemo(() => findGroupableLabelPrefixes(patterns), [patterns])
-
-  const compiledById = useMemo(() => new Map<string, CompiledVanityPattern>(validation.compiledPatterns.map((c) => [c.id, c])), [validation.compiledPatterns])
+  const compiledById = useMemo(
+    () => new Map<string, CompiledVanityPattern>(validation.compiledPatterns.map((c) => [c.id, c])),
+    [validation.compiledPatterns]
+  )
   const perPatternProgressSummary = useMemo(() => {
-    const items = patterns
-      .filter((p) => typeof p.targetMatches === 'number' && p.targetMatches > 0)
-      .map((p, idx) => {
-        const id = p.id || `pat-${idx}`, hits = patternStats[id]?.hits ?? 0, target = p.targetMatches ?? 0
-        return `${p.prefix || p.label || `Pat #${idx + 1}`}: ${hits}/${target}${hits >= target ? ' ✓' : ''}`
-      })
+    const items = patterns.filter((p) => typeof p.targetMatches === 'number' && p.targetMatches > 0).map((p, idx) => {
+      const id = p.id || `pat-${idx}`, hits = patternStats[id]?.hits ?? 0, target = p.targetMatches ?? 0
+      return `${p.prefix || p.label || `Pat #${idx + 1}`}: ${hits}/${target}${hits >= target ? ' ✓' : ''}`
+    })
     return items.length > 0 ? items.join(' · ') : null
   }, [patterns, patternStats])
 
-  const handleAssignRowTarget = (rowIndex: number, selectionValue: string): void => {
-    if (!onUpdateTargetGroups) return
-    const res = assignRowTargetGroup(patterns, targetGroups, rowIndex, selectionValue)
-    onUpdateTargetGroups(res.patterns, res.targetGroups)
+  const handleAddPatternAndReveal = (): void => {
+    setFilter(DEFAULT_PATTERN_FILTER_STATE); setPage(Math.max(1, Math.ceil((patterns.length + 1) / PATTERNS_PER_PAGE))); onAddPattern()
   }
 
   return (
     <div className="space-y-3">
       <div className="flex flex-wrap items-center justify-between gap-2">
         <div>
-          <span className="text-xs font-medium text-slate-200">Patterns ({patterns.length}/{MAX_VANITY_PATTERNS}) — {targetGroups.length > 0 ? 'Target Groups + OR' : 'OR logic'}</span>
+          <span className="text-xs font-medium text-slate-200">Patterns ({patterns.length}/{MAX_VANITY_PATTERNS}) — {safeGroups.length > 0 ? 'Target Groups + OR' : 'OR logic'}</span>
           <span className="text-[11px] text-slate-400 ml-2 hidden sm:inline">Assign rows to a Target Group to require ALL / Min-K rules together.</span>
         </div>
         <div className="flex flex-wrap items-center gap-2">
-          {onUpdateTargetGroups && targetGroups.length === 0 && targetGroups.length < MAX_TARGET_GROUPS && (
-            <button type="button" disabled={disabled} onClick={() => onUpdateTargetGroups(patterns, createNewTargetGroup(targetGroups).targetGroups)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
-              <Layers className="w-3.5 h-3.5 text-sky-400" /><span>New Target</span>
-            </button>
+          {onUpdateTargetGroups && safeGroups.length === 0 && safeGroups.length < MAX_TARGET_GROUPS && (
+            <button type="button" disabled={disabled} onClick={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Layers className="w-3.5 h-3.5 text-sky-400" /><span>New Target</span></button>
           )}
           {showPagination && (
-            <span className="font-mono text-[11px] text-slate-400 px-2 py-1 rounded bg-slate-900 border border-slate-800 tabular-nums">
-              Page {currentPage}/{totalPages} ({pageStart + 1}–{pageStart + visiblePatterns.length} of {patterns.length})
-            </span>
+            <span className="font-mono text-[11px] text-slate-400 px-2 py-1 rounded bg-slate-900 border border-slate-800 tabular-nums">Page {pageData.currentPage}/{pageData.totalPages} ({pageData.startIndex + 1}–{pageData.startIndex + pageData.items.length} of {filtered.items.length})</span>
           )}
-          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={() => { setPage(Math.ceil((patterns.length + 1) / PATTERNS_PER_PAGE)); onAddPattern() }} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
-            <Plus className="w-3.5 h-3.5" /><span>Add Pattern</span>
-          </button>
+          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={handleAddPatternAndReveal} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
         </div>
       </div>
 
       {onUpdateTargetGroups && (
         <VanityTargetGroupsBar
-          patterns={patterns} targetGroups={targetGroups} summaries={validation.targetGroupSummaries ?? []}
+          patterns={patterns} targetGroups={safeGroups} summaries={validation.targetGroupSummaries ?? []}
           groupablePrefixCount={groupablePrefixes.length} effectiveSpeed={effectiveSpeed} disabled={disabled}
-          onGroupByLabel={() => { const res = groupPatternsByLabelPrefix(patterns, targetGroups); onUpdateTargetGroups(res.patterns, res.targetGroups) }}
-          onCreateGroup={() => onUpdateTargetGroups(patterns, createNewTargetGroup(targetGroups).targetGroups)}
-          onUpdateGroup={(gid, patch) => { const res = updateTargetGroupConfig(patterns, targetGroups, gid, patch); onUpdateTargetGroups(res.patterns, res.targetGroups) }}
-          onUngroup={(gid) => { const res = ungroupTargetGroup(patterns, targetGroups, gid); onUpdateTargetGroups(res.patterns, res.targetGroups) }}
+          onGroupByLabel={() => { const res = groupPatternsByLabelPrefix(patterns, safeGroups); onUpdateTargetGroups(res.patterns, res.targetGroups) }}
+          onCreateGroup={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)}
+          onUpdateGroup={(gid, patch) => { const res = updateTargetGroupConfig(patterns, safeGroups, gid, patch); onUpdateTargetGroups(res.patterns, res.targetGroups) }}
+          onUngroup={(gid) => { const res = ungroupTargetGroup(patterns, safeGroups, gid); onUpdateTargetGroups(res.patterns, res.targetGroups) }}
         />
       )}
 
+      {patterns.length > 0 && (
+        <VanityPatternToolbar filter={filter} counts={filtered.counts} targetGroups={safeGroups} compactRows={compactRows} disabled={disabled} onChangeFilter={handleChangeFilter} onToggleCompactRows={handleToggleCompact} />
+      )}
+
       {perPatternProgressSummary && (
         <div className="py-1.5 px-3 rounded bg-slate-950/80 border border-sky-600/40 flex items-center justify-between text-xs font-mono">
           <span className="text-slate-400">Goal Progress:</span>
@@ -95,52 +120,33 @@ const VanityPatternListInner = ({
       )}
 
       <div className="space-y-2">
-        {patterns.length === 0 && (
+        {patterns.length === 0 ? (
           <div className="p-3 rounded-lg border border-dashed border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
             <span>No pattern rows configured. Add a pattern row or apply patterns from Address plan above.</span>
-            <button type="button" disabled={disabled} onClick={onAddPattern} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 cursor-pointer">
-              <Plus className="w-3.5 h-3.5" /><span>Add Pattern</span>
-            </button>
+            <button type="button" disabled={disabled} onClick={handleAddPatternAndReveal} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
           </div>
-        )}
-        {visiblePatterns.map((pat, localIdx) => {
-          const absIdx = pageStart + localIdx
-          const patId = pat.id || `pat-${absIdx}`
-          return (
-            <VanityPatternRow
-              key={patId} index={absIdx} pattern={pat} compiled={compiledById.get(patId)}
-              pStat={patternStats[patId] ?? { tested: 0, hits: 0 }} canRemove={true} disabled={disabled} effectiveSpeed={effectiveSpeed}
-              confirmedOver9={confirmedOver9} targetGroups={targetGroups} onAssignTargetGroup={onUpdateTargetGroups ? handleAssignRowTarget : undefined}
-              onChangeConfirmedOver9={onChangeConfirmedOver9} onChangePattern={onChangePattern} onRemovePattern={onRemovePattern}
-              onStartWithPattern={(p) => onStartWithPatterns([p])} onStartCurrent={onStartCurrent}
-            />
-          )
-        })}
-        {showPagination && (
-          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 px-3 py-2 rounded-md border border-slate-800 bg-slate-950/80 text-xs">
-            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
-              Showing {pageStart + 1}–{pageStart + visiblePatterns.length} of {patterns.length} patterns ({PATTERNS_PER_PAGE}/page)
-            </span>
-            <div className="flex items-center gap-1.5">
-              <button type="button" disabled={currentPage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer">
-                <ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span>
-              </button>
-              <span className="font-mono text-[11px] text-sky-300 px-2 tabular-nums">Page {currentPage} / {totalPages}</span>
-              <button type="button" disabled={currentPage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer">
-                <span>Next</span><ChevronRight className="w-3.5 h-3.5" />
-              </button>
-            </div>
+        ) : filtered.items.length === 0 ? (
+          <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
+            <span>No patterns match your current search or filter ({patterns.length} total).</span>
+            <button type="button" onClick={() => handleChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Reset filters</button>
           </div>
-        )}
+        ) : pageData.items.map((item) => (
+          <VanityPatternRow
+            key={item.rowId} index={item.originalIndex} pattern={item.pattern} compiled={compiledById.get(item.rowId)}
+            pStat={patternStats[item.rowId] ?? EMPTY_PATTERN_STAT} canRemove={true} disabled={disabled}
+            effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver9} compact={compactRows} targetGroups={safeGroups}
+            onAssignTargetGroup={onUpdateTargetGroups ? handleAssignRowTarget : undefined}
+            onChangeConfirmedOver9={onChangeConfirmedOver9} onChangePattern={onChangePattern} onRemovePattern={onRemovePattern}
+            onStartWithPattern={handleStartSinglePattern} onStartCurrent={onStartCurrent} onRowRender={onRowRender}
+          />
+        ))}
+        <VanityPatternPagination currentPage={pageData.currentPage} totalPages={pageData.totalPages} startIndex={pageData.startIndex} visibleCount={pageData.items.length} filteredCount={filtered.items.length} onPageChange={setPage} />
       </div>
 
       {showRedWarning && (
         <div className="flex items-start gap-2.5 p-2.5 text-xs text-rose-200 bg-rose-950/40 border border-rose-500/50 rounded-md">
           <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
-          <div>
-            <strong className="font-semibold text-rose-300">High Difficulty Warning:</strong> Pattern exceeds {WARN_VANITY_HEX_LENGTH} effective hex characters ({validation.maxHexChars.toFixed(2)}) or 10 hours expected time ({formatDurationEta(meanSeconds)} mean).
-            {validation.nearImpossibleWarnings && validation.nearImpossibleWarnings.length > 0 && <div className="mt-1 text-amber-200">{validation.nearImpossibleWarnings.join(' · ')}</div>}
-          </div>
+          <div><strong className="font-semibold text-rose-300">High Difficulty Warning:</strong> Pattern exceeds {WARN_VANITY_HEX_LENGTH} effective hex characters ({validation.maxHexChars.toFixed(2)}) or 10 hours expected time ({formatDurationEta(meanSeconds)} mean).{validation.nearImpossibleWarnings && validation.nearImpossibleWarnings.length > 0 && <div className="mt-1 text-amber-200">{validation.nearImpossibleWarnings.join(' · ')}</div>}</div>
         </div>
       )}
     </div>
diff --git a/components/vault/vanity-pattern-row.tsx b/components/vault/vanity-pattern-row.tsx
index 8abf3a0..2f6f4d5 100644
--- a/components/vault/vanity-pattern-row.tsx
+++ b/components/vault/vanity-pattern-row.tsx
@@ -12,6 +12,7 @@ import { VanityPatternMenu } from '@/components/vault/vanity-pattern-menu'
 import { parseFixedPositionsSpec, serializeFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
 import { validateStrictHexInput } from '@/lib/vanity-hex-words'
 import { computePatternPositionCount, feasibilityForPattern } from '@/lib/vanity-positions'
+import { isSameCompiledPatternRow } from '@/lib/vanity-pattern-list-helpers'
 import {
   formatDurationEta, MAX_VANITY_HEX_LENGTH, type CompiledVanityPattern,
   type VanityPatternCounter, type VanityPatternInput, type VanityPatternMode, type VanityTargetGroup,
@@ -34,18 +35,19 @@ export const MODE_OPTIONS: ReadonlyArray<{ value: VanityPatternMode; label: stri
 
 const isVanityPatternMode = (v: string): v is VanityPatternMode => MODE_OPTIONS.some((m) => m.value === v)
 
-interface VanityPatternRowProps {
+export interface VanityPatternRowProps {
   index: number; pattern: VanityPatternInput; compiled?: CompiledVanityPattern; pStat: VanityPatternCounter
-  canRemove?: boolean; disabled: boolean; effectiveSpeed: number; confirmedOver9?: boolean
+  canRemove?: boolean; disabled: boolean; effectiveSpeed: number; confirmedOver9?: boolean; compact?: boolean
   targetGroups?: readonly VanityTargetGroup[]; onAssignTargetGroup?: (index: number, selectionValue: string) => void
   onChangeConfirmedOver9?: (confirmed: boolean) => void; onChangePattern: (index: number, next: VanityPatternInput) => void
   onRemovePattern: (index: number) => void; onStartWithPattern: (pat: VanityPatternInput) => void; onStartCurrent: () => void
+  onRowRender?: (index: number) => void
 }
-
 const VanityPatternRowInner = ({
-  index, pattern, compiled, pStat, canRemove = true, disabled, effectiveSpeed, confirmedOver9 = false,
-  targetGroups = [], onAssignTargetGroup, onChangeConfirmedOver9, onChangePattern, onRemovePattern, onStartWithPattern, onStartCurrent,
+  index, pattern, compiled, pStat, canRemove = true, disabled, effectiveSpeed, confirmedOver9 = false, compact = false,
+  targetGroups = [], onAssignTargetGroup, onChangeConfirmedOver9, onChangePattern, onRemovePattern, onStartWithPattern, onStartCurrent, onRowRender,
 }: VanityPatternRowProps): React.ReactElement => {
+  onRowRender?.(index)
   const mode: VanityPatternMode = pattern.mode ?? 'prefix'
   const isRepeat = mode === 'repeat-start' || mode === 'repeat-anywhere'
   const isMirrorOrSame = mode === 'mirror' || mode === 'same-ends'
@@ -54,7 +56,6 @@ const VanityPatternRowInner = ({
 
   const prevHitsRef = useRef<number>(pStat.hits)
   const [hitsFlashing, setHitsFlashing] = useState<boolean>(false)
-
   useEffect(() => {
     const prev = prevHitsRef.current; prevHitsRef.current = pStat.hits
     if (pStat.hits <= prev) return undefined
@@ -78,7 +79,6 @@ const VanityPatternRowInner = ({
     if (rawVal === 'repeat-start' || rawVal === 'repeat-anywhere') { const ch = (pattern.prefix || '0').replace(/^0x/i, '').slice(0, 1) || '0'; onChangePattern(index, clearAuto({ ...pattern, mode: rawVal, prefix: pattern.freeChars ? '' : ch, length: pattern.length ?? 4 })); return }
     onChangePattern(index, clearAuto({ ...pattern, mode: rawVal, prefix: isSpecialMode ? 'dead' : pattern.prefix }))
   }
-
   const targetCount = pattern.targetMatches ?? 0, isTargetMet = targetCount > 0 && pStat.hits >= targetCount
   const parsedFixedPos = pattern.fixedPositions ?? parseFixedPositionsSpec(pattern.prefix)
   const positionCount = useMemo(() => computePatternPositionCount(pattern, compiled), [pattern, compiled])
@@ -86,23 +86,25 @@ const VanityPatternRowInner = ({
   const liveEtaSec = compiled ? compiled.oddsOneIn / Math.max(1, effectiveSpeed) : 0
   const chipColor = rowFeasibility?.band === 'green' ? 'border-emerald-600/50 bg-emerald-950/40 text-emerald-300' : rowFeasibility?.band === 'yellow' ? 'border-amber-600/50 bg-amber-950/40 text-amber-300' : 'border-rose-600/50 bg-rose-950/40 text-rose-300'
   const dotColor = rowFeasibility?.band === 'green' ? 'bg-emerald-400' : rowFeasibility?.band === 'yellow' ? 'bg-amber-400' : 'bg-rose-400'
+  const padY = compact ? 'py-1' : 'py-1.5'
 
   return (
-    <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-950/80 space-y-2">
-      <div className="flex flex-wrap items-center justify-between gap-2">
-        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
-          <select disabled={disabled} value={mode} onChange={(e) => handleModeChange(e.target.value)} className="px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
+    <div id={`vanity-pattern-row-${index}`} data-pattern-index={index} className={`${compact ? 'px-2.5 py-1.5 space-y-1' : 'p-2.5 space-y-2'} rounded-lg border border-slate-800 bg-slate-950/80`}>
+      <div className={`flex flex-wrap items-center justify-between ${compact ? 'gap-1.5' : 'gap-2'}`}>
+        <div className={`flex flex-wrap items-center ${compact ? 'gap-1.5' : 'gap-2'} flex-1 min-w-[240px]`}>
+          <span className="text-[11px] font-mono text-slate-500 tabular-nums w-8 shrink-0">#{index + 1}</span>
+          <select disabled={disabled} value={mode} onChange={(e) => handleModeChange(e.target.value)} className={`px-2 ${padY} text-xs bg-slate-900 border border-slate-800 rounded text-slate-100`}>
             {MODE_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
           </select>
-          {(mode === 'prefix' || mode === 'both' || mode === 'contains') && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!pCheck.valid} placeholder={mode === 'contains' ? 'Substring (0-9, a-f)' : 'Prefix (0-9, a-f)'} className={`w-36 sm:w-44 px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
-          {(mode === 'suffix' || mode === 'both') && <input type="text" disabled={disabled} value={pattern.suffix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, suffix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!sCheck.valid} placeholder="Suffix (0-9, a-f)" className={`w-36 sm:w-44 px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!sCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
-          {isRepeat && <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300"><NumberStepperInput ariaLabel="Repeat run length" min={3} max={8} step={1} disabled={disabled} value={pattern.length ?? 4} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val }))} compact className="w-20" /><input type="text" maxLength={1} disabled={disabled} aria-label="Repeated hex character" value={pattern.freeChars ? '' : pattern.prefix.slice(0, 1)} onChange={(e) => { const nextCh = normalizeHex(e.target.value).slice(0, 1); onChangePattern(index, clearAuto({ ...pattern, prefix: nextCh, freeChars: nextCh.length === 0 })) }} placeholder="Any" className="w-12 px-2 py-1 text-xs font-mono text-center bg-slate-900 border border-slate-800 rounded text-slate-100" /></div>}
-          {isMirrorOrSame && !pattern.freeChars && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value).slice(0, 8) }))} placeholder="Fixed prefix" className="w-32 px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100" />}
-          {mode === 'palindrome-anywhere' && <div className="flex items-center gap-2 text-xs text-slate-300"><NumberStepperInput ariaLabel="Palindrome odd length" min={3} max={39} step={2} disabled={disabled} value={pattern.length ?? 7} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val, prefix: String(val) }))} compact className="w-20" /><select disabled={disabled} value={pattern.palindromeLengthMode ?? 'min'} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, palindromeLengthMode: e.target.value === 'exact' ? 'exact' : 'min' }))} className="px-2 py-1 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"><option value="min">≥ L</option><option value="exact">= L</option></select></div>}
-          {pattern.label?.trim() && <span className="text-[11px] font-mono text-slate-400">#{pattern.label.trim()}</span>}
+          {(mode === 'prefix' || mode === 'both' || mode === 'contains') && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!pCheck.valid} placeholder={mode === 'contains' ? 'Substring (0-9, a-f)' : 'Prefix (0-9, a-f)'} className={`${compact ? 'w-28 sm:w-36' : 'w-36 sm:w-44'} px-2 ${padY} text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
+          {(mode === 'suffix' || mode === 'both') && <input type="text" disabled={disabled} value={pattern.suffix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, suffix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!sCheck.valid} placeholder="Suffix (0-9, a-f)" className={`${compact ? 'w-28 sm:w-36' : 'w-36 sm:w-44'} px-2 ${padY} text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!sCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
+          {isRepeat && <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300"><NumberStepperInput ariaLabel="Repeat run length" min={3} max={8} step={1} disabled={disabled} value={pattern.length ?? 4} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val }))} compact className="w-20" /><input type="text" maxLength={1} disabled={disabled} aria-label="Repeated hex character" value={pattern.freeChars ? '' : pattern.prefix.slice(0, 1)} onChange={(e) => { const nextCh = normalizeHex(e.target.value).slice(0, 1); onChangePattern(index, clearAuto({ ...pattern, prefix: nextCh, freeChars: nextCh.length === 0 })) }} placeholder="Any" className="w-12 px-2 py-1 text-xs font-mono text-center bg-slate-900 border border-slate-800 rounded text-slate-100" /></div>}
+          {isMirrorOrSame && !pattern.freeChars && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value).slice(0, 8) }))} placeholder="Fixed prefix" className={`w-32 px-2 ${padY} text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100`} />}
+          {mode === 'palindrome-anywhere' && <div className="flex items-center gap-1.5 text-xs text-slate-300"><NumberStepperInput ariaLabel="Palindrome odd length" min={3} max={39} step={2} disabled={disabled} value={pattern.length ?? 7} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val, prefix: String(val) }))} compact className="w-20" /><select disabled={disabled} value={pattern.palindromeLengthMode ?? 'min'} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, palindromeLengthMode: e.target.value === 'exact' ? 'exact' : 'min' }))} className="px-2 py-1 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"><option value="min">≥ L</option><option value="exact">= L</option></select></div>}
+          {pattern.label?.trim() && <span className="text-[11px] font-mono text-slate-400 truncate max-w-[140px]">#{pattern.label.trim()}</span>}
           {pattern.caseSensitive && <span title="Case-sensitive EIP-55 match" className="text-[11px] font-mono text-amber-300">Aa</span>}
           {onAssignTargetGroup && (
-            <select aria-label={`Target group for pattern ${index + 1}`} disabled={disabled} value={pattern.targetGroupId ?? ''} onChange={(e) => onAssignTargetGroup(index, e.target.value)} className={`px-2 py-1 text-[11px] bg-slate-900 border rounded max-w-[148px] truncate ${pattern.targetGroupId ? 'border-sky-500/50 text-sky-200' : 'border-slate-800 text-slate-300'}`}>
+            <select aria-label={`Target group for pattern ${index + 1}`} disabled={disabled} value={pattern.targetGroupId ?? ''} onChange={(e) => onAssignTargetGroup(index, e.target.value)} className={`px-2 py-1 text-[11px] bg-slate-900 border rounded max-w-[140px] truncate ${pattern.targetGroupId ? 'border-sky-500/50 text-sky-200' : 'border-slate-800 text-slate-300'}`}>
               <option value="">Standalone (OR)</option>
               {targetGroups.map((g) => <option key={g.id} value={g.id}>Target: {g.label}</option>)}
               <option value="__new__">+ New Target…</option>
@@ -131,10 +133,19 @@ const VanityPatternRowInner = ({
       {mode === 'fixed-positions' && <VanityFixedPositionsPicker positions={Object.keys(parsedFixedPos).length > 0 ? parsedFixedPos : { 0: 'a', 39: 'f' }} caseSensitive={Boolean(pattern.caseSensitive)} effectiveSpeed={effectiveSpeed} disabled={disabled} onChange={(nextPos) => onChangePattern(index, clearAuto({ ...pattern, fixedPositions: nextPos, prefix: serializeFixedPositionsSpec(nextPos) }))} />}
       {mode === 'multi-substring-and' && <VanityMultiAndRow pattern={pattern} effectiveSpeed={effectiveSpeed} disabled={disabled} onChange={(next) => onChangePattern(index, clearAuto(next))} />}
       {mode === 'char-count' && <VanityCharCountRow pattern={pattern} effectiveSpeed={effectiveSpeed} disabled={disabled} onChange={(next) => onChangePattern(index, clearAuto(next))} />}
-      {rowFeasibility && <VanityFeasibilityBar feasibility={rowFeasibility} speed={effectiveSpeed} confirmed={confirmedOver9} onChangeConfirmed={onChangeConfirmedOver9} disabled={disabled} />}
+      {rowFeasibility && (!compact || rowFeasibility.blocked) && <VanityFeasibilityBar feasibility={rowFeasibility} speed={effectiveSpeed} confirmed={confirmedOver9} onChangeConfirmed={onChangeConfirmedOver9} disabled={disabled} />}
       {rowInvalidErr && <p role="alert" className="flex items-center gap-1 text-[11px] font-mono text-rose-400"><Ban className="w-3 h-3 shrink-0" /><span>{rowInvalidErr}</span></p>}
     </div>
   )
 }
-
-export const VanityPatternRow = React.memo(VanityPatternRowInner)
+const areRowPropsEqual = (prev: VanityPatternRowProps, next: VanityPatternRowProps): boolean => (
+  prev.index === next.index && prev.pattern === next.pattern && prev.compact === next.compact &&
+  prev.canRemove === next.canRemove && prev.disabled === next.disabled && prev.effectiveSpeed === next.effectiveSpeed &&
+  prev.confirmedOver9 === next.confirmedOver9 && prev.targetGroups === next.targetGroups &&
+  prev.pStat.hits === next.pStat.hits && prev.pStat.tested === next.pStat.tested &&
+  prev.onAssignTargetGroup === next.onAssignTargetGroup && prev.onChangeConfirmedOver9 === next.onChangeConfirmedOver9 &&
+  prev.onChangePattern === next.onChangePattern && prev.onRemovePattern === next.onRemovePattern &&
+  prev.onStartWithPattern === next.onStartWithPattern && prev.onStartCurrent === next.onStartCurrent &&
+  prev.onRowRender === next.onRowRender && isSameCompiledPatternRow(prev.compiled, next.compiled)
+)
+export const VanityPatternRow = React.memo(VanityPatternRowInner, areRowPropsEqual)

```

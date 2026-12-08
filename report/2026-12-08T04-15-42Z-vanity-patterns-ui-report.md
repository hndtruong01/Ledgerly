# Vanity Patterns UI Redesign Report

- **Timestamp (UTC)**: `2026-12-08T04-15-42Z`
- **Task**: Redesign Vanity Patterns tab with collapsible sections (`Found results` always on top, `Target Groups`, `Plan-managed`, `Manual patterns`, `Invalid and empty`), summary entry cards (`label`, `enabled kinds`, `difficulty`, `status`, `hits`) expanding to read-only rows + `Edit in plan` link, auto-collapsed manual rows (`>10`) staying editable, live Target Group badges (`status`, `hits/target`, `Last hit`) floating groups with results first, `"Has results"` filter, existing search/filters/Bulk Paste/Compact preserved, phone-first layout, and file size caps respected.

## File Inventory (`wc -l` & `sha256sum`)

```text
   187 lib/vanity-pattern-list-helpers.ts
   113 components/vault/vanity-plan-readonly-row.tsx
   100 components/vault/vanity-found-results-section.tsx
   115 components/vault/vanity-plan-entry-card.tsx
   111 components/vault/vanity-plan-managed-section.tsx
   139 components/vault/vanity-manual-patterns-section.tsx
    88 components/vault/vanity-invalid-patterns-section.tsx
   109 components/vault/vanity-pattern-toolbar.tsx
   130 components/vault/vanity-target-groups-bar.tsx
   144 components/vault/vanity-pattern-list.tsx
   289 components/vault/vanity-panel.tsx
   200 scripts/test-vanity-patterns-ui-renders.tsx
  1725 total

c7bc322518720bc01f8c35e5a536f07de1b15b689e5aaaa6efc8f7feba3b127e  lib/vanity-pattern-list-helpers.ts
cd9112658ec48c10b4cd4cb622fcac30c46d34903e46cfcb9e9094135e305d86  components/vault/vanity-plan-readonly-row.tsx
d06443b514de5c4f042ffc0f4b40a25af884963a9070600db52dcf31bb633a13  components/vault/vanity-found-results-section.tsx
ce7eb7198fa498617e5056ed8a11a3f5e62d4290a942804dc80aebcf14abbd31  components/vault/vanity-plan-entry-card.tsx
0d2f6e5d34f7e043d697f9bae1bf14c254b1e315a8b27dbe60df54865fd94c85  components/vault/vanity-plan-managed-section.tsx
17a549d0383b1bfd0ce46d6de8eb47ccabe656beee8e9f906779a7b1d767042e  components/vault/vanity-manual-patterns-section.tsx
33532cf63d0d9c1a6800296fa4143aa0d903e4f948efed7c598902981900fae7  components/vault/vanity-invalid-patterns-section.tsx
060ca726bd044d10ec9c49272c1f4bfdfe4442a9c835ee8a0a6619a3c13ff855  components/vault/vanity-pattern-toolbar.tsx
6c8a19601406252e73f4a81480ead1d0d6986a1a855f603dbe11b2277027e68a  components/vault/vanity-target-groups-bar.tsx
672eb2dc31291ff977ef7f1e4f57e3ab04eff5821c6150d31a74bc82c800e46c  components/vault/vanity-pattern-list.tsx
fcac2d9736769aaacced417034c28f4d6da7176eba8fc5617a4f3ad745c19684  components/vault/vanity-panel.tsx
c302d29e1906037264c69309caf686e9efb4d49ebb0a40ca14c09604a17fbe46  scripts/test-vanity-patterns-ui-renders.tsx
```

## 500-Pattern Render-Count Measurement & Test Outputs

### `bun run scripts/test-vanity-patterns-ui-renders.tsx; echo EXIT:$?`

```text
PASS case 1: 500 mixed patterns mount cleanly (25 plan cards, 0 DOM rows, result group floated first)
MEASURE total_patterns=500 summary_cards=25 collapsed_rows=0 expanded_dom_rows=25 edit_row_0_renders=1 sibling_rerenders=0
PASS case 2: expanded 500 manual rows rendered 25/page and row #0 edit triggered 1 render with 0 sibling re-renders
EXIT:0
```

### `bun run scripts/test-vanity-pattern-list-ui.ts; echo EXIT:$?`

```text
PASS case 1: full-list scan at 500 rows computes total=500, invalid=1 (#121), empty=1 (#241)
PASS case 2: 25/page pagination spans 20 pages for 500 rows and preserves originalIndex
PASS case 3: full-list search locates #vip-490 beyond page 1 while keeping originalIndex=490
PASS case 4: mode and group/ungrouped filters partition all 500 rows accurately
PASS case 5: invalid and empty filters isolate rows #121 and #241 from full 500-row list
PASS case 6: isSameCompiledPatternRow detects edited row #0 change while matching all unedited sibling compiled records
EXIT:0
```

### `bun run scripts/test-vanity-bulk-tools.ts; echo EXIT:$?`

```text
PASS case 1: bulk parser supports all modes, bare hex, labels, case-sensitive flags, and disabled markers
PASS case 2: parser skips blanks/comments, tracks exact 1-based line numbers, and rejects invalid syntax with reasons
PASS case 3: exportVanityPatternsToText losslessly round-trips all modes and flags through parseBulkPatternLines
PASS case 4: appendBulkParsedPatterns adds valid patterns up to the 500 cap and counts skipped overflow
PASS case 5: select-all toggles only the active filtered rows and bulkDeleteSelectedPatterns deletes exact selection
PASS case 6: bulkDuplicateSelectedPatterns duplicates selected rows in place and stops at 500
PASS case 7: bulkMoveSelectedToGroup moves rows to existing group, standalone, and newly created group
PASS case 8: bulkSetSelectedDisabled toggles row state and compileVanityConfig skips disabled rows cleanly
EXIT:0
```

## TypeScript & ESLint Outputs

### `npx tsc --noEmit; echo EXIT:$?`

```text
EXIT:0
```

### `npx eslint .; echo EXIT:$?`

```text
EXIT:0
```

## Unified Diff Against Pre-Task-2 Baseline
```diff
--- /tmp/orig_p2_backup/components/vault/vanity-panel.tsx	2026-12-08 04:08:20.666852271 +0000
+++ components/vault/vanity-panel.tsx	2026-12-08 04:09:53.965790313 +0000
@@ -258,7 +258,7 @@
             <VanityAddressPlanPanel key={`plan-${resetNonce}`} effectiveSpeed={effectiveSpeed} attemptsCap={maxAttemptsCap} planRunMode={planRunMode} onChangePlanRunMode={(m) => { markEditedDuringRun(); setPlanRunMode(m) }} dropFulfilledPatterns={dropFulfilledPatterns} onChangeDropFulfilledPatterns={(d) => { markEditedDuringRun(); setDropFulfilledPatterns(d) }} draftPlan={planSlice} draftSyncNonce={planSyncNonce} onChangeDraftPlan={setPlanSlice} onApplyPatterns={(nextPats, nextGroups) => applyPatternsChange(nextPats, nextGroups ?? [])} onAppendPatterns={(nextPats, nextGroups) => { const res = mergePlanPatternsIntoRows({ existingPatterns: latestPatternsRef.current, existingGroups: latestTargetGroupsRef.current, incomingPatterns: nextPats, incomingGroups: nextGroups }); applyPatternsChange(res.patterns, res.targetGroups); return { addedCount: res.addedCount, totalCount: res.patterns.length, capped: res.capped } }} onStartPlanRun={(nextPats, mode, drop, nextGroups) => { setPlanRunMode(mode); setDropFulfilledPatterns(drop); handleStart(confirmedOver24h, nextPats, mode, drop, nextGroups ?? []) }} disabled={false} />
           </div>
           <div ref={patternsSectionRef} className="scroll-mt-4">
-            <VanityPatternList key={`patterns-${resetNonce}`} patterns={patterns} targetGroups={targetGroups} onChangePattern={handleChangePatternRow} onAddPattern={handleAddPatternRow} onRemovePattern={handleRemovePatternRow} onUpdateTargetGroups={handleUpdateTargetGroupsList} onStartWithPatterns={handleStartSingleList} onStartCurrent={handleStartCurrentList} validation={validation} effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver24h} onChangeConfirmedOver9={setConfirmedOver24h} patternStats={patternStats} disabled={false} />
+            <VanityPatternList key={`patterns-${resetNonce}`} patterns={patterns} targetGroups={targetGroups} onChangePattern={handleChangePatternRow} onAddPattern={handleAddPatternRow} onRemovePattern={handleRemovePatternRow} onUpdateTargetGroups={handleUpdateTargetGroupsList} onStartWithPatterns={handleStartSingleList} onStartCurrent={handleStartCurrentList} validation={validation} effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver24h} onChangeConfirmedOver9={setConfirmedOver24h} patternStats={patternStats} disabled={false} results={results} isRunning={status === 'running'} onEditInPlan={() => handleJumpToSection('plan')} onJumpToResults={() => handleJumpToSection('results')} />
           </div>
           {errorMessage && <div className="flex items-center gap-2 p-2.5 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md"><AlertCircle className="w-4 h-4 shrink-0" /><span>{errorMessage}</span></div>}
           <div ref={statsSectionRef} className="scroll-mt-4">
--- /tmp/orig_p2_backup/components/vault/vanity-pattern-list.tsx	2026-12-08 04:08:20.666737462 +0000
+++ components/vault/vanity-pattern-list.tsx	2026-12-08 04:09:53.085795783 +0000
@@ -1,26 +1,31 @@
-// components/vault/vanity-pattern-list.tsx — Searchable, filterable, 25/page paginated pattern rows list with bulk tools and single error banner
+// components/vault/vanity-pattern-list.tsx — Collapsible phone-first Patterns tab (Found results, Target Groups, Plan-managed, Manual patterns, Invalid/empty)
 'use client'
 
 import React, { useCallback, useMemo, useRef, useState } from 'react'
 import { AlertTriangle, Layers, Plus } from 'lucide-react'
-import { VanityPatternBulkSection } from '@/components/vault/vanity-pattern-bulk-section'
+import { VanityFoundResultsSection } from '@/components/vault/vanity-found-results-section'
+import { VanityInvalidPatternsSection } from '@/components/vault/vanity-invalid-patterns-section'
+import { VanityManualPatternsSection } from '@/components/vault/vanity-manual-patterns-section'
 import { VanityPatternErrorBanner } from '@/components/vault/vanity-pattern-error-banner'
-import { VanityPatternPagination } from '@/components/vault/vanity-pattern-pagination'
-import { VanityPatternRow } from '@/components/vault/vanity-pattern-row'
 import { VanityPatternToolbar } from '@/components/vault/vanity-pattern-toolbar'
+import { VanityPlanManagedSection } from '@/components/vault/vanity-plan-managed-section'
 import { VanityTargetGroupsBar } from '@/components/vault/vanity-target-groups-bar'
 import {
   formatDurationEta, MAX_VANITY_PATTERNS, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
   type CompiledVanityPattern, type VanityPatternInput, type VanityPerPatternCounters, type VanitySearchConfigValidation, type VanityTargetGroup,
 } from '@/lib/vanity'
 import {
-  DEFAULT_PATTERN_FILTER_STATE, EMPTY_PATTERN_STAT, filterPatternRows, getPatternRowError,
-  paginatePatternRows, PATTERNS_PER_PAGE, type VanityPatternFilterState,
+  DEFAULT_PATTERN_FILTER_STATE, filterPatternRows, getPatternRowError,
+  hasActivePatternFilters, type VanityPatternFilterState,
 } from '@/lib/vanity-pattern-list-helpers'
+import {
+  computeTargetGroupStats, resolvePatternsViewMode,
+  type PatternsViewOverride, type VanityMatchSummaryInput,
+} from '@/lib/vanity-patterns-data'
 import { findGroupableLabelPrefixes, groupPatternsByLabelPrefix, MAX_TARGET_GROUPS } from '@/lib/vanity-target-groups'
 import { assignRowTargetGroup, createNewTargetGroup, ungroupTargetGroup, updateTargetGroupConfig } from '@/lib/vanity-target-ui-actions'
 
-const EMPTY_TARGET_GROUPS: readonly VanityTargetGroup[] = [], EMPTY_STATS: VanityPerPatternCounters = {}
+const EMPTY_TARGET_GROUPS: readonly VanityTargetGroup[] = [], EMPTY_STATS: VanityPerPatternCounters = {}, EMPTY_RESULTS: readonly VanityMatchSummaryInput[] = []
 
 export interface VanityPatternListProps {
   patterns: VanityPatternInput[]; targetGroups?: VanityTargetGroup[]
@@ -29,21 +34,24 @@
   onStartWithPatterns: (nextPatterns: VanityPatternInput[]) => void; onStartCurrent: () => void
   validation: VanitySearchConfigValidation; effectiveSpeed: number; confirmedOver9?: boolean
   onChangeConfirmedOver9?: (confirmed: boolean) => void; patternStats?: VanityPerPatternCounters; disabled: boolean
-  onRowRender?: (index: number) => void
+  results?: readonly VanityMatchSummaryInput[]; isRunning?: boolean
+  onEditInPlan?: (sourceAddress?: string) => void; onJumpToResults?: () => void
+  defaultViewOverride?: PatternsViewOverride; forceManualExpanded?: boolean; onRowRender?: (index: number) => void
 }
 
 const VanityPatternListInner = ({
   patterns, targetGroups, onChangePattern, onAddPattern, onRemovePattern, onUpdateTargetGroups,
   onStartWithPatterns, onStartCurrent, validation, effectiveSpeed, confirmedOver9 = false,
-  onChangeConfirmedOver9, patternStats = EMPTY_STATS, disabled, onRowRender,
+  onChangeConfirmedOver9, patternStats = EMPTY_STATS, disabled, results = EMPTY_RESULTS, isRunning = false,
+  onEditInPlan, onJumpToResults, defaultViewOverride = 'auto', forceManualExpanded, onRowRender,
 }: VanityPatternListProps): React.ReactElement => {
   const safeGroups = targetGroups ?? EMPTY_TARGET_GROUPS
-  const [page, setPage] = useState<number>(1), [filter, setFilter] = useState<VanityPatternFilterState>(DEFAULT_PATTERN_FILTER_STATE)
+  const [filter, setFilter] = useState<VanityPatternFilterState>(DEFAULT_PATTERN_FILTER_STATE)
   const [compactRows, setCompactRows] = useState<boolean>(false), [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
+  const [viewOverride, setViewOverride] = useState<PatternsViewOverride>(defaultViewOverride)
   const patternsRef = useRef<readonly VanityPatternInput[]>(patterns), groupsRef = useRef<readonly VanityTargetGroup[]>(safeGroups)
   const updateGroupsRef = useRef(onUpdateTargetGroups), startWithPatternsRef = useRef(onStartWithPatterns)
-  patternsRef.current = patterns; groupsRef.current = safeGroups
-  updateGroupsRef.current = onUpdateTargetGroups; startWithPatternsRef.current = onStartWithPatterns
+  patternsRef.current = patterns; groupsRef.current = safeGroups; updateGroupsRef.current = onUpdateTargetGroups; startWithPatternsRef.current = onStartWithPatterns
 
   const handleAssignRowTarget = useCallback((rowIndex: number, selectionValue: string): void => {
     const updater = updateGroupsRef.current; if (!updater) return
@@ -51,32 +59,36 @@
     updater(res.patterns, res.targetGroups)
   }, [])
   const handleStartSinglePattern = useCallback((pat: VanityPatternInput): void => startWithPatternsRef.current([pat]), [])
-  const handleChangeFilter = useCallback((next: VanityPatternFilterState): void => { setFilter(next); setPage(1) }, [])
+  const handleChangeFilter = useCallback((next: VanityPatternFilterState): void => setFilter(next), [])
   const handleToggleCompact = useCallback((): void => setCompactRows((c) => !c), [])
   const handleToggleSelectRow = useCallback((rowId: string): void => {
     setSelectedIds((prev) => { const next = new Set(prev); if (next.has(rowId)) next.delete(rowId); else next.add(rowId); return next })
   }, [])
 
-  const filtered = useMemo(() => filterPatternRows(patterns, safeGroups, filter), [patterns, safeGroups, filter])
-  const pageData = useMemo(() => paginatePatternRows(filtered.items, page, PATTERNS_PER_PAGE), [filtered.items, page])
   const compiledById = useMemo(() => new Map<string, CompiledVanityPattern>(validation.compiledPatterns.map((c) => [c.id, c])), [validation.compiledPatterns])
+  const groupStats = useMemo(
+    () => computeTargetGroupStats({ patterns, targetGroups: safeGroups, compiledById, patternStats, results, isRunning }),
+    [patterns, safeGroups, compiledById, patternStats, results, isRunning]
+  )
+  const groupStatsById = useMemo(() => new Map(groupStats.map((g) => [g.groupId, g])), [groupStats])
+  const filtered = useMemo(() => filterPatternRows(patterns, safeGroups, filter, { patternStats, results, groupStatsById }), [patterns, safeGroups, filter, patternStats, results, groupStatsById])
+  const viewRes = useMemo(() => resolvePatternsViewMode(patterns.length, viewOverride), [patterns.length, viewOverride])
   const groupablePrefixes = useMemo(() => findGroupableLabelPrefixes(patterns), [patterns])
-  const validRowIds = useMemo(() => new Set(patterns.map((p, i) => p.id || `pat-${i}`)), [patterns])
-  const selectedCount = useMemo(() => Array.from(selectedIds).filter((id) => validRowIds.has(id)).length, [selectedIds, validRowIds])
-  const allFilteredSelected = filtered.items.length > 0 && filtered.items.every((it) => selectedIds.has(it.rowId))
+
+  const planItems = useMemo(() => filtered.items.filter((it) => !it.error && !it.isEmpty && it.source === 'plan'), [filtered.items])
+  const manualItems = useMemo(() => filtered.items.filter((it) => !it.error && !it.isEmpty && it.source !== 'plan'), [filtered.items])
+  const invalidItems = useMemo(() => filtered.items.filter((it) => Boolean(it.error)), [filtered.items])
+  const emptyItems = useMemo(() => filtered.items.filter((it) => !it.error && it.isEmpty), [filtered.items])
+
   const meanSeconds = validation.valid ? validation.combinedExpectedAttempts / Math.max(1, effectiveSpeed) : 0
   const showRedWarning = validation.valid && (validation.exceedsWarningThreshold || meanSeconds > WARN_EXPECTED_SECONDS)
   const firstInvalidIndex = filtered.invalidIndices.length > 0 ? filtered.invalidIndices[0] : null
   const firstInvalidMessage = firstInvalidIndex !== null ? getPatternRowError(patterns[firstInvalidIndex], firstInvalidIndex) : null
+  const activeFilters = hasActivePatternFilters(filter)
 
-  const handleAddAndReveal = (): void => {
-    setFilter(DEFAULT_PATTERN_FILTER_STATE); setPage(Math.max(1, Math.ceil((patterns.length + 1) / PATTERNS_PER_PAGE))); onAddPattern()
-  }
   const handleJumpToFirstInvalid = (): void => {
     if (firstInvalidIndex === null) return
-    const posInFiltered = filtered.items.findIndex((it) => it.originalIndex === firstInvalidIndex)
-    if (posInFiltered >= 0) setPage(Math.floor(posInFiltered / PATTERNS_PER_PAGE) + 1)
-    else { setFilter(DEFAULT_PATTERN_FILTER_STATE); setPage(Math.floor(firstInvalidIndex / PATTERNS_PER_PAGE) + 1) }
+    setFilter((prev) => ({ ...prev, onlyInvalid: true }))
     window.setTimeout(() => {
       const el = document.getElementById(`vanity-pattern-row-${firstInvalidIndex}`)
       el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
@@ -88,56 +100,41 @@
   return (
     <div className="space-y-3">
       <div className="flex flex-wrap items-center justify-between gap-2">
-        <div>
-          <span className="text-xs font-medium text-slate-200">Patterns ({patterns.length}/{MAX_VANITY_PATTERNS}) — {safeGroups.length > 0 ? 'Target Groups + OR' : 'OR logic'}</span>
-          <span className="text-[11px] text-slate-400 ml-2 hidden sm:inline">Assign rows to a Target Group to require ALL / Min-K rules together.</span>
-        </div>
+        <span className="text-xs font-medium text-slate-200">
+          Patterns ({patterns.length}/{MAX_VANITY_PATTERNS}) · View: <strong className="text-sky-300 font-mono">{viewRes.isAuto ? `auto (${viewRes.mode})` : viewRes.mode}</strong>
+        </span>
         <div className="flex flex-wrap items-center gap-2">
           {onUpdateTargetGroups && safeGroups.length === 0 && safeGroups.length < MAX_TARGET_GROUPS && (
             <button type="button" disabled={disabled} onClick={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Layers className="w-3.5 h-3.5 text-sky-400" /><span>New Target</span></button>
           )}
-          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={handleAddAndReveal} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
+          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={onAddPattern} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
         </div>
       </div>
 
+      <VanityFoundResultsSection results={results} onlyHasResults={Boolean(filter.onlyHasResults)} onToggleHasResults={() => setFilter((f) => ({ ...f, onlyHasResults: !f.onlyHasResults }))} onJumpToResults={onJumpToResults} />
+
+      {patterns.length > 0 && <VanityPatternToolbar filter={filter} counts={filtered.counts} targetGroups={safeGroups} compactRows={compactRows} viewOverride={viewOverride} resolvedViewMode={viewRes.mode} disabled={disabled} onChangeFilter={handleChangeFilter} onToggleCompactRows={handleToggleCompact} onChangeViewOverride={setViewOverride} />}
+      <VanityPatternErrorBanner invalidCount={filtered.invalidIndices.length} firstInvalidIndex={firstInvalidIndex} firstInvalidMessage={firstInvalidMessage} globalError={!validation.valid && filtered.invalidIndices.length === 0 ? validation.error : null} onJumpToFirstInvalid={handleJumpToFirstInvalid} />
+
       {onUpdateTargetGroups && (
-        <>
-          <VanityTargetGroupsBar patterns={patterns} targetGroups={safeGroups} summaries={validation.targetGroupSummaries ?? []} groupablePrefixCount={groupablePrefixes.length} effectiveSpeed={effectiveSpeed} disabled={disabled} onGroupByLabel={() => { const res = groupPatternsByLabelPrefix(patterns, safeGroups); onUpdateTargetGroups(res.patterns, res.targetGroups) }} onCreateGroup={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} onUpdateGroup={(gid, patch) => { const res = updateTargetGroupConfig(patterns, safeGroups, gid, patch); onUpdateTargetGroups(res.patterns, res.targetGroups) }} onUngroup={(gid) => { const res = ungroupTargetGroup(patterns, safeGroups, gid); onUpdateTargetGroups(res.patterns, res.targetGroups) }} />
-          <VanityPatternBulkSection patterns={patterns} filteredItems={filtered.items} targetGroups={safeGroups} selectedIds={selectedIds} selectedCount={selectedCount} allFilteredSelected={allFilteredSelected} disabled={disabled} onChangeSelection={setSelectedIds} onUpdateTargetGroups={onUpdateTargetGroups} onChangePage={setPage} />
-        </>
+        <VanityTargetGroupsBar patterns={patterns} targetGroups={safeGroups} summaries={validation.targetGroupSummaries ?? []} groupStats={groupStats} onlyHasResults={Boolean(filter.onlyHasResults)} groupablePrefixCount={groupablePrefixes.length} effectiveSpeed={effectiveSpeed} disabled={disabled} onGroupByLabel={() => { const res = groupPatternsByLabelPrefix(patterns, safeGroups); onUpdateTargetGroups(res.patterns, res.targetGroups) }} onCreateGroup={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} onUpdateGroup={(gid, patch) => { const res = updateTargetGroupConfig(patterns, safeGroups, gid, patch); onUpdateTargetGroups(res.patterns, res.targetGroups) }} onUngroup={(gid) => { const res = ungroupTargetGroup(patterns, safeGroups, gid); onUpdateTargetGroups(res.patterns, res.targetGroups) }} />
       )}
 
-      {patterns.length > 0 && <VanityPatternToolbar filter={filter} counts={filtered.counts} targetGroups={safeGroups} compactRows={compactRows} disabled={disabled} onChangeFilter={handleChangeFilter} onToggleCompactRows={handleToggleCompact} />}
-      <VanityPatternErrorBanner invalidCount={filtered.invalidIndices.length} firstInvalidIndex={firstInvalidIndex} firstInvalidMessage={firstInvalidMessage} globalError={!validation.valid && filtered.invalidIndices.length === 0 ? validation.error : null} onJumpToFirstInvalid={handleJumpToFirstInvalid} />
+      {patterns.length > 0 && filtered.items.length === 0 && (
+        <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
+          <span>No patterns match your current search or filter ({patterns.length} total).</span>
+          <button type="button" onClick={() => handleChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Reset filters</button>
+        </div>
+      )}
 
-      <div className="space-y-2">
-        {patterns.length === 0 ? (
-          <div className="p-3 rounded-lg border border-dashed border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
-            <span>No pattern rows configured. Add a row, use Bulk Paste, or apply from Address plan above.</span>
-            <button type="button" disabled={disabled} onClick={onAddPattern} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
-          </div>
-        ) : filtered.items.length === 0 ? (
-          <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
-            <span>No patterns match your current search or filter ({patterns.length} total).</span>
-            <button type="button" onClick={() => handleChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Reset filters</button>
-          </div>
-        ) : pageData.items.map((item) => (
-          <VanityPatternRow
-            key={item.rowId} rowId={item.rowId} index={item.originalIndex} pattern={item.pattern} compiled={compiledById.get(item.rowId)}
-            pStat={patternStats[item.rowId] ?? EMPTY_PATTERN_STAT} canRemove={true} disabled={disabled}
-            effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver9} compact={compactRows} selected={selectedIds.has(item.rowId)} targetGroups={safeGroups}
-            onAssignTargetGroup={onUpdateTargetGroups ? handleAssignRowTarget : undefined}
-            onChangeConfirmedOver9={onChangeConfirmedOver9} onChangePattern={onChangePattern} onRemovePattern={onRemovePattern}
-            onStartWithPattern={handleStartSinglePattern} onStartCurrent={onStartCurrent} onToggleSelect={handleToggleSelectRow} onRowRender={onRowRender}
-          />
-        ))}
-        <VanityPatternPagination currentPage={pageData.currentPage} totalPages={pageData.totalPages} startIndex={pageData.startIndex} visibleCount={pageData.items.length} filteredCount={filtered.items.length} onPageChange={setPage} />
-      </div>
+      <VanityPlanManagedSection items={planItems} viewMode={viewRes.mode} compiledById={compiledById} groupStatsById={groupStatsById} patternStats={patternStats} results={results} effectiveSpeed={effectiveSpeed} compact={compactRows} isRunning={isRunning} onEditInPlan={onEditInPlan} onRowRender={onRowRender} />
+      <VanityManualPatternsSection allPatterns={patterns} manualItems={manualItems} targetGroups={safeGroups} compiledById={compiledById} patternStats={patternStats} selectedIds={selectedIds} compactRows={compactRows} disabled={disabled} effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver9} hasActiveFilter={activeFilters} forceExpanded={forceManualExpanded} onChangeSelection={setSelectedIds} onToggleSelectRow={handleToggleSelectRow} onChangePattern={onChangePattern} onRemovePattern={onRemovePattern} onAddPattern={onAddPattern} onUpdateTargetGroups={onUpdateTargetGroups} onAssignTargetGroup={onUpdateTargetGroups ? handleAssignRowTarget : undefined} onChangeConfirmedOver9={onChangeConfirmedOver9} onStartWithPattern={handleStartSinglePattern} onStartCurrent={onStartCurrent} onRowRender={onRowRender} />
+      <VanityInvalidPatternsSection invalidItems={invalidItems} emptyItems={emptyItems} targetGroups={safeGroups} compactRows={compactRows} disabled={disabled} effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver9} selectedIds={selectedIds} forceOpen={filter.onlyInvalid || filter.onlyEmpty ? true : undefined} onToggleSelectRow={handleToggleSelectRow} onChangePattern={onChangePattern} onRemovePattern={onRemovePattern} onAssignTargetGroup={onUpdateTargetGroups ? handleAssignRowTarget : undefined} onChangeConfirmedOver9={onChangeConfirmedOver9} onStartWithPattern={handleStartSinglePattern} onStartCurrent={onStartCurrent} onRowRender={onRowRender} />
 
       {showRedWarning && (
         <div className="flex items-start gap-2.5 p-2.5 text-xs text-rose-200 bg-rose-950/40 border border-rose-500/50 rounded-md">
           <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
-          <div><strong className="font-semibold text-rose-300">High Difficulty Warning:</strong> Pattern exceeds {WARN_VANITY_HEX_LENGTH} effective hex characters ({validation.maxHexChars.toFixed(2)}) or 10 hours expected time ({formatDurationEta(meanSeconds)} mean).{validation.nearImpossibleWarnings && validation.nearImpossibleWarnings.length > 0 && <div className="mt-1 text-amber-200">{validation.nearImpossibleWarnings.join(' · ')}</div>}</div>
+          <div><strong className="font-semibold text-rose-300">High Difficulty Warning:</strong> Pattern exceeds {WARN_VANITY_HEX_LENGTH} effective hex characters ({validation.maxHexChars.toFixed(2)}) or 10 hours expected time ({formatDurationEta(meanSeconds)} mean).</div>
         </div>
       )}
     </div>
--- /tmp/orig_p2_backup/components/vault/vanity-pattern-toolbar.tsx	2026-12-08 04:08:20.666485278 +0000
+++ components/vault/vanity-pattern-toolbar.tsx	2026-12-08 04:09:41.524676801 +0000
@@ -1,4 +1,4 @@
-// components/vault/vanity-pattern-toolbar.tsx — Full-list search, mode/group/invalid/empty filters, and compact-row toggle
+// components/vault/vanity-pattern-toolbar.tsx — Phone-first full-list search, mode/group/has-results/invalid/empty filters, view-mode override & compact toggle
 'use client'
 
 import React from 'react'
@@ -8,20 +8,32 @@
   DEFAULT_PATTERN_FILTER_STATE, hasActivePatternFilters,
   type PatternFilterCounts, type PatternModeFilter, type VanityPatternFilterState,
 } from '@/lib/vanity-pattern-list-helpers'
+import type { PatternsViewOverride, ResolvedPatternsViewMode } from '@/lib/vanity-patterns-data'
 import type { VanityTargetGroup } from '@/lib/vanity-rules'
 
 const isPatternModeFilter = (v: string): v is PatternModeFilter => v === 'all' || MODE_OPTIONS.some((m) => m.value === v)
 
 export interface VanityPatternToolbarProps {
-  filter: VanityPatternFilterState; counts: PatternFilterCounts; targetGroups: readonly VanityTargetGroup[]
-  compactRows: boolean; disabled?: boolean
-  onChangeFilter: (next: VanityPatternFilterState) => void; onToggleCompactRows: () => void
+  filter: VanityPatternFilterState
+  counts: PatternFilterCounts
+  targetGroups: readonly VanityTargetGroup[]
+  compactRows: boolean
+  viewOverride: PatternsViewOverride
+  resolvedViewMode: ResolvedPatternsViewMode
+  disabled?: boolean
+  onChangeFilter: (next: VanityPatternFilterState) => void
+  onToggleCompactRows: () => void
+  onChangeViewOverride: (next: PatternsViewOverride) => void
 }
 
 export const VanityPatternToolbar = ({
-  filter, counts, targetGroups, compactRows, disabled = false, onChangeFilter, onToggleCompactRows,
+  filter, counts, targetGroups, compactRows, viewOverride, resolvedViewMode, disabled = false,
+  onChangeFilter, onToggleCompactRows, onChangeViewOverride,
 }: VanityPatternToolbarProps): React.ReactElement => {
   const activeFilter = hasActivePatternFilters(filter)
+  const resultsBtnClass = filter.onlyHasResults
+    ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200 font-semibold'
+    : counts.withResults > 0 ? 'border-emerald-800/60 bg-slate-900 text-emerald-300 hover:bg-slate-800' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
   const invalidBtnClass = filter.onlyInvalid
     ? 'border-rose-500/70 bg-rose-950/60 text-rose-200 font-semibold'
     : counts.invalid > 0 ? 'border-rose-800/60 bg-slate-900 text-rose-300 hover:bg-slate-800' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
@@ -29,9 +41,9 @@
   const compactBtnClass = compactRows ? 'border-sky-500/70 bg-sky-950/60 text-sky-200' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
 
   return (
-    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-md border border-slate-800 bg-slate-950/80 text-xs">
-      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
-        <div className="relative flex-1 min-w-[180px] max-w-xs">
+    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between p-2.5 rounded-md border border-slate-800 bg-slate-950/80 text-xs">
+      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
+        <div className="relative flex-1 min-w-[170px] sm:max-w-xs">
           <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
           <input
             type="text" value={filter.search} disabled={disabled} aria-label="Search pattern list"
@@ -46,20 +58,12 @@
           )}
         </div>
 
-        <select
-          aria-label="Filter by mode" disabled={disabled} value={filter.mode}
-          onChange={(e) => { if (isPatternModeFilter(e.target.value)) onChangeFilter({ ...filter, mode: e.target.value }) }}
-          className="px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-[165px]"
-        >
+        <select aria-label="Filter by mode" disabled={disabled} value={filter.mode} onChange={(e) => { if (isPatternModeFilter(e.target.value)) onChangeFilter({ ...filter, mode: e.target.value }) }} className="px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-[155px]">
           <option value="all">All modes</option>
           {MODE_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
         </select>
 
-        <select
-          aria-label="Filter by target group" disabled={disabled} value={filter.group}
-          onChange={(e) => onChangeFilter({ ...filter, group: e.target.value })}
-          className="px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-[165px]"
-        >
+        <select aria-label="Filter by target group" disabled={disabled} value={filter.group} onChange={(e) => onChangeFilter({ ...filter, group: e.target.value })} className="px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-[155px]">
           <option value="all">All groups</option>
           <option value="ungrouped">Standalone (OR)</option>
           {targetGroups.map((g) => <option key={g.id} value={g.id}>Target: {g.label}</option>)}
@@ -67,18 +71,36 @@
       </div>
 
       <div className="flex flex-wrap items-center gap-1.5">
-        <button type="button" aria-pressed={filter.onlyInvalid} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyInvalid: !filter.onlyInvalid })} className={`px-2.5 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${invalidBtnClass}`}>
+        <button type="button" aria-pressed={Boolean(filter.onlyHasResults)} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyHasResults: !filter.onlyHasResults })} className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${resultsBtnClass}`}>
+          Has results ({counts.withResults})
+        </button>
+        <button type="button" aria-pressed={filter.onlyInvalid} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyInvalid: !filter.onlyInvalid })} className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${invalidBtnClass}`}>
           Invalid ({counts.invalid})
         </button>
-        <button type="button" aria-pressed={filter.onlyEmpty} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyEmpty: !filter.onlyEmpty })} className={`px-2.5 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${emptyBtnClass}`}>
+        <button type="button" aria-pressed={filter.onlyEmpty} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyEmpty: !filter.onlyEmpty })} className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${emptyBtnClass}`}>
           Empty ({counts.empty})
         </button>
-        <button type="button" aria-pressed={compactRows} disabled={disabled} onClick={onToggleCompactRows} title="Toggle compact single-line row layout" className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${compactBtnClass}`}>
+        <div role="group" aria-label="Pattern view mode" className="inline-flex rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5 text-[11px]">
+          {(['auto', 'full', 'summary'] as const).map((opt) => (
+            <button
+              key={opt}
+              type="button"
+              disabled={disabled}
+              aria-pressed={viewOverride === opt}
+              onClick={() => onChangeViewOverride(opt)}
+              title={opt === 'auto' ? `Auto (${resolvedViewMode})` : opt}
+              className={`px-1.5 py-0.5 rounded font-mono capitalize cursor-pointer ${viewOverride === opt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}
+            >
+              {opt}
+            </button>
+          ))}
+        </div>
+        <button type="button" aria-pressed={compactRows} disabled={disabled} onClick={onToggleCompactRows} title="Toggle compact single-line row layout" className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${compactBtnClass}`}>
           <Rows3 className="w-3 h-3" /><span>Compact</span>
         </button>
         {activeFilter && (
           <button type="button" disabled={disabled} onClick={() => onChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="px-2 py-1 text-[11px] text-sky-300 hover:text-sky-200 whitespace-nowrap shrink-0 cursor-pointer">
-            Reset filters
+            Reset
           </button>
         )}
       </div>
--- /tmp/orig_p2_backup/components/vault/vanity-target-groups-bar.tsx	2026-12-08 04:08:20.666578577 +0000
+++ components/vault/vanity-target-groups-bar.tsx	2026-12-08 04:09:51.713263186 +0000
@@ -1,30 +1,51 @@
-// components/vault/vanity-target-groups-bar.tsx — Target Groups configuration bar (AND / Min-K thresholds, Worker vs Save Gate enforcement, overlap/conflict alerts)
+// components/vault/vanity-target-groups-bar.tsx — Target Groups bar with live state/hits/last-hit badges, result-first sorting, ALL/ANY/Min-K, and conflict alerts
 'use client'
 
-import React, { useState } from 'react'
+import React, { useMemo, useState } from 'react'
 import { AlertTriangle, ChevronDown, ChevronRight, Layers, Plus, Unlink } from 'lucide-react'
 import { NumberStepperInput } from '@/components/ui/number-stepper-input'
-import {
-  formatDurationEta, MAX_VANITY_PATTERN_LABEL_LENGTH, type CompiledTargetGroupSummary, type VanityPatternInput, type VanityTargetGroup,
-} from '@/lib/vanity-rules'
+import { sortGroupStatsResultsFirst, type TargetGroupStats, type TargetGroupStatus } from '@/lib/vanity-patterns-data'
+import { formatDurationEta, MAX_VANITY_PATTERN_LABEL_LENGTH, type CompiledTargetGroupSummary, type VanityPatternInput, type VanityTargetGroup } from '@/lib/vanity-rules'
 import { MAX_TARGET_GROUPS } from '@/lib/vanity-target-groups'
 
 interface VanityTargetGroupsBarProps {
   patterns: readonly VanityPatternInput[]; targetGroups: readonly VanityTargetGroup[]
-  summaries: readonly CompiledTargetGroupSummary[]; groupablePrefixCount: number
-  effectiveSpeed: number; disabled: boolean
+  summaries: readonly CompiledTargetGroupSummary[]; groupStats?: readonly TargetGroupStats[]
+  onlyHasResults?: boolean; groupablePrefixCount: number; effectiveSpeed: number; disabled: boolean
   onGroupByLabel: () => void; onCreateGroup: () => void
   onUpdateGroup: (groupId: string, patch: Partial<VanityTargetGroup>) => void
   onUngroup: (groupId: string) => void
 }
 
+const STATUS_CLASS: Record<TargetGroupStatus, string> = {
+  searching: 'border-sky-500/50 bg-sky-950/60 text-sky-200',
+  done: 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300',
+  idle: 'border-slate-700 bg-slate-950 text-slate-300',
+}
+
+const formatLastHitAge = (ms: number | null): string | null => {
+  if (ms === null || !Number.isFinite(ms)) return null
+  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`
+}
+
 export const VanityTargetGroupsBar = ({
-  patterns, targetGroups, summaries, groupablePrefixCount, effectiveSpeed, disabled,
-  onGroupByLabel, onCreateGroup, onUpdateGroup, onUngroup,
+  patterns, targetGroups, summaries, groupStats = [], onlyHasResults = false,
+  groupablePrefixCount, effectiveSpeed, disabled, onGroupByLabel, onCreateGroup, onUpdateGroup, onUngroup,
 }: VanityTargetGroupsBarProps): React.ReactElement | null => {
   const [isCollapsed, setIsCollapsed] = useState<boolean>(false)
+  const summaryMap = useMemo(() => new Map(summaries.map((s) => [s.id, s])), [summaries])
+  const statsMap = useMemo(() => new Map(groupStats.map((s) => [s.groupId, s])), [groupStats])
+
+  const orderedGroups = useMemo(() => {
+    const groupById = new Map(targetGroups.map((g) => [g.id, g]))
+    const floated = groupStats.length > 0 ? sortGroupStatsResultsFirst(groupStats).map((s) => groupById.get(s.groupId)).filter((g): g is VanityTargetGroup => Boolean(g)) : [...targetGroups]
+    const seen = new Set(floated.map((g) => g.id))
+    for (const g of targetGroups) if (!seen.has(g.id)) floated.push(g)
+    return onlyHasResults ? floated.filter((g) => (statsMap.get(g.id)?.hits ?? 0) > 0) : floated
+  }, [targetGroups, groupStats, onlyHasResults, statsMap])
+
   if (targetGroups.length === 0 && groupablePrefixCount === 0) return null
-  const summaryMap = new Map(summaries.map((s) => [s.id, s]))
+  const activeHitGroups = groupStats.filter((g) => g.hits > 0).length
 
   return (
     <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/90 space-y-2.5">
@@ -33,42 +54,35 @@
           {isCollapsed ? <ChevronRight className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
           <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
           <span className="font-semibold text-slate-200 group-hover:text-sky-300 transition-colors">Target Groups</span>
-          <span className="text-slate-500" aria-hidden="true">·</span>
-          <span className="text-[11px] text-slate-400 font-mono tabular-nums">
-            {targetGroups.length} active · {isCollapsed ? 'Collapsed' : 'Combine rules with ALL, ANY, or Min-K'}
-          </span>
+          <span className="text-[11px] text-slate-400 font-mono tabular-nums">· {targetGroups.length} active{activeHitGroups > 0 ? ` · ${activeHitGroups} with hits` : ''}</span>
         </button>
         <div className="flex flex-wrap items-center gap-2">
           {groupablePrefixCount > 0 && (
-            <button type="button" disabled={disabled} onClick={onGroupByLabel} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-300 bg-emerald-950/40 border border-emerald-700/50 rounded hover:bg-emerald-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" disabled={disabled} onClick={onGroupByLabel} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-300 bg-emerald-950/40 border border-emerald-700/50 rounded hover:bg-emerald-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
               <Layers className="w-3 h-3" /><span>Group by #label ({groupablePrefixCount})</span>
             </button>
           )}
-          <button type="button" disabled={disabled || targetGroups.length >= MAX_TARGET_GROUPS} onClick={() => { setIsCollapsed(false); onCreateGroup() }} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+          <button type="button" disabled={disabled || targetGroups.length >= MAX_TARGET_GROUPS} onClick={() => { setIsCollapsed(false); onCreateGroup() }} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
             <Plus className="w-3 h-3" /><span>New Target</span>
           </button>
         </div>
       </div>
 
-      {!isCollapsed && targetGroups.length > 0 && (
+      {!isCollapsed && orderedGroups.length > 0 && (
         <div className="space-y-2">
-          {targetGroups.map((group) => {
-            const sum = summaryMap.get(group.id)
+          {orderedGroups.map((group) => {
+            const sum = summaryMap.get(group.id), gStat = statsMap.get(group.id)
             const memberCount = patterns.filter((p) => p.targetGroupId === group.id).length
             const hasConflict = Boolean(sum && sum.conflicts.length > 0), hasOver9 = Boolean(sum && sum.exceedsOver9)
-            const rowBorder = hasConflict ? 'border-rose-500/60' : hasOver9 ? 'border-amber-500/60' : 'border-slate-800'
+            const rowBorder = gStat && gStat.hits > 0 ? 'border-emerald-500/50' : hasConflict ? 'border-rose-500/60' : hasOver9 ? 'border-amber-500/60' : 'border-slate-800'
             const etaSec = sum && sum.probability > 0 ? sum.oddsOneIn / Math.max(1, effectiveSpeed) : 0
+            const lastHitStr = formatLastHitAge(gStat?.lastHitAtMs ?? null)
 
             return (
-              <div key={group.id} className={`p-2.5 rounded-md border bg-slate-900/60 space-y-2 ${rowBorder}`}>
-                <div className="flex flex-wrap items-center justify-between gap-2">
-                  <div className="flex flex-wrap items-center gap-2 min-w-0">
-                    <input
-                      type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} disabled={disabled}
-                      aria-label={`Target label for ${group.label}`} value={group.label}
-                      onChange={(e) => onUpdateGroup(group.id, { label: e.target.value })} placeholder="Target label"
-                      className="w-36 sm:w-44 px-2 py-1 text-xs font-medium bg-slate-950 border border-slate-800 rounded text-slate-100"
-                    />
+              <div key={group.id} data-group-id={group.id} className={`p-2.5 rounded-md border bg-slate-900/60 space-y-2 ${rowBorder}`}>
+                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
+                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
+                    <input type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} disabled={disabled} aria-label={`Target label for ${group.label}`} value={group.label} onChange={(e) => onUpdateGroup(group.id, { label: e.target.value })} placeholder="Target label" className="w-32 sm:w-40 px-2 py-1 text-xs font-medium bg-slate-950 border border-slate-800 rounded text-slate-100" />
                     <div role="group" aria-label={`Match mode for ${group.label}`} className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
                       {(['and-all', 'any', 'min-k'] as const).map((mOpt) => (
                         <button key={mOpt} type="button" disabled={disabled} aria-pressed={group.mode === mOpt} onClick={() => onUpdateGroup(group.id, { mode: mOpt })} className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer disabled:opacity-40 ${group.mode === mOpt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>
@@ -77,35 +91,24 @@
                       ))}
                     </div>
                     {group.mode === 'min-k' && <NumberStepperInput ariaLabel={`${group.label} minimum matching rules`} min={2} max={Math.max(2, memberCount || 2)} step={1} disabled={disabled} value={Math.min(Math.max(2, group.minRules), Math.max(2, memberCount || 2))} onChange={(val) => onUpdateGroup(group.id, { minRules: val })} compact className="w-20" />}
-                    {group.mode === 'any' && (
-                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-mono">
-                        <span>Goal</span>
-                        <NumberStepperInput ariaLabel={`${group.label} shared goal`} min={1} max={100} step={1} disabled={disabled} value={group.targetMatches ?? 1} onChange={(val) => onUpdateGroup(group.id, { targetMatches: val })} compact className="w-20" />
-                      </label>
-                    )}
-                    <select
-                      aria-label={`Enforcement stage for ${group.label}`} disabled={disabled} value={group.enforcement}
-                      onChange={(e) => onUpdateGroup(group.id, { enforcement: e.target.value === 'save-gate' ? 'save-gate' : 'worker' })}
-                      className="px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-200"
-                    >
-                      <option value="worker">Filter in worker</option>
-                      <option value="save-gate">Save Gate (hold &lt; K/N)</option>
+                    {group.mode === 'any' && <NumberStepperInput ariaLabel={`${group.label} shared goal`} min={1} max={100} step={1} disabled={disabled} value={group.targetMatches ?? 1} onChange={(val) => onUpdateGroup(group.id, { targetMatches: val })} compact className="w-20" />}
+                    <select aria-label={`Enforcement stage for ${group.label}`} disabled={disabled} value={group.enforcement} onChange={(e) => onUpdateGroup(group.id, { enforcement: e.target.value === 'save-gate' ? 'save-gate' : 'worker' })} className="px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-200">
+                      <option value="worker">Worker filter</option>
+                      <option value="save-gate">Save Gate</option>
                     </select>
                   </div>
 
-                  <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono tabular-nums text-slate-300">
-                    <span>{memberCount} rule{memberCount === 1 ? '' : 's'}</span>
-                    {sum ? (
+                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-300">
+                    {gStat && (
                       <>
-                        <span className="text-slate-600" aria-hidden="true">·</span>
-                        <span>{sum.effectivePositions} eff. pos</span>
-                        <span className="text-slate-600" aria-hidden="true">·</span>
-                        <span>~1 in {sum.oddsOneIn.toLocaleString()}</span>
-                        <span className="text-slate-600" aria-hidden="true">·</span>
-                        <span className={hasOver9 ? 'text-amber-300 font-semibold' : 'text-emerald-300'}>{formatDurationEta(etaSec)}</span>
+                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold capitalize ${STATUS_CLASS[gStat.status]}`}>{gStat.status}</span>
+                        <span className={`px-1.5 py-0.5 rounded border text-[10px] ${gStat.hits > 0 ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300 font-semibold' : 'border-slate-800 bg-slate-950 text-slate-300'}`}>{gStat.hits}/{gStat.target} hits</span>
+                        {lastHitStr && <span className="px-1.5 py-0.5 rounded border border-slate-800 bg-slate-950 text-sky-300 text-[10px]">Last {lastHitStr}</span>}
                       </>
-                    ) : <span className="text-slate-500">· Assign rows below</span>}
-                    <button type="button" disabled={disabled} onClick={() => onUngroup(group.id)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-sans font-medium text-slate-300 bg-slate-950 border border-slate-700 rounded hover:text-rose-300 hover:border-rose-600/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+                    )}
+                    <span>{memberCount} rule{memberCount === 1 ? '' : 's'}</span>
+                    {sum && <span className={hasOver9 ? 'text-amber-300 font-semibold' : 'text-emerald-300'}>· {formatDurationEta(etaSec)}</span>}
+                    <button type="button" disabled={disabled} onClick={() => onUngroup(group.id)} className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-sans font-medium text-slate-300 bg-slate-950 border border-slate-700 rounded hover:text-rose-300 hover:border-rose-600/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
                       <Unlink className="w-3 h-3" /><span>Ungroup</span>
                     </button>
                   </div>
@@ -114,21 +117,9 @@
                 {sum && sum.conflicts.length > 0 && (
                   <p role="alert" className="flex items-center gap-1.5 text-[11px] font-mono text-rose-300">
                     <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
-                    <span>Conflicting positions ({sum.conflicts.join('; ')}) — fix contradictory slots before starting.</span>
+                    <span>Conflicting positions ({sum.conflicts.join('; ')})</span>
                   </p>
                 )}
-
-                {sum && sum.conflicts.length === 0 && sum.exceedsOver9 && (
-                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
-                    <span className="flex items-center gap-1.5">
-                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
-                      <span>Combined target requires {sum.effectivePositions} effective positions (&gt;9). Consider Min-K so near-complete hits still qualify.</span>
-                    </span>
-                    <button type="button" disabled={disabled} onClick={() => onUpdateGroup(group.id, { mode: 'min-k', minRules: Math.max(2, Math.min(sum.totalRules, 2)) })} className="px-2 py-1 text-[11px] font-medium bg-amber-500/20 text-amber-100 border border-amber-500/50 rounded hover:bg-amber-500/30 whitespace-nowrap shrink-0 cursor-pointer">
-                      Switch to ≥ 2 of {sum.totalRules}
-                    </button>
-                  </div>
-                )}
               </div>
             )
           })}
--- /tmp/orig_p2_backup/lib/vanity-pattern-list-helpers.ts	2026-12-08 04:08:20.661982036 +0000
+++ lib/vanity-pattern-list-helpers.ts	2026-12-08 04:11:40.581063895 +0000
@@ -1,11 +1,10 @@
-// lib/vanity-pattern-list-helpers.ts — Pure search, full-list filter, 25/page pagination, and memo comparators for Vanity pattern rows
+// lib/vanity-pattern-list-helpers.ts — Pure search, full-list filter (including source & has-results), 25/page pagination, and memo comparators
 import { getPatternRowError, isPatternRowEmpty } from '@/lib/vanity-pattern-row-validate'
-import type {
-  CompiledVanityPattern,
-  VanityPatternCounter,
-  VanityPatternInput,
-  VanityPatternMode,
-  VanityTargetGroup,
+import { matchHasTargetOrPatternResults, type TargetGroupStats, type VanityMatchSummaryInput } from '@/lib/vanity-patterns-data'
+import {
+  resolvePatternSource, type CompiledVanityPattern, type VanityPatternCounter,
+  type VanityPatternInput, type VanityPatternMode, type VanityPatternSource,
+  type VanityPerPatternCounters, type VanityTargetGroup,
 } from '@/lib/vanity-rules'
 
 export { getPatternRowError, isPatternRowEmpty }
@@ -22,6 +21,7 @@
   group: PatternGroupFilter
   onlyInvalid: boolean
   onlyEmpty: boolean
+  onlyHasResults?: boolean
 }
 
 export const DEFAULT_PATTERN_FILTER_STATE: VanityPatternFilterState = {
@@ -30,14 +30,17 @@
   group: 'all',
   onlyInvalid: false,
   onlyEmpty: false,
+  onlyHasResults: false,
 }
 
 export interface IndexedPatternItem {
   pattern: VanityPatternInput
   originalIndex: number
   rowId: string
+  source: VanityPatternSource
   isEmpty: boolean
   error: string | null
+  hasResults: boolean
 }
 
 export interface PatternFilterCounts {
@@ -45,6 +48,7 @@
   matched: number
   invalid: number
   empty: number
+  withResults: number
 }
 
 export interface FilteredPatternListResult {
@@ -60,6 +64,12 @@
   startIndex: number
 }
 
+export interface FilterPatternRowsContext {
+  patternStats?: VanityPerPatternCounters
+  results?: readonly VanityMatchSummaryInput[]
+  groupStatsById?: ReadonlyMap<string, TargetGroupStats>
+}
+
 const matchesPatternSearch = (
   pattern: VanityPatternInput,
   index: number,
@@ -86,20 +96,28 @@
   patterns: readonly VanityPatternInput[],
   targetGroups: readonly VanityTargetGroup[],
   filter: VanityPatternFilterState,
+  context?: FilterPatternRowsContext,
 ): FilteredPatternListResult => {
   const queryLower = filter.search.trim().toLowerCase()
   const groupLabelById = new Map<string, string>(targetGroups.map((g) => [g.id, g.label]))
   const items: IndexedPatternItem[] = []
   const invalidIndices: number[] = []
   let emptyCount = 0
+  let withResultsCount = 0
+  const stats = context?.patternStats ?? {}
+  const results = context?.results ?? []
+  const groupStatsById = context?.groupStatsById
 
   for (let i = 0; i < patterns.length; i += 1) {
     const pattern = patterns[i]
     const rowId = pattern.id || `pat-${i}`
+    const source = resolvePatternSource(pattern)
     const isEmpty = isPatternRowEmpty(pattern)
     const error = getPatternRowError(pattern, i)
+    const hasResults = (stats[rowId]?.hits ?? 0) > 0 || matchHasTargetOrPatternResults(pattern, i, results, groupStatsById)
     if (isEmpty) emptyCount += 1
     if (error) invalidIndices.push(i)
+    if (hasResults) withResultsCount += 1
 
     const mode: VanityPatternMode = pattern.mode ?? 'prefix'
     if (filter.mode !== 'all' && mode !== filter.mode) continue
@@ -107,23 +125,30 @@
     if (filter.group !== 'all' && filter.group !== 'ungrouped' && pattern.targetGroupId !== filter.group) continue
     if (filter.onlyInvalid && !error) continue
     if (filter.onlyEmpty && !isEmpty) continue
+    if (filter.onlyHasResults && !hasResults) continue
     if (!matchesPatternSearch(pattern, i, queryLower, groupLabelById)) continue
 
-    items.push({ pattern, originalIndex: i, rowId, isEmpty, error })
+    items.push({ pattern, originalIndex: i, rowId, source, isEmpty, error, hasResults })
   }
 
   return {
     items,
     invalidIndices,
-    counts: { total: patterns.length, matched: items.length, invalid: invalidIndices.length, empty: emptyCount },
+    counts: {
+      total: patterns.length,
+      matched: items.length,
+      invalid: invalidIndices.length,
+      empty: emptyCount,
+      withResults: withResultsCount,
+    },
   }
 }
 
-export const paginatePatternRows = (
-  items: readonly IndexedPatternItem[],
+export const paginatePatternRows = <T,>(
+  items: readonly T[],
   page: number,
   pageSize: number = PATTERNS_PER_PAGE,
-): PaginatedPatternListResult => {
+): { items: T[]; currentPage: number; totalPages: number; startIndex: number } => {
   const safeSize = Math.max(1, pageSize)
   const totalPages = Math.max(1, Math.ceil(items.length / safeSize))
   const currentPage = Math.max(1, Math.min(page, totalPages))
@@ -137,7 +162,7 @@
 }
 
 export const hasActivePatternFilters = (filter: VanityPatternFilterState): boolean =>
-  Boolean(filter.search.trim()) || filter.mode !== 'all' || filter.group !== 'all' || filter.onlyInvalid || filter.onlyEmpty
+  Boolean(filter.search.trim()) || filter.mode !== 'all' || filter.group !== 'all' || filter.onlyInvalid || filter.onlyEmpty || Boolean(filter.onlyHasResults)
 
 export const isSameCompiledPatternRow = (
   prev: CompiledVanityPattern | undefined,
```

### Newly Created Task 2 Files
- `components/vault/vanity-plan-readonly-row.tsx` (113 lines)
- `components/vault/vanity-found-results-section.tsx` (100 lines)
- `components/vault/vanity-plan-entry-card.tsx` (115 lines)
- `components/vault/vanity-plan-managed-section.tsx` (111 lines)
- `components/vault/vanity-manual-patterns-section.tsx` (139 lines)
- `components/vault/vanity-invalid-patterns-section.tsx` (88 lines)
- `scripts/test-vanity-patterns-ui-renders.tsx` (200 lines)

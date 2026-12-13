// components/vault/vanity-pattern-list.tsx — Collapsible phone-first Patterns tab (Found results, Target Groups, Plan-managed, Manual patterns, Invalid/empty)
'use client'

import React, { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Layers, Plus } from 'lucide-react'
import { VanityFoundResultsSection } from '@/components/vault/vanity-found-results-section'
import { VanityInvalidPatternsSection } from '@/components/vault/vanity-invalid-patterns-section'
import { VanityManualPatternsSection } from '@/components/vault/vanity-manual-patterns-section'
import { VanityPatternErrorBanner } from '@/components/vault/vanity-pattern-error-banner'
import { VanityPatternToolbar } from '@/components/vault/vanity-pattern-toolbar'
import { VanityPlanManagedSection } from '@/components/vault/vanity-plan-managed-section'
import { VanityTargetGroupsBar } from '@/components/vault/vanity-target-groups-bar'
import {
  formatDurationEta, MAX_VANITY_PATTERNS, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
  type CompiledVanityPattern, type VanityPatternInput, type VanityPerPatternCounters, type VanitySearchConfigValidation, type VanityTargetGroup,
} from '@/lib/vanity'
import {
  DEFAULT_PATTERN_FILTER_STATE, filterPatternRows, getPatternRowError,
  hasActivePatternFilters, type VanityPatternFilterState,
} from '@/lib/vanity-pattern-list-helpers'
import {
  computeTargetGroupStats, resolvePatternsViewMode,
  type PatternsViewOverride, type TargetGroupStats, type VanityMatchSummaryInput,
} from '@/lib/vanity-patterns-data'
import {
  getMemoizedCombinedEstimate, isPerformanceModeActive, shouldSkipHeavyRecalcWhileRunning,
} from '@/lib/vanity-perf-mode'
import { findGroupableLabelPrefixes, groupPatternsByLabelPrefix, MAX_TARGET_GROUPS } from '@/lib/vanity-target-groups'
import { assignRowTargetGroup, createNewTargetGroup, ungroupTargetGroup, updateTargetGroupConfig } from '@/lib/vanity-target-ui-actions'

const EMPTY_TARGET_GROUPS: readonly VanityTargetGroup[] = [], EMPTY_STATS: VanityPerPatternCounters = {}, EMPTY_RESULTS: readonly VanityMatchSummaryInput[] = []

export interface VanityPatternListProps {
  patterns: VanityPatternInput[]; targetGroups?: VanityTargetGroup[]
  onChangePattern: (index: number, next: VanityPatternInput) => void; onAddPattern: () => void; onRemovePattern: (index: number) => void
  onUpdateTargetGroups?: (nextPatterns: VanityPatternInput[], nextGroups: VanityTargetGroup[]) => void
  onStartWithPatterns: (nextPatterns: VanityPatternInput[]) => void; onStartCurrent: () => void
  validation: VanitySearchConfigValidation; effectiveSpeed: number; confirmedOver9?: boolean
  onChangeConfirmedOver9?: (confirmed: boolean) => void; patternStats?: VanityPerPatternCounters; disabled: boolean
  results?: readonly VanityMatchSummaryInput[]; isRunning?: boolean
  onEditInPlan?: (sourceAddress?: string) => void; onJumpToResults?: () => void
  defaultViewOverride?: PatternsViewOverride; forceManualExpanded?: boolean; onRowRender?: (index: number) => void
}

const VanityPatternListInner = ({
  patterns, targetGroups, onChangePattern, onAddPattern, onRemovePattern, onUpdateTargetGroups,
  onStartWithPatterns, onStartCurrent, validation, effectiveSpeed, confirmedOver9 = false,
  onChangeConfirmedOver9, patternStats = EMPTY_STATS, disabled, results = EMPTY_RESULTS, isRunning = false,
  onEditInPlan, onJumpToResults, defaultViewOverride = 'auto', forceManualExpanded, onRowRender,
}: VanityPatternListProps): React.ReactElement => {
  const safeGroups = targetGroups ?? EMPTY_TARGET_GROUPS
  const [filter, setFilter] = useState<VanityPatternFilterState>(DEFAULT_PATTERN_FILTER_STATE)
  const [compactRows, setCompactRows] = useState<boolean>(false), [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [viewOverride, setViewOverride] = useState<PatternsViewOverride>(defaultViewOverride)
  const patternsRef = useRef<readonly VanityPatternInput[]>(patterns), groupsRef = useRef<readonly VanityTargetGroup[]>(safeGroups)
  const updateGroupsRef = useRef(onUpdateTargetGroups), startWithPatternsRef = useRef(onStartWithPatterns)
  patternsRef.current = patterns; groupsRef.current = safeGroups; updateGroupsRef.current = onUpdateTargetGroups; startWithPatternsRef.current = onStartWithPatterns

  const handleAssignRowTarget = useCallback((rowIndex: number, selectionValue: string): void => {
    const updater = updateGroupsRef.current; if (!updater) return
    const res = assignRowTargetGroup(patternsRef.current, groupsRef.current, rowIndex, selectionValue)
    updater(res.patterns, res.targetGroups)
  }, [])
  const handleStartSinglePattern = useCallback((pat: VanityPatternInput): void => startWithPatternsRef.current([pat]), [])
  const handleChangeFilter = useCallback((next: VanityPatternFilterState): void => setFilter(next), [])
  const handleToggleCompact = useCallback((): void => setCompactRows((c) => !c), [])
  const handleToggleSelectRow = useCallback((rowId: string): void => {
    setSelectedIds((prev) => { const next = new Set(prev); if (next.has(rowId)) next.delete(rowId); else next.add(rowId); return next })
  }, [])

  const deferredFilter = useDeferredValue(filter)
  const perfMode = isPerformanceModeActive(patterns.length)
  const skipHeavyRecalc = shouldSkipHeavyRecalcWhileRunning(patterns.length, isRunning)
  const stableSpeedRef = useRef<number>(effectiveSpeed)
  if (!skipHeavyRecalc) stableSpeedRef.current = effectiveSpeed
  const listSpeed = skipHeavyRecalc ? stableSpeedRef.current : effectiveSpeed

  const compiledById = useMemo(() => new Map<string, CompiledVanityPattern>(validation.compiledPatterns.map((c) => [c.id, c])), [validation.compiledPatterns])
  const lastGroupStatsRef = useRef<{ patterns: readonly VanityPatternInput[]; groups: readonly VanityTargetGroup[]; stats: TargetGroupStats[] } | null>(null)
  const groupStats = useMemo(() => {
    if (skipHeavyRecalc && lastGroupStatsRef.current && lastGroupStatsRef.current.patterns === patterns && lastGroupStatsRef.current.groups === safeGroups) {
      return lastGroupStatsRef.current.stats
    }
    const next = computeTargetGroupStats({ patterns, targetGroups: safeGroups, compiledById, patternStats, results, isRunning })
    lastGroupStatsRef.current = { patterns, groups: safeGroups, stats: next }
    return next
  }, [skipHeavyRecalc, patterns, safeGroups, compiledById, patternStats, results, isRunning])
  const groupStatsById = useMemo(() => new Map(groupStats.map((g) => [g.groupId, g])), [groupStats])
  const filtered = useMemo(
    () => filterPatternRows(patterns, safeGroups, deferredFilter, { patternStats: skipHeavyRecalc ? EMPTY_STATS : patternStats, results, groupStatsById }),
    [patterns, safeGroups, deferredFilter, skipHeavyRecalc, patternStats, results, groupStatsById]
  )
  const viewRes = useMemo(() => resolvePatternsViewMode(patterns.length, viewOverride), [patterns.length, viewOverride])
  const groupablePrefixes = useMemo(() => findGroupableLabelPrefixes(patterns), [patterns])

  const planItems = useMemo(() => filtered.items.filter((it) => !it.error && !it.isEmpty && it.source === 'plan'), [filtered.items])
  const manualItems = useMemo(() => filtered.items.filter((it) => !it.error && !it.isEmpty && it.source !== 'plan'), [filtered.items])
  const invalidItems = useMemo(() => filtered.items.filter((it) => Boolean(it.error)), [filtered.items])
  const emptyItems = useMemo(() => filtered.items.filter((it) => !it.error && it.isEmpty), [filtered.items])

  const combinedEstimate = useMemo(
    () => getMemoizedCombinedEstimate(validation.valid ? validation.combinedExpectedAttempts : 0, listSpeed, patterns.length),
    [validation.valid, validation.combinedExpectedAttempts, listSpeed, patterns.length]
  )
  const meanSeconds = combinedEstimate.meanSeconds
  const showRedWarning = validation.valid && (validation.exceedsWarningThreshold || meanSeconds > WARN_EXPECTED_SECONDS)
  const firstInvalidIndex = filtered.invalidIndices.length > 0 ? filtered.invalidIndices[0] : null
  const firstInvalidMessage = firstInvalidIndex !== null ? getPatternRowError(patterns[firstInvalidIndex], firstInvalidIndex) : null
  const activeFilters = hasActivePatternFilters(deferredFilter)

  const handleJumpToFirstInvalid = (): void => {
    if (firstInvalidIndex === null) return
    setFilter((prev) => ({ ...prev, onlyInvalid: true }))
    window.setTimeout(() => {
      const el = document.getElementById(`vanity-pattern-row-${firstInvalidIndex}`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const field = el?.querySelector('input[aria-invalid="true"], input[type="text"], select')
      if (field instanceof HTMLElement) field.focus()
    }, 30)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-200 flex flex-wrap items-center gap-2">
          <span>Patterns ({patterns.length}/{MAX_VANITY_PATTERNS}) · View: <strong className="text-sky-300 font-mono">{viewRes.isAuto ? `auto (${viewRes.mode})` : viewRes.mode}</strong></span>
          {perfMode && (
            <span className="px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200 font-mono text-[10px]">
              Performance mode (&gt;100): collapsed rows · 2Hz log{isRunning ? ' · recalc paused' : ''}
            </span>
          )}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {onUpdateTargetGroups && safeGroups.length === 0 && safeGroups.length < MAX_TARGET_GROUPS && (
            <button type="button" disabled={disabled} onClick={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Layers className="w-3.5 h-3.5 text-sky-400" /><span>New Target</span></button>
          )}
          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={onAddPattern} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
        </div>
      </div>

      <VanityFoundResultsSection results={results} patterns={patterns} targetGroups={safeGroups} groupStats={groupStats} onlyHasResults={Boolean(filter.onlyHasResults)} onToggleHasResults={() => setFilter((f) => ({ ...f, onlyHasResults: !f.onlyHasResults }))} onJumpToResults={onJumpToResults} />

      {patterns.length > 0 && <VanityPatternToolbar filter={filter} counts={filtered.counts} targetGroups={safeGroups} compactRows={compactRows} viewOverride={viewOverride} resolvedViewMode={viewRes.mode} disabled={disabled} onChangeFilter={handleChangeFilter} onToggleCompactRows={handleToggleCompact} onChangeViewOverride={setViewOverride} />}
      <VanityPatternErrorBanner invalidCount={filtered.invalidIndices.length} firstInvalidIndex={firstInvalidIndex} firstInvalidMessage={firstInvalidMessage} globalError={!validation.valid && filtered.invalidIndices.length === 0 ? validation.error : null} onJumpToFirstInvalid={handleJumpToFirstInvalid} />

      {onUpdateTargetGroups && (
        <VanityTargetGroupsBar patterns={patterns} targetGroups={safeGroups} summaries={validation.targetGroupSummaries ?? []} groupStats={groupStats} onlyHasResults={Boolean(filter.onlyHasResults)} groupablePrefixCount={groupablePrefixes.length} effectiveSpeed={effectiveSpeed} disabled={disabled} onGroupByLabel={() => { const res = groupPatternsByLabelPrefix(patterns, safeGroups); onUpdateTargetGroups(res.patterns, res.targetGroups) }} onCreateGroup={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} onUpdateGroup={(gid, patch) => { const res = updateTargetGroupConfig(patterns, safeGroups, gid, patch); onUpdateTargetGroups(res.patterns, res.targetGroups) }} onUngroup={(gid) => { const res = ungroupTargetGroup(patterns, safeGroups, gid); onUpdateTargetGroups(res.patterns, res.targetGroups) }} />
      )}

      {patterns.length > 0 && filtered.items.length === 0 && (
        <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
          <span>No patterns match your current search or filter ({patterns.length} total).</span>
          <button type="button" onClick={() => handleChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Reset filters</button>
        </div>
      )}

      <VanityPlanManagedSection items={planItems} viewMode={viewRes.mode} compiledById={compiledById} groupStatsById={groupStatsById} patternStats={patternStats} results={results} effectiveSpeed={listSpeed} compact={compactRows} isRunning={isRunning} perfMode={perfMode} onEditInPlan={onEditInPlan} onRowRender={onRowRender} />
      <VanityManualPatternsSection allPatterns={patterns} manualItems={manualItems} targetGroups={safeGroups} compiledById={compiledById} patternStats={patternStats} selectedIds={selectedIds} compactRows={compactRows} disabled={disabled} effectiveSpeed={listSpeed} confirmedOver9={confirmedOver9} hasActiveFilter={activeFilters} perfMode={perfMode} forceExpanded={forceManualExpanded} onChangeSelection={setSelectedIds} onToggleSelectRow={handleToggleSelectRow} onChangePattern={onChangePattern} onRemovePattern={onRemovePattern} onAddPattern={onAddPattern} onUpdateTargetGroups={onUpdateTargetGroups} onAssignTargetGroup={onUpdateTargetGroups ? handleAssignRowTarget : undefined} onChangeConfirmedOver9={onChangeConfirmedOver9} onStartWithPattern={handleStartSinglePattern} onStartCurrent={onStartCurrent} onRowRender={onRowRender} />
      <VanityInvalidPatternsSection invalidItems={invalidItems} emptyItems={emptyItems} targetGroups={safeGroups} compactRows={compactRows} disabled={disabled} effectiveSpeed={listSpeed} confirmedOver9={confirmedOver9} selectedIds={selectedIds} forceOpen={filter.onlyInvalid || filter.onlyEmpty ? true : undefined} onToggleSelectRow={handleToggleSelectRow} onChangePattern={onChangePattern} onRemovePattern={onRemovePattern} onAssignTargetGroup={onUpdateTargetGroups ? handleAssignRowTarget : undefined} onChangeConfirmedOver9={onChangeConfirmedOver9} onStartWithPattern={handleStartSinglePattern} onStartCurrent={onStartCurrent} onRowRender={onRowRender} />

      {showRedWarning && (
        <div className="flex items-start gap-2.5 p-2.5 text-xs text-rose-200 bg-rose-950/40 border border-rose-500/50 rounded-md">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div><strong className="font-semibold text-rose-300">High Difficulty Warning:</strong> Pattern exceeds {WARN_VANITY_HEX_LENGTH} effective hex characters ({validation.maxHexChars.toFixed(2)}) or 10 hours expected time ({formatDurationEta(meanSeconds)} mean).</div>
        </div>
      )}
    </div>
  )
}

export const VanityPatternList = React.memo(VanityPatternListInner)

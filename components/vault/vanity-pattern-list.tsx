// components/vault/vanity-pattern-list.tsx — Searchable, filterable, 25/page paginated pattern rows list with bulk tools and single error banner
'use client'

import React, { useCallback, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Layers, Plus } from 'lucide-react'
import { VanityPatternBulkSection } from '@/components/vault/vanity-pattern-bulk-section'
import { VanityPatternErrorBanner } from '@/components/vault/vanity-pattern-error-banner'
import { VanityPatternPagination } from '@/components/vault/vanity-pattern-pagination'
import { VanityPatternRow } from '@/components/vault/vanity-pattern-row'
import { VanityPatternToolbar } from '@/components/vault/vanity-pattern-toolbar'
import { VanityTargetGroupsBar } from '@/components/vault/vanity-target-groups-bar'
import {
  formatDurationEta, MAX_VANITY_PATTERNS, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
  type CompiledVanityPattern, type VanityPatternInput, type VanityPerPatternCounters, type VanitySearchConfigValidation, type VanityTargetGroup,
} from '@/lib/vanity'
import {
  DEFAULT_PATTERN_FILTER_STATE, EMPTY_PATTERN_STAT, filterPatternRows, getPatternRowError,
  paginatePatternRows, PATTERNS_PER_PAGE, type VanityPatternFilterState,
} from '@/lib/vanity-pattern-list-helpers'
import { findGroupableLabelPrefixes, groupPatternsByLabelPrefix, MAX_TARGET_GROUPS } from '@/lib/vanity-target-groups'
import { assignRowTargetGroup, createNewTargetGroup, ungroupTargetGroup, updateTargetGroupConfig } from '@/lib/vanity-target-ui-actions'

const EMPTY_TARGET_GROUPS: readonly VanityTargetGroup[] = [], EMPTY_STATS: VanityPerPatternCounters = {}

export interface VanityPatternListProps {
  patterns: VanityPatternInput[]; targetGroups?: VanityTargetGroup[]
  onChangePattern: (index: number, next: VanityPatternInput) => void; onAddPattern: () => void; onRemovePattern: (index: number) => void
  onUpdateTargetGroups?: (nextPatterns: VanityPatternInput[], nextGroups: VanityTargetGroup[]) => void
  onStartWithPatterns: (nextPatterns: VanityPatternInput[]) => void; onStartCurrent: () => void
  validation: VanitySearchConfigValidation; effectiveSpeed: number; confirmedOver9?: boolean
  onChangeConfirmedOver9?: (confirmed: boolean) => void; patternStats?: VanityPerPatternCounters; disabled: boolean
  onRowRender?: (index: number) => void
}

const VanityPatternListInner = ({
  patterns, targetGroups, onChangePattern, onAddPattern, onRemovePattern, onUpdateTargetGroups,
  onStartWithPatterns, onStartCurrent, validation, effectiveSpeed, confirmedOver9 = false,
  onChangeConfirmedOver9, patternStats = EMPTY_STATS, disabled, onRowRender,
}: VanityPatternListProps): React.ReactElement => {
  const safeGroups = targetGroups ?? EMPTY_TARGET_GROUPS
  const [page, setPage] = useState<number>(1), [filter, setFilter] = useState<VanityPatternFilterState>(DEFAULT_PATTERN_FILTER_STATE)
  const [compactRows, setCompactRows] = useState<boolean>(false), [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const patternsRef = useRef<readonly VanityPatternInput[]>(patterns), groupsRef = useRef<readonly VanityTargetGroup[]>(safeGroups)
  const updateGroupsRef = useRef(onUpdateTargetGroups), startWithPatternsRef = useRef(onStartWithPatterns)
  patternsRef.current = patterns; groupsRef.current = safeGroups
  updateGroupsRef.current = onUpdateTargetGroups; startWithPatternsRef.current = onStartWithPatterns

  const handleAssignRowTarget = useCallback((rowIndex: number, selectionValue: string): void => {
    const updater = updateGroupsRef.current; if (!updater) return
    const res = assignRowTargetGroup(patternsRef.current, groupsRef.current, rowIndex, selectionValue)
    updater(res.patterns, res.targetGroups)
  }, [])
  const handleStartSinglePattern = useCallback((pat: VanityPatternInput): void => startWithPatternsRef.current([pat]), [])
  const handleChangeFilter = useCallback((next: VanityPatternFilterState): void => { setFilter(next); setPage(1) }, [])
  const handleToggleCompact = useCallback((): void => setCompactRows((c) => !c), [])
  const handleToggleSelectRow = useCallback((rowId: string): void => {
    setSelectedIds((prev) => { const next = new Set(prev); if (next.has(rowId)) next.delete(rowId); else next.add(rowId); return next })
  }, [])

  const filtered = useMemo(() => filterPatternRows(patterns, safeGroups, filter), [patterns, safeGroups, filter])
  const pageData = useMemo(() => paginatePatternRows(filtered.items, page, PATTERNS_PER_PAGE), [filtered.items, page])
  const compiledById = useMemo(() => new Map<string, CompiledVanityPattern>(validation.compiledPatterns.map((c) => [c.id, c])), [validation.compiledPatterns])
  const groupablePrefixes = useMemo(() => findGroupableLabelPrefixes(patterns), [patterns])
  const validRowIds = useMemo(() => new Set(patterns.map((p, i) => p.id || `pat-${i}`)), [patterns])
  const selectedCount = useMemo(() => Array.from(selectedIds).filter((id) => validRowIds.has(id)).length, [selectedIds, validRowIds])
  const allFilteredSelected = filtered.items.length > 0 && filtered.items.every((it) => selectedIds.has(it.rowId))
  const meanSeconds = validation.valid ? validation.combinedExpectedAttempts / Math.max(1, effectiveSpeed) : 0
  const showRedWarning = validation.valid && (validation.exceedsWarningThreshold || meanSeconds > WARN_EXPECTED_SECONDS)
  const firstInvalidIndex = filtered.invalidIndices.length > 0 ? filtered.invalidIndices[0] : null
  const firstInvalidMessage = firstInvalidIndex !== null ? getPatternRowError(patterns[firstInvalidIndex], firstInvalidIndex) : null

  const handleAddAndReveal = (): void => {
    setFilter(DEFAULT_PATTERN_FILTER_STATE); setPage(Math.max(1, Math.ceil((patterns.length + 1) / PATTERNS_PER_PAGE))); onAddPattern()
  }
  const handleJumpToFirstInvalid = (): void => {
    if (firstInvalidIndex === null) return
    const posInFiltered = filtered.items.findIndex((it) => it.originalIndex === firstInvalidIndex)
    if (posInFiltered >= 0) setPage(Math.floor(posInFiltered / PATTERNS_PER_PAGE) + 1)
    else { setFilter(DEFAULT_PATTERN_FILTER_STATE); setPage(Math.floor(firstInvalidIndex / PATTERNS_PER_PAGE) + 1) }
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
        <div>
          <span className="text-xs font-medium text-slate-200">Patterns ({patterns.length}/{MAX_VANITY_PATTERNS}) — {safeGroups.length > 0 ? 'Target Groups + OR' : 'OR logic'}</span>
          <span className="text-[11px] text-slate-400 ml-2 hidden sm:inline">Assign rows to a Target Group to require ALL / Min-K rules together.</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onUpdateTargetGroups && safeGroups.length === 0 && safeGroups.length < MAX_TARGET_GROUPS && (
            <button type="button" disabled={disabled} onClick={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Layers className="w-3.5 h-3.5 text-sky-400" /><span>New Target</span></button>
          )}
          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={handleAddAndReveal} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
        </div>
      </div>

      {onUpdateTargetGroups && (
        <>
          <VanityTargetGroupsBar patterns={patterns} targetGroups={safeGroups} summaries={validation.targetGroupSummaries ?? []} groupablePrefixCount={groupablePrefixes.length} effectiveSpeed={effectiveSpeed} disabled={disabled} onGroupByLabel={() => { const res = groupPatternsByLabelPrefix(patterns, safeGroups); onUpdateTargetGroups(res.patterns, res.targetGroups) }} onCreateGroup={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} onUpdateGroup={(gid, patch) => { const res = updateTargetGroupConfig(patterns, safeGroups, gid, patch); onUpdateTargetGroups(res.patterns, res.targetGroups) }} onUngroup={(gid) => { const res = ungroupTargetGroup(patterns, safeGroups, gid); onUpdateTargetGroups(res.patterns, res.targetGroups) }} />
          <VanityPatternBulkSection patterns={patterns} filteredItems={filtered.items} targetGroups={safeGroups} selectedIds={selectedIds} selectedCount={selectedCount} allFilteredSelected={allFilteredSelected} disabled={disabled} onChangeSelection={setSelectedIds} onUpdateTargetGroups={onUpdateTargetGroups} onChangePage={setPage} />
        </>
      )}

      {patterns.length > 0 && <VanityPatternToolbar filter={filter} counts={filtered.counts} targetGroups={safeGroups} compactRows={compactRows} disabled={disabled} onChangeFilter={handleChangeFilter} onToggleCompactRows={handleToggleCompact} />}
      <VanityPatternErrorBanner invalidCount={filtered.invalidIndices.length} firstInvalidIndex={firstInvalidIndex} firstInvalidMessage={firstInvalidMessage} globalError={!validation.valid && filtered.invalidIndices.length === 0 ? validation.error : null} onJumpToFirstInvalid={handleJumpToFirstInvalid} />

      <div className="space-y-2">
        {patterns.length === 0 ? (
          <div className="p-3 rounded-lg border border-dashed border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>No pattern rows configured. Add a row, use Bulk Paste, or apply from Address plan above.</span>
            <button type="button" disabled={disabled} onClick={onAddPattern} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
          </div>
        ) : filtered.items.length === 0 ? (
          <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
            <span>No patterns match your current search or filter ({patterns.length} total).</span>
            <button type="button" onClick={() => handleChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Reset filters</button>
          </div>
        ) : pageData.items.map((item) => (
          <VanityPatternRow
            key={item.rowId} rowId={item.rowId} index={item.originalIndex} pattern={item.pattern} compiled={compiledById.get(item.rowId)}
            pStat={patternStats[item.rowId] ?? EMPTY_PATTERN_STAT} canRemove={true} disabled={disabled}
            effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver9} compact={compactRows} selected={selectedIds.has(item.rowId)} targetGroups={safeGroups}
            onAssignTargetGroup={onUpdateTargetGroups ? handleAssignRowTarget : undefined}
            onChangeConfirmedOver9={onChangeConfirmedOver9} onChangePattern={onChangePattern} onRemovePattern={onRemovePattern}
            onStartWithPattern={handleStartSinglePattern} onStartCurrent={onStartCurrent} onToggleSelect={handleToggleSelectRow} onRowRender={onRowRender}
          />
        ))}
        <VanityPatternPagination currentPage={pageData.currentPage} totalPages={pageData.totalPages} startIndex={pageData.startIndex} visibleCount={pageData.items.length} filteredCount={filtered.items.length} onPageChange={setPage} />
      </div>

      {showRedWarning && (
        <div className="flex items-start gap-2.5 p-2.5 text-xs text-rose-200 bg-rose-950/40 border border-rose-500/50 rounded-md">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div><strong className="font-semibold text-rose-300">High Difficulty Warning:</strong> Pattern exceeds {WARN_VANITY_HEX_LENGTH} effective hex characters ({validation.maxHexChars.toFixed(2)}) or 10 hours expected time ({formatDurationEta(meanSeconds)} mean).{validation.nearImpossibleWarnings && validation.nearImpossibleWarnings.length > 0 && <div className="mt-1 text-amber-200">{validation.nearImpossibleWarnings.join(' · ')}</div>}</div>
        </div>
      )}
    </div>
  )
}

export const VanityPatternList = React.memo(VanityPatternListInner)

// components/vault/vanity-manual-patterns-section.tsx — Collapsible Manual patterns section (collapses when many, stays editable + supports Bulk tools & 25/page pagination)
'use client'

import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Edit3, Plus } from 'lucide-react'
import { VanityPatternBulkSection } from '@/components/vault/vanity-pattern-bulk-section'
import { VanityPatternPagination } from '@/components/vault/vanity-pattern-pagination'
import { VanityPatternRow } from '@/components/vault/vanity-pattern-row'
import { EMPTY_PATTERN_STAT, paginatePatternRows, PATTERNS_PER_PAGE, type IndexedPatternItem } from '@/lib/vanity-pattern-list-helpers'
import { PATTERNS_AUTO_FULL_MAX } from '@/lib/vanity-patterns-data'
import type { CompiledVanityPattern, VanityPatternInput, VanityPerPatternCounters, VanityTargetGroup } from '@/lib/vanity-rules'

export interface VanityManualPatternsSectionProps {
  allPatterns: readonly VanityPatternInput[]
  manualItems: readonly IndexedPatternItem[]
  targetGroups: readonly VanityTargetGroup[]
  compiledById: ReadonlyMap<string, CompiledVanityPattern>
  patternStats: VanityPerPatternCounters
  selectedIds: Set<string>
  compactRows: boolean
  disabled: boolean
  effectiveSpeed: number
  confirmedOver9: boolean
  hasActiveFilter: boolean
  perfMode?: boolean
  forceExpanded?: boolean
  onChangeSelection: (next: Set<string>) => void
  onToggleSelectRow: (rowId: string) => void
  onChangePattern: (index: number, next: VanityPatternInput) => void
  onRemovePattern: (index: number) => void
  onAddPattern: () => void
  onUpdateTargetGroups?: (nextPatterns: VanityPatternInput[], nextGroups: VanityTargetGroup[]) => void
  onAssignTargetGroup?: (index: number, selectionValue: string) => void
  onChangeConfirmedOver9?: (confirmed: boolean) => void
  onStartWithPattern: (pat: VanityPatternInput) => void
  onStartCurrent: () => void
  onRowRender?: (index: number) => void
}

export const VanityManualPatternsSection = ({
  allPatterns, manualItems, targetGroups, compiledById, patternStats, selectedIds,
  compactRows, disabled, effectiveSpeed, confirmedOver9, hasActiveFilter, perfMode = false, forceExpanded,
  onChangeSelection, onToggleSelectRow, onChangePattern, onRemovePattern, onAddPattern,
  onUpdateTargetGroups, onAssignTargetGroup, onChangeConfirmedOver9, onStartWithPattern, onStartCurrent, onRowRender,
}: VanityManualPatternsSectionProps): React.ReactElement => {
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null)
  const [page, setPage] = useState<number>(1)

  const autoCollapsed = perfMode || (manualItems.length > PATTERNS_AUTO_FULL_MAX && !hasActiveFilter)
  const isExpanded = forceExpanded !== undefined ? forceExpanded : (userExpanded !== null ? userExpanded : !autoCollapsed)
  const pageData = useMemo(() => paginatePatternRows(manualItems, page, PATTERNS_PER_PAGE), [manualItems, page])
  const selectedCount = useMemo(() => manualItems.filter((it) => selectedIds.has(it.rowId)).length, [manualItems, selectedIds])
  const allFilteredSelected = manualItems.length > 0 && selectedCount === manualItems.length

  return (
    <section aria-label="Manual patterns" className="rounded-lg border border-slate-800 bg-slate-950/85 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setUserExpanded((prev) => (prev === null ? !isExpanded : !prev))}
          className="inline-flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-left cursor-pointer group"
        >
          {isExpanded ? <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
          <Edit3 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-semibold text-slate-100 group-hover:text-sky-300 transition-colors">Manual patterns</span>
          <span className="px-1.5 py-0.5 rounded font-mono text-[11px] tabular-nums border border-slate-800 bg-slate-900 text-slate-300">
            {manualItems.length}
          </span>
          {!isExpanded && manualItems.length > 0 && (
            <span className="text-[11px] font-mono text-slate-400">Collapsed ({manualItems.length} rows) · Tap to edit</span>
          )}
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => { setUserExpanded(true); onAddPattern() }}
          className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /><span>Add Manual</span>
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-2.5">
          {onUpdateTargetGroups && (
            <VanityPatternBulkSection
              patterns={allPatterns}
              filteredItems={manualItems}
              targetGroups={targetGroups}
              selectedIds={selectedIds}
              selectedCount={selectedCount}
              allFilteredSelected={allFilteredSelected}
              disabled={disabled}
              onChangeSelection={onChangeSelection}
              onUpdateTargetGroups={onUpdateTargetGroups}
              onChangePage={setPage}
            />
          )}

          {manualItems.length === 0 ? (
            <p className="text-xs font-mono text-slate-400 py-1">
              No manual patterns match. Click Add Manual or Bulk Paste to create editable rules.
            </p>
          ) : (
            <div className="space-y-2">
              {pageData.items.map((item) => (
                <VanityPatternRow
                  key={item.rowId}
                  rowId={item.rowId}
                  index={item.originalIndex}
                  pattern={item.pattern}
                  compiled={compiledById.get(item.rowId)}
                  pStat={patternStats[item.rowId] ?? EMPTY_PATTERN_STAT}
                  canRemove={true}
                  disabled={disabled}
                  effectiveSpeed={effectiveSpeed}
                  confirmedOver9={confirmedOver9}
                  compact={compactRows}
                  selected={selectedIds.has(item.rowId)}
                  targetGroups={targetGroups}
                  onAssignTargetGroup={onAssignTargetGroup}
                  onChangeConfirmedOver9={onChangeConfirmedOver9}
                  onChangePattern={onChangePattern}
                  onRemovePattern={onRemovePattern}
                  onStartWithPattern={onStartWithPattern}
                  onStartCurrent={onStartCurrent}
                  onToggleSelect={onToggleSelectRow}
                  onRowRender={onRowRender}
                />
              ))}
              <VanityPatternPagination currentPage={pageData.currentPage} totalPages={pageData.totalPages} startIndex={pageData.startIndex} visibleCount={pageData.items.length} filteredCount={manualItems.length} onPageChange={setPage} />
            </div>
          )}
        </div>
      )}
    </section>
  )
}

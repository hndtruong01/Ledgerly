// components/vault/vanity-invalid-patterns-section.tsx — Collapsible section isolating invalid and empty Vanity pattern rows for quick cleanup
'use client'

import React, { useMemo, useState } from 'react'
import { AlertCircle, ChevronDown, ChevronRight } from 'lucide-react'
import { VanityPatternPagination } from '@/components/vault/vanity-pattern-pagination'
import { VanityPatternRow } from '@/components/vault/vanity-pattern-row'
import { EMPTY_PATTERN_STAT, paginatePatternRows, PATTERNS_PER_PAGE, type IndexedPatternItem } from '@/lib/vanity-pattern-list-helpers'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'

export interface VanityInvalidPatternsSectionProps {
  invalidItems: readonly IndexedPatternItem[]
  emptyItems: readonly IndexedPatternItem[]
  targetGroups: readonly VanityTargetGroup[]
  compactRows: boolean
  disabled: boolean
  effectiveSpeed: number
  confirmedOver9: boolean
  selectedIds: ReadonlySet<string>
  forceOpen?: boolean
  onToggleSelectRow: (rowId: string) => void
  onChangePattern: (index: number, next: VanityPatternInput) => void
  onRemovePattern: (index: number) => void
  onAssignTargetGroup?: (index: number, selectionValue: string) => void
  onChangeConfirmedOver9?: (confirmed: boolean) => void
  onStartWithPattern: (pat: VanityPatternInput) => void
  onStartCurrent: () => void
  onRowRender?: (index: number) => void
}

export const VanityInvalidPatternsSection = ({
  invalidItems, emptyItems, targetGroups, compactRows, disabled, effectiveSpeed,
  confirmedOver9, selectedIds, forceOpen, onToggleSelectRow, onChangePattern, onRemovePattern,
  onAssignTargetGroup, onChangeConfirmedOver9, onStartWithPattern, onStartCurrent, onRowRender,
}: VanityInvalidPatternsSectionProps): React.ReactElement | null => {
  const combined = useMemo(() => [...invalidItems, ...emptyItems], [invalidItems, emptyItems])
  const [userOpen, setUserOpen] = useState<boolean | null>(null)
  const [page, setPage] = useState<number>(1)

  if (combined.length === 0) return null

  const isExpanded = forceOpen ?? (userOpen !== null ? userOpen : invalidItems.length > 0 || emptyItems.length <= 10)
  const pageData = paginatePatternRows(combined, page, PATTERNS_PER_PAGE)

  return (
    <section aria-label="Invalid and empty patterns" className={`rounded-lg border p-3 space-y-2.5 ${invalidItems.length > 0 ? 'border-rose-500/40 bg-rose-950/15' : 'border-amber-500/30 bg-slate-950/85'}`}>
      <button type="button" aria-expanded={isExpanded} onClick={() => setUserOpen((prev) => (prev === null ? !isExpanded : !prev))} className="flex flex-wrap items-center justify-between gap-2 min-h-[44px] sm:min-h-0 w-full text-xs text-left cursor-pointer group">
        <span className="inline-flex flex-wrap items-center gap-2">
          {isExpanded ? <ChevronDown className="w-3.5 h-3.5 text-rose-400 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
          <AlertCircle className={`w-3.5 h-3.5 shrink-0 ${invalidItems.length > 0 ? 'text-rose-400' : 'text-amber-400'}`} />
          <span className="font-semibold text-slate-100 group-hover:text-rose-200 transition-colors">Invalid and empty</span>
          {invalidItems.length > 0 && <span className="px-1.5 py-0.5 rounded font-mono text-[11px] bg-rose-950/70 border border-rose-500/40 text-rose-200 tabular-nums">{invalidItems.length} invalid</span>}
          {emptyItems.length > 0 && <span className="px-1.5 py-0.5 rounded font-mono text-[11px] bg-amber-950/60 border border-amber-500/40 text-amber-200 tabular-nums">{emptyItems.length} empty</span>}
        </span>
      </button>

      {isExpanded && (
        <div className="space-y-2">
          {pageData.items.map((item) => (
            <VanityPatternRow
              key={item.rowId}
              rowId={item.rowId}
              index={item.originalIndex}
              pattern={item.pattern}
              pStat={EMPTY_PATTERN_STAT}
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
          <VanityPatternPagination currentPage={pageData.currentPage} totalPages={pageData.totalPages} startIndex={pageData.startIndex} visibleCount={pageData.items.length} filteredCount={combined.length} onPageChange={setPage} />
        </div>
      )}
    </section>
  )
}

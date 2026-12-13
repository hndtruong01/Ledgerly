// components/vault/vanity-plan-managed-section.tsx — Collapsible Plan-managed section showing summary entry cards or read-only rows with pagination
'use client'

import React, { useMemo, useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight, Lock } from 'lucide-react'
import { VanityPatternPagination } from '@/components/vault/vanity-pattern-pagination'
import { VanityPlanEntryCard } from '@/components/vault/vanity-plan-entry-card'
import { VanityPlanReadonlyRow } from '@/components/vault/vanity-plan-readonly-row'
import { EMPTY_PATTERN_STAT, paginatePatternRows, PATTERNS_PER_PAGE, type IndexedPatternItem } from '@/lib/vanity-pattern-list-helpers'
import { buildPlanEntrySummaries, type ResolvedPatternsViewMode, type TargetGroupStats, type VanityMatchSummaryInput } from '@/lib/vanity-patterns-data'
import type { CompiledVanityPattern, VanityPerPatternCounters } from '@/lib/vanity-rules'

export interface VanityPlanManagedSectionProps {
  items: readonly IndexedPatternItem[]
  viewMode: ResolvedPatternsViewMode
  compiledById: ReadonlyMap<string, CompiledVanityPattern>
  groupStatsById: ReadonlyMap<string, TargetGroupStats>
  patternStats: VanityPerPatternCounters
  results: readonly VanityMatchSummaryInput[]
  effectiveSpeed: number
  compact?: boolean
  isRunning?: boolean
  perfMode?: boolean
  onEditInPlan?: (sourceAddress?: string) => void
  onRowRender?: (index: number) => void
}

export const VanityPlanManagedSection = ({
  items, viewMode, compiledById, groupStatsById, patternStats, results,
  effectiveSpeed, compact = false, isRunning = false, perfMode = false, onEditInPlan, onRowRender,
}: VanityPlanManagedSectionProps): React.ReactElement | null => {
  const [userCollapsed, setUserCollapsed] = useState<boolean | null>(null)
  const [page, setPage] = useState<number>(1)
  const isCollapsed = userCollapsed !== null ? userCollapsed : perfMode

  const taggedItems = useMemo(() => items.map((it) => ({
    pattern: it.pattern, originalIndex: it.originalIndex, rowId: it.rowId, source: it.source,
    sourceAddress: it.pattern.sourceAddress?.trim() || null, targetGroupId: it.pattern.targetGroupId?.trim() || null,
    targetGroupLabel: it.pattern.targetGroupLabel?.trim() || null, isEmpty: it.isEmpty, error: it.error, isInvalid: Boolean(it.error),
  })), [items])

  const entrySummaries = useMemo(
    () => buildPlanEntrySummaries({ taggedPatterns: taggedItems, groupStatsById, compiledById, patternStats, results, effectiveSpeed, isRunning }),
    [taggedItems, groupStatsById, compiledById, patternStats, results, effectiveSpeed, isRunning]
  )

  const cardPage = useMemo(() => paginatePatternRows(entrySummaries, page, PATTERNS_PER_PAGE), [entrySummaries, page])
  const rowPage = useMemo(() => paginatePatternRows(items, page, PATTERNS_PER_PAGE), [items, page])

  if (items.length === 0) return null

  return (
    <section aria-label="Plan-managed patterns" className="rounded-lg border border-sky-500/30 bg-slate-950/85 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" aria-expanded={!isCollapsed} onClick={() => setUserCollapsed((prev) => (prev === null ? !isCollapsed : !prev))} className="inline-flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-left cursor-pointer group">
          {isCollapsed ? <ChevronRight className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
          <Lock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-semibold text-slate-100 group-hover:text-sky-300 transition-colors">Plan-managed</span>
          <span className="px-1.5 py-0.5 rounded font-mono text-[11px] tabular-nums border border-sky-500/40 bg-sky-950/60 text-sky-200">
            {items.length} pattern{items.length === 1 ? '' : 's'} · {entrySummaries.length} address{entrySummaries.length === 1 ? '' : 'es'}
          </span>
          {isCollapsed && (
            <span className="text-[11px] font-mono text-slate-400">Collapsed · Tap to expand</span>
          )}
        </button>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-slate-400 font-mono">Read-only · bulk actions stay in Address plan</span>
          {onEditInPlan && (
            <button type="button" onClick={() => onEditInPlan()} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 font-medium cursor-pointer whitespace-nowrap">
              <span>Edit in plan</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {!isCollapsed && (
        viewMode === 'summary' ? (
          <div className="space-y-2">
            {cardPage.items.map((sum) => (
              <VanityPlanEntryCard
                key={sum.sourceAddress}
                summary={sum}
                compiledById={compiledById}
                patternStats={patternStats}
                effectiveSpeed={effectiveSpeed}
                compact={compact}
                onEditInPlan={onEditInPlan}
                onRowRender={onRowRender}
              />
            ))}
            <VanityPatternPagination currentPage={cardPage.currentPage} totalPages={cardPage.totalPages} startIndex={cardPage.startIndex} visibleCount={cardPage.items.length} filteredCount={entrySummaries.length} onPageChange={setPage} />
          </div>
        ) : (
          <div className="space-y-2">
            {rowPage.items.map((item) => (
              <VanityPlanReadonlyRow
                key={item.rowId}
                index={item.originalIndex}
                pattern={item.pattern}
                compiled={compiledById.get(item.rowId)}
                pStat={patternStats[item.rowId] ?? EMPTY_PATTERN_STAT}
                effectiveSpeed={effectiveSpeed}
                compact={compact}
                onEditInPlan={onEditInPlan}
                onRowRender={onRowRender}
              />
            ))}
            <VanityPatternPagination currentPage={rowPage.currentPage} totalPages={rowPage.totalPages} startIndex={rowPage.startIndex} visibleCount={rowPage.items.length} filteredCount={items.length} onPageChange={setPage} />
          </div>
        )
      )}
    </section>
  )
}

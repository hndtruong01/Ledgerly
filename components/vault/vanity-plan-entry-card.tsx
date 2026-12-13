// components/vault/vanity-plan-entry-card.tsx — Compact memoized Address Plan entry card in summary mode (tapping expands read-only rows + Edit in plan link)
'use client'

import React, { useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight } from 'lucide-react'
import { VanityPlanReadonlyRow } from '@/components/vault/vanity-plan-readonly-row'
import { EMPTY_PATTERN_STAT } from '@/lib/vanity-pattern-list-helpers'
import type { PlanEntrySummary, TargetGroupStatus } from '@/lib/vanity-patterns-data'
import type { CompiledVanityPattern, VanityPerPatternCounters } from '@/lib/vanity-rules'

export interface VanityPlanEntryCardProps {
  summary: PlanEntrySummary
  compiledById: ReadonlyMap<string, CompiledVanityPattern>
  patternStats: VanityPerPatternCounters
  effectiveSpeed: number
  compact?: boolean
  onEditInPlan?: (sourceAddress?: string) => void
  onRowRender?: (index: number) => void
}

const STATUS_BADGE_STYLE: Record<TargetGroupStatus, string> = {
  searching: 'border-sky-500/50 bg-sky-950/60 text-sky-200',
  done: 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300',
  idle: 'border-slate-700 bg-slate-900 text-slate-300',
}

const STATUS_LABEL: Record<TargetGroupStatus, string> = {
  searching: 'Searching',
  done: 'Done',
  idle: 'Idle',
}

const VanityPlanEntryCardInner = ({
  summary, compiledById, patternStats, effectiveSpeed, compact = false, onEditInPlan, onRowRender,
}: VanityPlanEntryCardProps): React.ReactElement => {
  const [expanded, setExpanded] = useState<boolean>(false)
  const pct = Math.round(summary.progress * 100)

  return (
    <div data-plan-entry={summary.sourceAddress} className="rounded-lg border border-slate-800 bg-slate-950/85 overflow-hidden">
      <div className="p-2.5 sm:px-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
          className="flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 text-left min-w-0 flex-1 cursor-pointer group"
        >
          {expanded ? <ChevronDown className="w-4 h-4 text-sky-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-sky-400 shrink-0" />}
          <span className="font-mono text-xs font-semibold text-slate-100 group-hover:text-sky-200 truncate max-w-[160px]">
            {summary.label}
          </span>
          {summary.label !== summary.sourceShort && (
            <span className="font-mono text-[11px] text-slate-400 shrink-0">{summary.sourceShort}</span>
          )}
          <div className="flex flex-wrap items-center gap-1">
            {summary.enabledKinds.map((kind) => (
              <span key={kind} className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[10px] text-sky-300">
                {kind}
              </span>
            ))}
          </div>
        </button>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 font-mono text-[11px] tabular-nums shrink-0">
          <span className="text-slate-400">{summary.patternCount} rule{summary.patternCount === 1 ? '' : 's'}</span>
          <span className="text-amber-300" title="Estimated difficulty ETA">{summary.difficultyLabel}</span>
          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${STATUS_BADGE_STYLE[summary.status]}`}>
            {STATUS_LABEL[summary.status]}
          </span>
          <span className={`px-1.5 py-0.5 rounded border ${summary.hits >= summary.target ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300 font-semibold' : 'border-slate-800 bg-slate-900 text-slate-300'}`}>
            {summary.hits}/{summary.target} ({pct}%)
          </span>
          {onEditInPlan && (
            <button
              type="button"
              onClick={() => onEditInPlan(summary.sourceAddress)}
              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer whitespace-nowrap"
            >
              <span>Edit in plan</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="px-2.5 pb-2.5 pt-1.5 border-t border-slate-800/80 bg-slate-900/35 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
            <span>Read-only plan rules · edit selections or run bulk actions inside Address plan above.</span>
            {onEditInPlan && (
              <button type="button" onClick={() => onEditInPlan(summary.sourceAddress)} className="inline-flex items-center min-h-[44px] sm:min-h-0 text-sky-300 hover:text-sky-200 underline cursor-pointer">
                Edit in plan
              </button>
            )}
          </div>
          {summary.items.map((item) => (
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
        </div>
      )}
    </div>
  )
}

export const VanityPlanEntryCard = React.memo(VanityPlanEntryCardInner)

// components/vault/vanity-plan-readonly-row.tsx — Read-only Plan-managed pattern row displaying pattern summary, feasibility, hits, and "Edit in plan" link
'use client'

import React, { useMemo } from 'react'
import { ArrowUpRight, Lock } from 'lucide-react'
import { computePatternPositionCount, feasibilityForPattern } from '@/lib/vanity-positions'
import {
  formatDurationEta, type CompiledVanityPattern, type VanityPatternCounter, type VanityPatternInput,
} from '@/lib/vanity-rules'
import { isSameCompiledPatternRow } from '@/lib/vanity-pattern-list-helpers'

export interface VanityPlanReadonlyRowProps {
  index: number
  pattern: VanityPatternInput
  compiled?: CompiledVanityPattern
  pStat: VanityPatternCounter
  effectiveSpeed: number
  compact?: boolean
  onEditInPlan?: (sourceAddress?: string) => void
  onRowRender?: (index: number) => void
}

const formatRulePreview = (pattern: VanityPatternInput): string => {
  const mode = pattern.mode ?? 'prefix'
  if (mode === 'prefix') return `0x${pattern.prefix}…`
  if (mode === 'suffix') return `…${pattern.suffix}`
  if (mode === 'both') return `0x${pattern.prefix}…${pattern.suffix}`
  if (mode === 'fixed-positions') return `pos:${pattern.prefix}`
  if (mode === 'contains') return `*${pattern.prefix}*`
  return pattern.label || mode
}

const VanityPlanReadonlyRowInner = ({
  index, pattern, compiled, pStat, effectiveSpeed, compact = false, onEditInPlan, onRowRender,
}: VanityPlanReadonlyRowProps): React.ReactElement => {
  onRowRender?.(index)
  const posCount = useMemo(() => computePatternPositionCount(pattern, compiled), [pattern, compiled])
  const feas = useMemo(
    () => (compiled ? feasibilityForPattern({ probability: compiled.probability, positionCount: posCount, speed: effectiveSpeed, confirmed: false }) : null),
    [compiled, posCount, effectiveSpeed]
  )
  const targetCount = pattern.targetMatches ?? 1
  const metGoal = pStat.hits >= targetCount
  const etaText = feas ? feas.formattedTime : compiled ? formatDurationEta(compiled.oddsOneIn / Math.max(1, effectiveSpeed)) : '—'
  const dotColor = feas?.band === 'green' ? 'bg-emerald-400' : feas?.band === 'yellow' ? 'bg-amber-400' : 'bg-rose-400'

  return (
    <div
      id={`vanity-pattern-row-${index}`}
      data-pattern-index={index}
      data-plan-readonly="true"
      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md border border-slate-800/90 bg-slate-950/75 ${compact ? 'px-2.5 py-1.5' : 'p-2.5'} ${pattern.disabled ? 'opacity-60' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-xs">
        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 bg-slate-900 border border-slate-800 px-1.5 py-0.5 rounded shrink-0">
          <Lock className="w-2.5 h-2.5 text-sky-400" />
          <span>#{index + 1}</span>
        </span>
        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-sky-300 shrink-0">
          {pattern.patternKind ?? pattern.mode ?? 'prefix'}
        </span>
        <code className="font-mono text-xs text-slate-100 truncate max-w-[200px]" title={formatRulePreview(pattern)}>
          {formatRulePreview(pattern)}
        </code>
        {pattern.label?.trim() && <span className="text-[11px] font-mono text-slate-400 truncate max-w-[160px]">#{pattern.label.trim()}</span>}
        {pattern.targetGroupLabel && (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-950/40 text-sky-200 truncate max-w-[140px]">
            {pattern.targetGroupLabel}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums shrink-0">
        {compiled && (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-slate-800 bg-slate-900 text-slate-300">
            {feas && <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />}
            <span>~{etaText}</span>
          </span>
        )}
        <span className="px-2 py-0.5 rounded border border-slate-800 bg-slate-900 text-slate-300">
          <span className={metGoal ? 'text-emerald-400 font-semibold' : 'text-sky-300'}>
            {pStat.hits}/{targetCount}{metGoal ? ' ✓' : ''}
          </span>
        </span>
        {onEditInPlan && (
          <button
            type="button"
            onClick={() => onEditInPlan(pattern.sourceAddress)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer whitespace-nowrap"
          >
            <span>Edit in plan</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  )
}

export const VanityPlanReadonlyRow = React.memo(
  VanityPlanReadonlyRowInner,
  (prev, next) => (
    prev.index === next.index &&
    prev.pattern === next.pattern &&
    prev.compact === next.compact &&
    prev.effectiveSpeed === next.effectiveSpeed &&
    prev.pStat.hits === next.pStat.hits &&
    prev.pStat.tested === next.pStat.tested &&
    prev.onEditInPlan === next.onEditInPlan &&
    prev.onRowRender === next.onRowRender &&
    isSameCompiledPatternRow(prev.compiled, next.compiled)
  )
)

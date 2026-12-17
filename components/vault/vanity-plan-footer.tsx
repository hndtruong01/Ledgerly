// components/vault/vanity-plan-footer.tsx — Address Plan summary bar, run mode toggles, and Apply/Append/Run action buttons
'use client'

import React from 'react'
import { CheckCircle2, Layers, Play, Plus } from 'lucide-react'
import { MAX_PLAN_PATTERNS, type VanityPlanBuildResult, type VanityPlanRunMode } from '@/lib/vanity-plan'

export interface VanityPlanFooterProps {
  planResult: VanityPlanBuildResult
  planRunMode: VanityPlanRunMode
  dropFulfilledPatterns: boolean
  groupByAddress: boolean
  appliedNotice: string | null
  hasAppend?: boolean
  disabled?: boolean
  onChangePlanRunMode: (mode: VanityPlanRunMode) => void
  onChangeDropFulfilledPatterns: (drop: boolean) => void
  onChangeGroupByAddress: (group: boolean) => void
  onApplyToRows: () => void
  onAppendToRows?: () => void
  onStartPlanRun: () => void
}

export const VanityPlanFooter = ({
  planResult, planRunMode, dropFulfilledPatterns, groupByAddress, appliedNotice,
  hasAppend = false, disabled = false, onChangePlanRunMode, onChangeDropFulfilledPatterns,
  onChangeGroupByAddress, onApplyToRows, onAppendToRows, onStartPlanRun,
}: VanityPlanFooterProps): React.ReactElement => {
  const hardest = planResult.combined.hardestPattern
  const hardestEtaText = hardest ? `${hardest.feasibility.formattedTime} (~${hardest.feasibility.tries.toLocaleString()} tries)` : '—'
  const combinedText = planResult.combined.combinedExpectedAttempts > 0
    ? `~1 in ${planResult.combined.combinedExpectedAttempts.toLocaleString()} (${planResult.combined.combinedFormattedTime})`
    : '—'
  const empty = planResult.patterns.length === 0

  return (
    <>
      <div className="px-3 py-2 rounded bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-300">
            Patterns: <strong className="text-sky-300">{planResult.cappedCount}/{MAX_PLAN_PATTERNS}</strong>
            {planResult.wasCapped && <span className="text-amber-300 ml-1">(capped from {planResult.dedupedCount}, easiest kept)</span>}
          </span>
          <span className="text-slate-300">Hardest ETA: <strong className="text-amber-300">{hardestEtaText}</strong></span>
          <span className="text-slate-300">Combined chance: <strong className="text-emerald-300">{combinedText}</strong></span>
        </div>
        {appliedNotice && <span className="text-emerald-300 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{appliedNotice}</span>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div role="group" aria-label="Plan run mode" className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5 text-xs">
            <button type="button" onClick={() => onChangePlanRunMode('together')} className={`min-h-[44px] px-2.5 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${planRunMode === 'together' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>Together</button>
            <button type="button" onClick={() => onChangePlanRunMode('one-by-one')} className={`min-h-[44px] px-2.5 py-1 rounded font-medium cursor-pointer ${planRunMode === 'one-by-one' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>One-by-one (One by one)</button>
          </div>
          <label className="inline-flex items-center gap-1.5 min-h-[44px] text-xs text-slate-300 cursor-pointer select-none"><input type="checkbox" checked={dropFulfilledPatterns} onChange={(e) => onChangeDropFulfilledPatterns(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /><span>Drop patterns that met their goal</span></label>
          <label className="inline-flex items-center gap-1.5 min-h-[44px] text-xs text-slate-300 cursor-pointer select-none"><input type="checkbox" checked={groupByAddress} onChange={(e) => onChangeGroupByAddress(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /><span>Group each address as Target (AND)</span></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={disabled || empty} onClick={onApplyToRows} className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded text-xs font-semibold bg-slate-800 text-sky-300 border border-sky-500/40 hover:bg-slate-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Layers className="w-3.5 h-3.5" /><span>Apply to pattern rows</span></button>
          {hasAppend && onAppendToRows && <button type="button" disabled={disabled || empty} onClick={onAppendToRows} className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded text-xs font-semibold bg-slate-900 text-slate-200 border border-slate-700 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Plus className="w-3.5 h-3.5 text-sky-400" /><span>Append to rows</span></button>}
          <button type="button" disabled={disabled || empty} onClick={onStartPlanRun} className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded text-xs font-semibold bg-emerald-400 text-slate-950 hover:bg-emerald-300 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Play className="w-3.5 h-3.5" /><span>Run Plan ({planRunMode === 'one-by-one' ? 'One by one' : 'Together'})</span></button>
        </div>
      </div>
    </>
  )
}

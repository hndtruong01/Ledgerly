// components/vault/vanity-target-groups-bar.tsx — Target Groups configuration bar (AND / Min-K thresholds, Worker vs Save Gate enforcement, overlap/conflict alerts)
'use client'

import React, { useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, Layers, Plus, Unlink } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import {
  formatDurationEta, MAX_VANITY_PATTERN_LABEL_LENGTH, type CompiledTargetGroupSummary, type VanityPatternInput, type VanityTargetGroup,
} from '@/lib/vanity-rules'
import { MAX_TARGET_GROUPS } from '@/lib/vanity-target-groups'

interface VanityTargetGroupsBarProps {
  patterns: readonly VanityPatternInput[]; targetGroups: readonly VanityTargetGroup[]
  summaries: readonly CompiledTargetGroupSummary[]; groupablePrefixCount: number
  effectiveSpeed: number; disabled: boolean
  onGroupByLabel: () => void; onCreateGroup: () => void
  onUpdateGroup: (groupId: string, patch: Partial<VanityTargetGroup>) => void
  onUngroup: (groupId: string) => void
}

export const VanityTargetGroupsBar = ({
  patterns, targetGroups, summaries, groupablePrefixCount, effectiveSpeed, disabled,
  onGroupByLabel, onCreateGroup, onUpdateGroup, onUngroup,
}: VanityTargetGroupsBarProps): React.ReactElement | null => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false)
  if (targetGroups.length === 0 && groupablePrefixCount === 0) return null
  const summaryMap = new Map(summaries.map((s) => [s.id, s]))

  return (
    <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/90 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="flex flex-wrap items-center gap-2 text-xs text-left cursor-pointer group">
          {isCollapsed ? <ChevronRight className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
          <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-semibold text-slate-200 group-hover:text-sky-300 transition-colors">Target Groups</span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-[11px] text-slate-400 font-mono tabular-nums">
            {targetGroups.length} active · {isCollapsed ? 'Collapsed' : 'Combine rules with ALL, ANY, or Min-K'}
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {groupablePrefixCount > 0 && (
            <button type="button" disabled={disabled} onClick={onGroupByLabel} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-300 bg-emerald-950/40 border border-emerald-700/50 rounded hover:bg-emerald-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
              <Layers className="w-3 h-3" /><span>Group by #label ({groupablePrefixCount})</span>
            </button>
          )}
          <button type="button" disabled={disabled || targetGroups.length >= MAX_TARGET_GROUPS} onClick={() => { setIsCollapsed(false); onCreateGroup() }} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
            <Plus className="w-3 h-3" /><span>New Target</span>
          </button>
        </div>
      </div>

      {!isCollapsed && targetGroups.length > 0 && (
        <div className="space-y-2">
          {targetGroups.map((group) => {
            const sum = summaryMap.get(group.id)
            const memberCount = patterns.filter((p) => p.targetGroupId === group.id).length
            const hasConflict = Boolean(sum && sum.conflicts.length > 0), hasOver9 = Boolean(sum && sum.exceedsOver9)
            const rowBorder = hasConflict ? 'border-rose-500/60' : hasOver9 ? 'border-amber-500/60' : 'border-slate-800'
            const etaSec = sum && sum.probability > 0 ? sum.oddsOneIn / Math.max(1, effectiveSpeed) : 0

            return (
              <div key={group.id} className={`p-2.5 rounded-md border bg-slate-900/60 space-y-2 ${rowBorder}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <input
                      type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} disabled={disabled}
                      aria-label={`Target label for ${group.label}`} value={group.label}
                      onChange={(e) => onUpdateGroup(group.id, { label: e.target.value })} placeholder="Target label"
                      className="w-36 sm:w-44 px-2 py-1 text-xs font-medium bg-slate-950 border border-slate-800 rounded text-slate-100"
                    />
                    <div role="group" aria-label={`Match mode for ${group.label}`} className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
                      {(['and-all', 'any', 'min-k'] as const).map((mOpt) => (
                        <button key={mOpt} type="button" disabled={disabled} aria-pressed={group.mode === mOpt} onClick={() => onUpdateGroup(group.id, { mode: mOpt })} className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer disabled:opacity-40 ${group.mode === mOpt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>
                          {mOpt === 'and-all' ? 'ALL' : mOpt === 'any' ? 'ANY' : 'Min-K'}
                        </button>
                      ))}
                    </div>
                    {group.mode === 'min-k' && <NumberStepperInput ariaLabel={`${group.label} minimum matching rules`} min={2} max={Math.max(2, memberCount || 2)} step={1} disabled={disabled} value={Math.min(Math.max(2, group.minRules), Math.max(2, memberCount || 2))} onChange={(val) => onUpdateGroup(group.id, { minRules: val })} compact className="w-20" />}
                    {group.mode === 'any' && (
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-mono">
                        <span>Goal</span>
                        <NumberStepperInput ariaLabel={`${group.label} shared goal`} min={1} max={100} step={1} disabled={disabled} value={group.targetMatches ?? 1} onChange={(val) => onUpdateGroup(group.id, { targetMatches: val })} compact className="w-20" />
                      </label>
                    )}
                    <select
                      aria-label={`Enforcement stage for ${group.label}`} disabled={disabled} value={group.enforcement}
                      onChange={(e) => onUpdateGroup(group.id, { enforcement: e.target.value === 'save-gate' ? 'save-gate' : 'worker' })}
                      className="px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-200"
                    >
                      <option value="worker">Filter in worker</option>
                      <option value="save-gate">Save Gate (hold &lt; K/N)</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono tabular-nums text-slate-300">
                    <span>{memberCount} rule{memberCount === 1 ? '' : 's'}</span>
                    {sum ? (
                      <>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span>{sum.effectivePositions} eff. pos</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span>~1 in {sum.oddsOneIn.toLocaleString()}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className={hasOver9 ? 'text-amber-300 font-semibold' : 'text-emerald-300'}>{formatDurationEta(etaSec)}</span>
                      </>
                    ) : <span className="text-slate-500">· Assign rows below</span>}
                    <button type="button" disabled={disabled} onClick={() => onUngroup(group.id)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-sans font-medium text-slate-300 bg-slate-950 border border-slate-700 rounded hover:text-rose-300 hover:border-rose-600/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
                      <Unlink className="w-3 h-3" /><span>Ungroup</span>
                    </button>
                  </div>
                </div>

                {sum && sum.conflicts.length > 0 && (
                  <p role="alert" className="flex items-center gap-1.5 text-[11px] font-mono text-rose-300">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>Conflicting positions ({sum.conflicts.join('; ')}) — fix contradictory slots before starting.</span>
                  </p>
                )}

                {sum && sum.conflicts.length === 0 && sum.exceedsOver9 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Combined target requires {sum.effectivePositions} effective positions (&gt;9). Consider Min-K so near-complete hits still qualify.</span>
                    </span>
                    <button type="button" disabled={disabled} onClick={() => onUpdateGroup(group.id, { mode: 'min-k', minRules: Math.max(2, Math.min(sum.totalRules, 2)) })} className="px-2 py-1 text-[11px] font-medium bg-amber-500/20 text-amber-100 border border-amber-500/50 rounded hover:bg-amber-500/30 whitespace-nowrap shrink-0 cursor-pointer">
                      Switch to ≥ 2 of {sum.totalRules}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

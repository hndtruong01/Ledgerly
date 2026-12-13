// components/vault/vanity-target-groups-bar.tsx — Target Groups bar with live state/hits/last-hit badges, result-first sorting, ALL/ANY/Min-K, and conflict alerts
'use client'

import React, { useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, Layers, Plus, Unlink } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import { sortGroupStatsResultsFirst, type TargetGroupStats, type TargetGroupStatus } from '@/lib/vanity-patterns-data'
import { formatDurationEta, MAX_VANITY_PATTERN_LABEL_LENGTH, type CompiledTargetGroupSummary, type VanityPatternInput, type VanityTargetGroup } from '@/lib/vanity-rules'
import { MAX_TARGET_GROUPS } from '@/lib/vanity-target-groups'

interface VanityTargetGroupsBarProps {
  patterns: readonly VanityPatternInput[]; targetGroups: readonly VanityTargetGroup[]
  summaries: readonly CompiledTargetGroupSummary[]; groupStats?: readonly TargetGroupStats[]
  onlyHasResults?: boolean; groupablePrefixCount: number; effectiveSpeed: number; disabled: boolean
  onGroupByLabel: () => void; onCreateGroup: () => void
  onUpdateGroup: (groupId: string, patch: Partial<VanityTargetGroup>) => void
  onUngroup: (groupId: string) => void
}

const STATUS_CLASS: Record<TargetGroupStatus, string> = {
  searching: 'border-sky-500/50 bg-sky-950/60 text-sky-200',
  done: 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300',
  idle: 'border-slate-700 bg-slate-950 text-slate-300',
}

const formatLastHitAge = (ms: number | null): string | null => {
  if (ms === null || !Number.isFinite(ms)) return null
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`
}

export const VanityTargetGroupsBar = ({
  patterns, targetGroups, summaries, groupStats = [], onlyHasResults = false,
  groupablePrefixCount, effectiveSpeed, disabled, onGroupByLabel, onCreateGroup, onUpdateGroup, onUngroup,
}: VanityTargetGroupsBarProps): React.ReactElement | null => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false)
  const summaryMap = useMemo(() => new Map(summaries.map((s) => [s.id, s])), [summaries])
  const statsMap = useMemo(() => new Map(groupStats.map((s) => [s.groupId, s])), [groupStats])

  const orderedGroups = useMemo(() => {
    const groupById = new Map(targetGroups.map((g) => [g.id, g]))
    const floated = groupStats.length > 0 ? sortGroupStatsResultsFirst(groupStats).map((s) => groupById.get(s.groupId)).filter((g): g is VanityTargetGroup => Boolean(g)) : [...targetGroups]
    const seen = new Set(floated.map((g) => g.id))
    for (const g of targetGroups) if (!seen.has(g.id)) floated.push(g)
    return onlyHasResults ? floated.filter((g) => (statsMap.get(g.id)?.hits ?? 0) > 0) : floated
  }, [targetGroups, groupStats, onlyHasResults, statsMap])

  if (targetGroups.length === 0 && groupablePrefixCount === 0) return null
  const activeHitGroups = groupStats.filter((g) => g.hits > 0).length

  return (
    <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/90 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-left cursor-pointer group">
          {isCollapsed ? <ChevronRight className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
          <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-semibold text-slate-200 group-hover:text-sky-300 transition-colors">Target Groups</span>
          <span className="text-[11px] text-slate-400 font-mono tabular-nums">· {targetGroups.length} active{activeHitGroups > 0 ? ` · ${activeHitGroups} with hits` : ''}</span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {groupablePrefixCount > 0 && (
            <button type="button" disabled={disabled} onClick={onGroupByLabel} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs font-medium text-emerald-300 bg-emerald-950/40 border border-emerald-700/50 rounded hover:bg-emerald-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
              <Layers className="w-3 h-3" /><span>Group by #label ({groupablePrefixCount})</span>
            </button>
          )}
          <button type="button" disabled={disabled || targetGroups.length >= MAX_TARGET_GROUPS} onClick={() => { setIsCollapsed(false); onCreateGroup() }} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
            <Plus className="w-3 h-3" /><span>New Target</span>
          </button>
        </div>
      </div>

      {!isCollapsed && orderedGroups.length > 0 && (
        <div className="space-y-2">
          {orderedGroups.map((group) => {
            const sum = summaryMap.get(group.id), gStat = statsMap.get(group.id)
            const memberCount = patterns.filter((p) => p.targetGroupId === group.id).length
            const hasConflict = Boolean(sum && sum.conflicts.length > 0), hasOver9 = Boolean(sum && sum.exceedsOver9)
            const rowBorder = gStat && gStat.hits > 0 ? 'border-emerald-500/50' : hasConflict ? 'border-rose-500/60' : hasOver9 ? 'border-amber-500/60' : 'border-slate-800'
            const etaSec = sum && sum.probability > 0 ? sum.oddsOneIn / Math.max(1, effectiveSpeed) : 0
            const lastHitStr = formatLastHitAge(gStat?.lastHitAtMs ?? null)

            return (
              <div key={group.id} data-group-id={group.id} className={`p-2.5 rounded-md border bg-slate-900/60 space-y-2 ${rowBorder}`}>
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <input type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} disabled={disabled} aria-label={`Target label for ${group.label}`} value={group.label} onChange={(e) => onUpdateGroup(group.id, { label: e.target.value })} placeholder="Target label" className="w-full sm:w-40 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs font-medium bg-slate-950 border border-slate-800 rounded text-slate-100" />
                    <div role="group" aria-label={`Match mode for ${group.label}`} className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
                      {(['and-all', 'any', 'min-k'] as const).map((mOpt) => (
                        <button key={mOpt} type="button" disabled={disabled} aria-pressed={group.mode === mOpt} onClick={() => onUpdateGroup(group.id, { mode: mOpt })} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer disabled:opacity-40 ${group.mode === mOpt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>
                          {mOpt === 'and-all' ? 'ALL' : mOpt === 'any' ? 'ANY' : 'Min-K'}
                        </button>
                      ))}
                    </div>
                    {group.mode === 'min-k' && <NumberStepperInput ariaLabel={`${group.label} minimum matching rules`} min={2} max={Math.max(2, memberCount || 2)} step={1} disabled={disabled} value={Math.min(Math.max(2, group.minRules), Math.max(2, memberCount || 2))} onChange={(val) => onUpdateGroup(group.id, { minRules: val })} compact className="w-24 sm:w-20" />}
                    {group.mode === 'any' && <NumberStepperInput ariaLabel={`${group.label} shared goal`} min={1} max={100} step={1} disabled={disabled} value={group.targetMatches ?? 1} onChange={(val) => onUpdateGroup(group.id, { targetMatches: val })} compact className="w-24 sm:w-20" />}
                    <select aria-label={`Enforcement stage for ${group.label}`} disabled={disabled} value={group.enforcement} onChange={(e) => onUpdateGroup(group.id, { enforcement: e.target.value === 'save-gate' ? 'save-gate' : 'worker' })} className="min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-200 max-w-full">
                      <option value="worker">Worker filter</option>
                      <option value="save-gate">Save Gate</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-300">
                    {gStat && (
                      <>
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold capitalize ${STATUS_CLASS[gStat.status]}`}>{gStat.status}</span>
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] ${gStat.hits > 0 ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300 font-semibold' : 'border-slate-800 bg-slate-950 text-slate-300'}`}>{gStat.hits}/{gStat.target} hits</span>
                        {lastHitStr && <span className="px-1.5 py-0.5 rounded border border-slate-800 bg-slate-950 text-sky-300 text-[10px]">Last {lastHitStr}</span>}
                      </>
                    )}
                    <span>{memberCount} rule{memberCount === 1 ? '' : 's'}</span>
                    {sum && <span className={hasOver9 ? 'text-amber-300 font-semibold' : 'text-emerald-300'}>· {formatDurationEta(etaSec)}</span>}
                    <button type="button" disabled={disabled} onClick={() => onUngroup(group.id)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] font-sans font-medium text-slate-300 bg-slate-950 border border-slate-700 rounded hover:text-rose-300 hover:border-rose-600/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
                      <Unlink className="w-3 h-3" /><span>Ungroup</span>
                    </button>
                  </div>
                </div>

                {sum && sum.conflicts.length > 0 && (
                  <p role="alert" className="flex items-center gap-1.5 text-[11px] font-mono text-rose-300">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>Conflicting positions ({sum.conflicts.join('; ')})</span>
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

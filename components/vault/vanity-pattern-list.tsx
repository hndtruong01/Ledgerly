// components/vault/vanity-pattern-list.tsx — Pattern cards list header, per-pattern goal progress summary, and pattern cards
'use client'

import React, { useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronUp, Layers, Plus } from 'lucide-react'
import { VanityPatternRow } from '@/components/vault/vanity-pattern-row'
import { VanityTargetGroupsBar } from '@/components/vault/vanity-target-groups-bar'
import { formatDurationEta, MAX_VANITY_PATTERNS, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH, type VanityPatternInput, type VanityPerPatternCounters, type VanitySearchConfigValidation, type VanityTargetGroup } from '@/lib/vanity'
import { findGroupableLabelPrefixes, groupPatternsByLabelPrefix, MAX_TARGET_GROUPS } from '@/lib/vanity-target-groups'
import { assignRowTargetGroup, createNewTargetGroup, ungroupTargetGroup, updateTargetGroupConfig } from '@/lib/vanity-target-ui-actions'

const COLLAPSE_THRESHOLD = 8

interface VanityPatternListProps {
  patterns: VanityPatternInput[]; targetGroups?: VanityTargetGroup[]
  onChangePattern: (index: number, next: VanityPatternInput) => void; onAddPattern: () => void; onRemovePattern: (index: number) => void
  onUpdateTargetGroups?: (nextPatterns: VanityPatternInput[], nextGroups: VanityTargetGroup[]) => void
  onStartWithPatterns: (nextPatterns: VanityPatternInput[]) => void; onStartCurrent: () => void
  validation: VanitySearchConfigValidation; effectiveSpeed: number; confirmedOver9?: boolean
  onChangeConfirmedOver9?: (confirmed: boolean) => void; patternStats?: VanityPerPatternCounters; disabled: boolean
}

const VanityPatternListInner = ({
  patterns, targetGroups = [], onChangePattern, onAddPattern, onRemovePattern, onUpdateTargetGroups,
  onStartWithPatterns, onStartCurrent, validation, effectiveSpeed, confirmedOver9 = false,
  onChangeConfirmedOver9, patternStats = {}, disabled,
}: VanityPatternListProps): React.ReactElement => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false)
  const meanSeconds = validation.valid ? validation.combinedExpectedAttempts / Math.max(1, effectiveSpeed) : 0
  const showRedWarning = validation.valid && (validation.exceedsWarningThreshold || meanSeconds > WARN_EXPECTED_SECONDS)
  const canCollapse = patterns.length > COLLAPSE_THRESHOLD
  const visiblePatterns = canCollapse && !isExpanded ? patterns.slice(0, COLLAPSE_THRESHOLD) : patterns
  const hiddenCount = patterns.length - visiblePatterns.length
  const groupablePrefixes = useMemo(() => findGroupableLabelPrefixes(patterns), [patterns])

  const perPatternProgressSummary = useMemo(() => {
    const items = patterns
      .filter((p) => typeof p.targetMatches === 'number' && p.targetMatches > 0)
      .map((p, idx) => {
        const id = p.id || `pat-${idx}`, hits = patternStats[id]?.hits ?? 0, target = p.targetMatches ?? 0
        return `${p.prefix || p.label || `Pat #${idx + 1}`}: ${hits}/${target}${hits >= target ? ' ✓' : ''}`
      })
    return items.length > 0 ? items.join(' · ') : null
  }, [patterns, patternStats])

  const handleAssignRowTarget = (rowIndex: number, selectionValue: string): void => {
    if (!onUpdateTargetGroups) return
    const res = assignRowTargetGroup(patterns, targetGroups, rowIndex, selectionValue)
    onUpdateTargetGroups(res.patterns, res.targetGroups)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-medium text-slate-200">Patterns ({patterns.length}/{MAX_VANITY_PATTERNS}) — {targetGroups.length > 0 ? 'Target Groups + OR' : 'OR logic'}</span>
          <span className="text-[11px] text-slate-400 ml-2 hidden sm:inline">Assign rows to a Target Group to require ALL / Min-K rules together.</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onUpdateTargetGroups && targetGroups.length === 0 && targetGroups.length < MAX_TARGET_GROUPS && (
            <button type="button" disabled={disabled} onClick={() => onUpdateTargetGroups(patterns, createNewTargetGroup(targetGroups).targetGroups)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
              <Layers className="w-3.5 h-3.5 text-sky-400" /><span>New Target</span>
            </button>
          )}
          {canCollapse && (
            <button type="button" onClick={() => setIsExpanded((prev) => !prev)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer">
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5 text-sky-400" /> : <ChevronDown className="w-3.5 h-3.5 text-sky-400" />}
              <span>{isExpanded ? `Collapse (${COLLAPSE_THRESHOLD}/${patterns.length})` : `Expand all (${patterns.length})`}</span>
            </button>
          )}
          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={() => { if (patterns.length >= COLLAPSE_THRESHOLD) setIsExpanded(true); onAddPattern() }} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /><span>Add Pattern</span>
          </button>
        </div>
      </div>

      {onUpdateTargetGroups && (
        <VanityTargetGroupsBar
          patterns={patterns} targetGroups={targetGroups} summaries={validation.targetGroupSummaries ?? []}
          groupablePrefixCount={groupablePrefixes.length} effectiveSpeed={effectiveSpeed} disabled={disabled}
          onGroupByLabel={() => { const res = groupPatternsByLabelPrefix(patterns, targetGroups); onUpdateTargetGroups(res.patterns, res.targetGroups) }}
          onCreateGroup={() => onUpdateTargetGroups(patterns, createNewTargetGroup(targetGroups).targetGroups)}
          onUpdateGroup={(gid, patch) => { const res = updateTargetGroupConfig(patterns, targetGroups, gid, patch); onUpdateTargetGroups(res.patterns, res.targetGroups) }}
          onUngroup={(gid) => { const res = ungroupTargetGroup(patterns, targetGroups, gid); onUpdateTargetGroups(res.patterns, res.targetGroups) }}
        />
      )}

      {perPatternProgressSummary && (
        <div className="py-1.5 px-3 rounded bg-slate-950/80 border border-sky-600/40 flex items-center justify-between text-xs font-mono">
          <span className="text-slate-400">Goal Progress:</span>
          <span className="text-sky-300 font-semibold">{perPatternProgressSummary}</span>
        </div>
      )}

      <div className="space-y-2">
        {patterns.length === 0 && (
          <div className="p-3 rounded-lg border border-dashed border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>No pattern rows configured. Add a pattern row or apply patterns from Address plan above.</span>
            <button type="button" disabled={disabled} onClick={onAddPattern} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /><span>Add Pattern</span>
            </button>
          </div>
        )}
        {visiblePatterns.map((pat, index) => {
          const patId = pat.id || `pat-${index}`
          return (
            <VanityPatternRow
              key={patId} index={index} pattern={pat} compiled={validation.compiledPatterns.find((c) => c.id === patId)}
              pStat={patternStats[patId] ?? { tested: 0, hits: 0 }} canRemove={true} disabled={disabled} effectiveSpeed={effectiveSpeed}
              confirmedOver9={confirmedOver9} targetGroups={targetGroups} onAssignTargetGroup={onUpdateTargetGroups ? handleAssignRowTarget : undefined}
              onChangeConfirmedOver9={onChangeConfirmedOver9} onChangePattern={onChangePattern} onRemovePattern={onRemovePattern}
              onStartWithPattern={(p) => onStartWithPatterns([p])} onStartCurrent={onStartCurrent}
            />
          )
        })}
        {canCollapse && (
          <button type="button" onClick={() => setIsExpanded((prev) => !prev)} className="w-full py-1.5 px-3 text-xs font-medium text-sky-300 bg-slate-950/80 border border-dashed border-slate-700 rounded-md hover:bg-slate-900 flex items-center justify-center gap-1.5 cursor-pointer">
            {isExpanded ? <><ChevronUp className="w-3.5 h-3.5" /><span>Show fewer patterns (first {COLLAPSE_THRESHOLD})</span></> : <><ChevronDown className="w-3.5 h-3.5" /><span>Show {hiddenCount} more pattern{hiddenCount === 1 ? '' : 's'} ({patterns.length} total)</span></>}
          </button>
        )}
      </div>

      {showRedWarning && (
        <div className="flex items-start gap-2.5 p-2.5 text-xs text-rose-200 bg-rose-950/40 border border-rose-500/50 rounded-md">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold text-rose-300">High Difficulty Warning:</strong> Pattern exceeds {WARN_VANITY_HEX_LENGTH} effective hex characters ({validation.maxHexChars.toFixed(2)}) or 10 hours expected time ({formatDurationEta(meanSeconds)} mean).
            {validation.nearImpossibleWarnings && validation.nearImpossibleWarnings.length > 0 && <div className="mt-1 text-amber-200">{validation.nearImpossibleWarnings.join(' · ')}</div>}
          </div>
        </div>
      )}
    </div>
  )
}

export const VanityPatternList = React.memo(VanityPatternListInner)

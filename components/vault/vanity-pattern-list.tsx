// components/vault/vanity-pattern-list.tsx — Per-pattern vanity mode builder with per-pattern targets, "Show as: Odds / Absolute count / Both" toggle, and 2^160 space count
'use client'

import React, { useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronUp, Plus, RotateCcw } from 'lucide-react'
import { VanityOddsModeToggle, VanityOddsReadout } from '@/components/vault/vanity-odds-display'
import { VanityPatternRow } from '@/components/vault/vanity-pattern-row'
import {
  formatDurationEta, MAX_VANITY_PATTERNS, MIN_VANITY_WORKERS, MAX_VANITY_WORKERS,
  WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
  type VanityPatternInput, type VanityPerPatternCounters, type VanitySearchConfigValidation,
} from '@/lib/vanity'

const COLLAPSE_THRESHOLD = 8

interface VanityPatternListProps {
  patterns: VanityPatternInput[]
  onChangePattern: (index: number, next: VanityPatternInput) => void
  onAddPattern: () => void
  onRemovePattern: (index: number) => void
  onStartWithPatterns: (nextPatterns: VanityPatternInput[]) => void
  onResetNewPattern: () => void
  onStartCurrent: () => void
  workerCount: number
  onChangeWorkerCount: (count: number) => void
  validation: VanitySearchConfigValidation
  effectiveSpeed: number
  confirmedOver9?: boolean
  onChangeConfirmedOver9?: (confirmed: boolean) => void
  patternStats?: VanityPerPatternCounters
  disabled: boolean
}

const VanityPatternListInner = ({
  patterns, onChangePattern, onAddPattern, onRemovePattern, onStartWithPatterns, onResetNewPattern, onStartCurrent,
  workerCount, onChangeWorkerCount, validation, effectiveSpeed,
  confirmedOver9 = false, onChangeConfirmedOver9, patternStats = {}, disabled,
}: VanityPatternListProps): React.ReactElement => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false)

  const meanSeconds = validation.valid ? validation.combinedExpectedAttempts / Math.max(1, effectiveSpeed) : 0
  const medianSeconds = meanSeconds * 0.693
  const showRedWarning = validation.valid && (validation.exceedsWarningThreshold || meanSeconds > WARN_EXPECTED_SECONDS)
  const canCollapse = patterns.length > COLLAPSE_THRESHOLD
  const visiblePatterns = canCollapse && !isExpanded ? patterns.slice(0, COLLAPSE_THRESHOLD) : patterns
  const hiddenCount = patterns.length - visiblePatterns.length

  const perPatternProgressSummary = useMemo(() => {
    const items = patterns
      .filter((p) => typeof p.targetMatches === 'number' && p.targetMatches > 0)
      .map((p, idx) => {
        const id = p.id || `pat-${idx}`
        const hits = patternStats[id]?.hits ?? 0
        const target = p.targetMatches ?? 0
        const label = p.prefix || p.label || `Pat #${idx + 1}`
        const met = hits >= target
        return `${label}: ${hits}/${target}${met ? ' ✓' : ''}`
      })
    return items.length > 0 ? items.join(', ') : null
  }, [patterns, patternStats])

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-medium text-slate-300">Pattern Rules ({patterns.length}/{MAX_VANITY_PATTERNS}) — OR logic (per-pattern targets supported)</span>
          <p className="text-[11px] text-slate-400">All hex inputs validate 0–9 and a–f immediately on input; invalid patterns halt probability/odds calculation.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <VanityOddsModeToggle />
          <div className="flex items-center gap-2 text-xs text-slate-300 font-mono">
            <span>Workers:</span>
            <div role="group" aria-label="Worker count" className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
              {Array.from({ length: MAX_VANITY_WORKERS - MIN_VANITY_WORKERS + 1 }, (_, i) => MIN_VANITY_WORKERS + i).map((w) => (
                <button key={w} type="button" disabled={disabled} onClick={() => onChangeWorkerCount(w)} className={`px-2 py-1 text-xs font-mono rounded cursor-pointer transition-colors disabled:opacity-40 ${workerCount === w ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:bg-slate-800/80 hover:text-slate-100'}`}>{w}</button>
              ))}
            </div>
          </div>
          {canCollapse && (
            <button type="button" onClick={() => setIsExpanded((prev) => !prev)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 cursor-pointer">
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5 text-sky-400" /> : <ChevronDown className="w-3.5 h-3.5 text-sky-400" />}
              <span>{isExpanded ? `Collapse (${COLLAPSE_THRESHOLD} of ${patterns.length})` : `Expand all (${patterns.length})`}</span>
            </button>
          )}
          <button type="button" onClick={onResetNewPattern} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-200 bg-amber-950/40 border border-amber-700/50 rounded hover:bg-amber-900/40 cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" /><span>New Blank Pattern</span>
          </button>
          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={() => { if (patterns.length >= COLLAPSE_THRESHOLD) setIsExpanded(true); onAddPattern() }} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /><span>Add Pattern</span>
          </button>
        </div>
      </div>

      {perPatternProgressSummary && (
        <div className="p-2 px-3 rounded bg-slate-900/90 border border-sky-600/40 flex items-center justify-between text-xs font-mono">
          <span className="text-slate-400">Per-Pattern Target Progress:</span>
          <span className="text-sky-300 font-semibold">{perPatternProgressSummary}</span>
        </div>
      )}

      <div className="space-y-2">
        {visiblePatterns.map((pat, index) => {
          const patId = pat.id || `pat-${index}`
          const compiled = validation.compiledPatterns.find((c) => c.id === patId)
          const pStat = patternStats[patId] ?? { tested: 0, hits: 0 }
          return (
            <VanityPatternRow
              key={patId} index={index} pattern={pat} compiled={compiled} pStat={pStat}
              canRemove={patterns.length > 1} disabled={disabled} effectiveSpeed={effectiveSpeed}
              confirmedOver9={confirmedOver9} onChangeConfirmedOver9={onChangeConfirmedOver9}
              onChangePattern={onChangePattern} onRemovePattern={onRemovePattern}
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

      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-md border border-slate-800 bg-slate-950/60 text-xs font-mono">
        {validation.valid ? (
          <>
            <div className="space-y-1">
              <div>
                <span className="text-slate-400">Combined Probability: </span>
                <strong className="text-emerald-300">{validation.combinedProbability >= 0.001 ? `${(validation.combinedProbability * 100).toFixed(4)}%` : validation.combinedProbability.toExponential(3)}</strong>
                <span className="text-slate-400 ml-3">Expected Attempts: </span>
                <VanityOddsReadout oddsOneIn={validation.combinedExpectedAttempts} probability={validation.combinedProbability} />
                <span className="text-slate-500 ml-2">(Max eff. hex: {validation.maxHexChars.toFixed(2)})</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <span>Mean time: <strong className="text-emerald-300">{formatDurationEta(meanSeconds)}</strong></span>
              <span>Median (0.693×): <strong className="text-sky-300">{formatDurationEta(medianSeconds)}</strong></span>
            </div>
          </>
        ) : (
          <span className="text-rose-400">Probability &amp; odds calculation halted: fix invalid pattern input above.</span>
        )}
      </div>

      {showRedWarning && (
        <div className="flex items-start gap-2.5 p-3 text-xs text-rose-200 bg-rose-950/40 border border-rose-500/50 rounded-md">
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

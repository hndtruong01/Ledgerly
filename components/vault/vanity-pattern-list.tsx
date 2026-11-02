// components/vault/vanity-pattern-list.tsx — Per-pattern vanity mode builder with per-pattern targets (e.g. 123: 6/5 ✓, 456: 2/5) & hex words
'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, Ban, BookmarkPlus, ChevronDown, ChevronUp, Play, Plus, RotateCcw, Sparkles } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import { PickFromWallets } from '@/components/vault/pick-from-wallets'
import { VanityHexWordsBrowser } from '@/components/vault/vanity-hex-words-browser'
import { VanityPatternRow } from '@/components/vault/vanity-pattern-row'
import {
  formatDurationEta, MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS,
  MIN_VANITY_WORKERS, MAX_VANITY_WORKERS, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
  type VanityPatternInput, type VanityPatternMode, type VanityPerPatternCounters, type VanitySearchConfigValidation,
} from '@/lib/vanity'
import { validateStrictHexInput } from '@/lib/vanity-hex-words'
import type { HexPlacementMode } from '@/lib/vanity-presets'
import { useWalletStore } from '@/store/wallets'

const COLLAPSE_THRESHOLD = 8

interface VanityPatternListProps {
  patterns: VanityPatternInput[]; onChangePattern: (index: number, next: VanityPatternInput) => void; onAddPattern: () => void; onRemovePattern: (index: number) => void
  onStartWithPatterns: (nextPatterns: VanityPatternInput[]) => void; onResetNewPattern: () => void; onStartCurrent: () => void
  workerCount: number; onChangeWorkerCount: (count: number) => void; validation: VanitySearchConfigValidation; effectiveSpeed: number; patternStats?: VanityPerPatternCounters; disabled: boolean
}

export const VanityPatternList = ({
  patterns, onChangePattern, onAddPattern, onRemovePattern, onStartWithPatterns, onResetNewPattern, onStartCurrent,
  workerCount, onChangeWorkerCount, validation, effectiveSpeed, patternStats = {}, disabled,
}: VanityPatternListProps): React.ReactElement => {
  const toggleTrackedAddress = useWalletStore((s) => s.toggleTrackedAddress)
  const [isExpanded, setIsExpanded] = useState<boolean>(false)
  const [watchlistTarget, setWatchlistTarget] = useState<string>(''), [watchlistMsg, setWatchlistMsg] = useState<string | null>(null)
  const [quickMode, setQuickMode] = useState<VanityPatternMode>('prefix')
  const [quickPrefix, setQuickPrefix] = useState<string>(''), [quickSuffix, setQuickSuffix] = useState<string>('')
  const [quickLabel, setQuickLabel] = useState<string>(''), [quickCase, setQuickCase] = useState<boolean>(false)

  const quickPrefixVal = useMemo(() => {
    if (quickMode === 'suffix' || quickMode === 'char-count' || quickMode === 'palindrome-anywhere' || quickMode === 'fixed-positions' || quickMode === 'multi-substring-and') return { valid: true, error: null }
    return validateStrictHexInput(quickPrefix, { maxLength: MAX_VANITY_HEX_LENGTH, fieldName: 'Quick pattern prefix' })
  }, [quickMode, quickPrefix])

  const quickSuffixVal = useMemo(() => {
    if (quickMode !== 'suffix' && quickMode !== 'both') return { valid: true, error: null }
    return validateStrictHexInput(quickSuffix, { maxLength: MAX_VANITY_HEX_LENGTH, fieldName: 'Quick pattern suffix' })
  }, [quickMode, quickSuffix])

  const watchlistVal = useMemo(
    () => validateStrictHexInput(watchlistTarget, { allow0xPrefix: true, requireExactLength: 40, fieldName: 'Watchlist 0x target address' }),
    [watchlistTarget]
  )

  const meanSeconds = validation.valid ? validation.combinedExpectedAttempts / Math.max(1, effectiveSpeed) : 0, medianSeconds = meanSeconds * 0.693
  const showRedWarning = validation.valid && (validation.exceedsWarningThreshold || meanSeconds > WARN_EXPECTED_SECONDS)
  const canCollapse = patterns.length > COLLAPSE_THRESHOLD
  const visiblePatterns = canCollapse && !isExpanded ? patterns.slice(0, COLLAPSE_THRESHOLD) : patterns
  const hiddenCount = patterns.length - visiblePatterns.length

  // Build the per-pattern progress status string e.g. "123: 6/5 ✓, 456: 2/5"
  const perPatternProgressSummary = useMemo(() => {
    const items = patterns
      .filter((p) => typeof p.targetMatches === 'number' && p.targetMatches > 0)
      .map((p, idx) => {
        const id = p.id || `pat-${idx}`
        const hits = patternStats[id]?.hits ?? 0
        const target = p.targetMatches as number
        const label = p.prefix || p.label || `Pat #${idx + 1}`
        const met = hits >= target
        return `${label}: ${hits}/${target}${met ? ' ✓' : ''}`
      })
    return items.length > 0 ? items.join(', ') : null
  }, [patterns, patternStats])

  const handleAddTargetToWatchlist = (addr: string, label?: string, chain: string = 'ethereum', startImmediately: boolean = false): void => {
    const clean = addr.trim()
    if (!/^0x[0-9a-fA-F]{40}$/.test(clean)) return
    const hexBody = clean.slice(2).toLowerCase()
    const targetPattern: VanityPatternInput = { ...(patterns[0] ?? { id: `pat-${Date.now()}` }), mode: 'both', prefix: hexBody.slice(0, 4), suffix: hexBody.slice(-4), label: (label || `Target ${clean.slice(0, 6)}`).slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) }
    onChangePattern(0, targetPattern)
    toggleTrackedAddress({ address: clean, chain, label: label || `Vanity Target ${clean.slice(0, 6)}`, derivationPath: 'watch:VanityTarget' })
    if (startImmediately) { onStartWithPatterns([targetPattern]); setWatchlistMsg(`Started 4+4 target pattern & synced ${clean.slice(0, 6)}…${clean.slice(-4)} to Watchlist`) }
    else setWatchlistMsg(`Matched 4+4 hex rule & synced ${clean.slice(0, 6)}…${clean.slice(-4)} to Watchlist`)
    setTimeout(() => setWatchlistMsg(null), 3000)
  }

  const handleAddHexWord = (word: string, mode: HexPlacementMode): void => {
    if (patterns.length >= MAX_VANITY_PATTERNS) return
    onChangePattern(patterns.length - 1, { id: `pat-${Date.now()}`, mode, prefix: mode === 'suffix' ? '' : word, suffix: mode === 'suffix' ? word : '', label: `HexWord ${word}` })
  }

  return (
    <div className="space-y-3.5">
      <VanityHexWordsBrowser
        effectiveSpeed={effectiveSpeed}
        patternCount={patterns.length}
        disabled={disabled}
        onAddHexWord={handleAddHexWord}
        onStartHexWord={(word, mode) => onStartWithPatterns([{ id: `pat-${Date.now()}`, mode, prefix: mode === 'suffix' ? '' : word, suffix: mode === 'suffix' ? word : '', label: `HexWord ${word}` }])}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-medium text-slate-300">Pattern Rules ({patterns.length}/{MAX_VANITY_PATTERNS}) — OR logic (per-pattern targets supported)</span>
          <p className="text-[11px] text-slate-400">All hex inputs validate 0–9 and a–f immediately on input; invalid patterns halt probability/odds calculation.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span>Workers ({MIN_VANITY_WORKERS}–{MAX_VANITY_WORKERS}):</span>
            <NumberStepperInput ariaLabel="Worker count" min={MIN_VANITY_WORKERS} max={MAX_VANITY_WORKERS} step={1} disabled={disabled} value={workerCount} onChange={onChangeWorkerCount} compact className="w-28" />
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
              key={patId}
              index={index}
              pattern={pat}
              compiled={compiled}
              pStat={pStat}
              canRemove={patterns.length > 1}
              disabled={disabled}
              effectiveSpeed={effectiveSpeed}
              onChangePattern={onChangePattern}
              onRemovePattern={onRemovePattern}
              onStartWithPattern={(p) => onStartWithPatterns([p])}
              onStartCurrent={onStartCurrent}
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
            <div>
              <span className="text-slate-400">Combined Probability: </span>
              <strong className="text-emerald-300">{validation.combinedProbability >= 0.001 ? `${(validation.combinedProbability * 100).toFixed(4)}%` : validation.combinedProbability.toExponential(3)}</strong>
              <span className="text-slate-400 ml-3">Expected Attempts: </span>
              <strong className="text-sky-300">1 in {validation.combinedExpectedAttempts.toLocaleString()}</strong>
              <span className="text-slate-500 ml-2">(Max eff. hex: {validation.maxHexChars.toFixed(2)})</span>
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

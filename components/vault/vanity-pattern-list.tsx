// components/vault/vanity-pattern-list.tsx — Per-pattern vanity mode builder with immediate 0-9a-f validation, Hex Words browser, and odds
'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, Ban, BookmarkPlus, ChevronDown, ChevronUp, Play, Plus, RotateCcw, Sparkles, Tag, Trash2 } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import { PickFromWallets } from '@/components/vault/pick-from-wallets'
import { VanityCharCountRow } from '@/components/vault/vanity-char-count-row'
import { VanityHexWordsBrowser } from '@/components/vault/vanity-hex-words-browser'
import {
  formatDurationEta, MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS,
  MIN_VANITY_WORKERS, MAX_VANITY_WORKERS, parseCharCountSpec, serializeCharCountSpec, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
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

const MODE_OPTIONS: Array<{ value: VanityPatternMode; label: string }> = [
  { value: 'prefix', label: 'Prefix (0x…)' }, { value: 'suffix', label: 'Suffix (…end)' }, { value: 'both', label: 'Prefix + Suffix' }, { value: 'contains', label: 'Contains anywhere' },
  { value: 'char-count', label: 'Character count (any position)' },
  { value: 'palindrome-anywhere', label: 'Palindrome substring (anywhere)' },
  { value: 'repeat-start', label: 'Repeated run (at start)' }, { value: 'repeat-anywhere', label: 'Repeated run (anywhere)' }, { value: 'mirror', label: 'Mirror (reversed prefix)' }, { value: 'same-ends', label: 'Same prefix & suffix' },
]

export const VanityPatternList = ({
  patterns, onChangePattern, onAddPattern, onRemovePattern, onStartWithPatterns, onResetNewPattern, onStartCurrent, workerCount, onChangeWorkerCount, validation, effectiveSpeed, patternStats = {}, disabled,
}: VanityPatternListProps): React.ReactElement => {
  const toggleTrackedAddress = useWalletStore((s) => s.toggleTrackedAddress)
  const [isExpanded, setIsExpanded] = useState<boolean>(false)
  const [watchlistTarget, setWatchlistTarget] = useState<string>(''), [watchlistMsg, setWatchlistMsg] = useState<string | null>(null)
  const [quickMode, setQuickMode] = useState<'prefix' | 'suffix' | 'both' | 'contains' | 'char-count' | 'palindrome-anywhere'>('prefix')
  const [quickPrefix, setQuickPrefix] = useState<string>(''), [quickSuffix, setQuickSuffix] = useState<string>('')
  const [quickLabel, setQuickLabel] = useState<string>(''), [quickCase, setQuickCase] = useState<boolean>(false)

  const normalizeInputCase = (val: string, keepCase?: boolean): string => {
    const sliced = val.trim().replace(/^0x/i, '').slice(0, MAX_VANITY_HEX_LENGTH)
    return keepCase ? sliced : sliced.toLowerCase()
  }

  const quickPrefixVal = useMemo(() => {
    if (quickMode === 'suffix' || quickMode === 'char-count' || quickMode === 'palindrome-anywhere') return { valid: true, error: null }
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

  const canQuickStart = quickPrefixVal.valid && quickSuffixVal.valid && (
    quickMode === 'palindrome-anywhere'
      ? (quickPrefix.trim() === '' || (/^\d+$/.test(quickPrefix.trim()) && Number(quickPrefix) >= 3 && Number(quickPrefix) <= 39))
      : quickMode === 'char-count'
        ? parseCharCountSpec(quickPrefix || 'a:5', undefined, quickCase).length > 0
        : quickMode === 'suffix' ? quickSuffix.trim().length > 0 : quickMode === 'both' ? (quickPrefix.trim().length > 0 && quickSuffix.trim().length > 0) : quickPrefix.trim().length > 0
  )

  const handleQuickStartNewPattern = (): void => {
    if (!canQuickStart) return
    if (quickMode === 'palindrome-anywhere') {
      const parsedLen = Number.parseInt(quickPrefix || '7', 10)
      const oddLen = Number.isFinite(parsedLen) ? Math.max(3, Math.min(39, parsedLen % 2 === 0 ? parsedLen + 1 : parsedLen)) : 7
      onStartWithPatterns([{ id: `pat-${Date.now()}`, mode: 'palindrome-anywhere', prefix: String(oddLen), suffix: '', length: oddLen, palindromeLengthMode: 'min', caseSensitive: quickCase, ...(quickLabel.trim() ? { label: quickLabel.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) } : {}) }])
      return
    }
    if (quickMode === 'char-count') {
      const targets = parseCharCountSpec(quickPrefix || 'a:5', undefined, quickCase)
      onStartWithPatterns([{ id: `pat-${Date.now()}`, mode: 'char-count', prefix: serializeCharCountSpec(targets), suffix: '', charCounts: targets, charCountComparator: 'at-least', caseSensitive: quickCase, ...(quickLabel.trim() ? { label: quickLabel.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) } : {}) }])
      return
    }
    onStartWithPatterns([{
      id: `pat-${Date.now()}`, mode: quickMode,
      prefix: quickMode === 'suffix' ? '' : normalizeInputCase(quickPrefix, quickCase),
      suffix: quickMode === 'suffix' || quickMode === 'both' ? normalizeInputCase(quickSuffix, quickCase) : '',
      caseSensitive: quickCase, ...(quickLabel.trim() ? { label: quickLabel.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) } : {}),
    }])
  }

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

  const handleModeSelect = (index: number, pat: VanityPatternInput, nextMode: VanityPatternMode): void => {
    if (nextMode === 'palindrome-anywhere') {
      const oddLen = pat.length && pat.length % 2 === 1 && pat.length >= 3 ? pat.length : 7
      onChangePattern(index, { ...pat, mode: 'palindrome-anywhere', length: oddLen, prefix: String(oddLen), palindromeLengthMode: pat.palindromeLengthMode ?? 'min' })
      return
    }
    if (nextMode === 'char-count') {
      const existing = parseCharCountSpec(pat.prefix, pat.charCounts, pat.caseSensitive)
      const fallback = existing.length > 0 ? existing : [{ char: 'a', count: 5 }]
      onChangePattern(index, { ...pat, mode: 'char-count', prefix: serializeCharCountSpec(fallback), charCounts: fallback, charCountComparator: pat.charCountComparator ?? 'at-least' })
      return
    }
    onChangePattern(index, { ...pat, mode: nextMode, prefix: pat.mode === 'char-count' || pat.mode === 'palindrome-anywhere' ? 'dead' : pat.prefix })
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

      <div className="p-3 rounded-md border border-sky-500/40 bg-sky-950/20 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="text-xs font-semibold text-sky-200">Quick Start with New Pattern:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
            <select value={quickMode} onChange={(e) => setQuickMode(e.target.value as 'prefix' | 'suffix' | 'both' | 'contains' | 'char-count' | 'palindrome-anywhere')} aria-label="New pattern mode" className="px-2 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100">
              <option value="prefix">Prefix (0x…)</option><option value="suffix">Suffix (…end)</option><option value="both">Prefix + Suffix</option>
              <option value="contains">Contains anywhere</option><option value="char-count">Character count (e.g. a:5+b:4)</option><option value="palindrome-anywhere">Palindrome substring (anywhere)</option>
            </select>
            {quickMode !== 'suffix' && (
              <input type="text" value={quickPrefix} onChange={(e) => setQuickPrefix(quickMode === 'char-count' || quickMode === 'palindrome-anywhere' ? e.target.value : normalizeInputCase(e.target.value, quickCase))} onKeyDown={(e) => { if (e.key === 'Enter' && canQuickStart) handleQuickStartNewPattern() }} aria-invalid={!quickPrefixVal.valid} placeholder={quickMode === 'palindrome-anywhere' ? 'Odd length L (e.g. 7 or 9)' : quickMode === 'char-count' ? 'Counts (e.g. a:5+b:4+9:6)' : 'Hex pattern (0-9, a-f)'} className={`w-44 px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!quickPrefixVal.valid ? 'border-rose-500' : 'border-slate-700'}`} />
            )}
            {(quickMode === 'suffix' || quickMode === 'both') && (
              <input type="text" value={quickSuffix} onChange={(e) => setQuickSuffix(normalizeInputCase(e.target.value, quickCase))} onKeyDown={(e) => { if (e.key === 'Enter' && canQuickStart) handleQuickStartNewPattern() }} aria-invalid={!quickSuffixVal.valid} placeholder="Hex suffix (0-9, a-f)" className={`w-40 px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!quickSuffixVal.valid ? 'border-rose-500' : 'border-slate-700'}`} />
            )}
            <input type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} value={quickLabel} onChange={(e) => setQuickLabel(e.target.value)} placeholder="Label (optional)" className="w-32 px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100" />
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer select-none">
              <input type="checkbox" checked={quickCase} onChange={(e) => setQuickCase(e.target.checked)} className="rounded border-slate-700 bg-slate-900 text-sky-400 cursor-pointer" /><span>EIP-55</span>
            </label>
            <button type="button" disabled={!canQuickStart} onClick={handleQuickStartNewPattern} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
              <Play className="w-3.5 h-3.5" /><span>Start with New Pattern</span>
            </button>
          </div>
        </div>
        {(quickPrefixVal.error || quickSuffixVal.error) && (
          <p role="alert" className="flex items-center gap-1.5 text-[11px] font-mono text-rose-400">
            <Ban className="w-3.5 h-3.5 shrink-0" /><span>{quickPrefixVal.error ?? quickSuffixVal.error}</span>
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-medium text-slate-300">Pattern Rules ({patterns.length}/{MAX_VANITY_PATTERNS}) — Any 1 match counts (OR logic)</span>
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

      <div className="p-2.5 rounded-md border border-slate-800 bg-slate-950/60 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-300">Add to watchlist target:</span>
          <input type="text" value={watchlistTarget} onChange={(e) => setWatchlistTarget(e.target.value)} aria-invalid={!watchlistVal.empty && !watchlistVal.valid} placeholder="0x target address (0-9, a-f only)…" className={`flex-1 min-w-[180px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!watchlistVal.empty && !watchlistVal.valid ? 'border-rose-500' : 'border-slate-800'}`} />
          <PickFromWallets value={watchlistTarget} evmOnly onSelect={(w) => { setWatchlistTarget(w.address); handleAddTargetToWatchlist(w.address, w.label, w.chain, false) }} />
          <button type="button" disabled={!/^0x[0-9a-fA-F]{40}$/.test(watchlistTarget.trim())} onClick={() => handleAddTargetToWatchlist(watchlistTarget, undefined, 'ethereum', false)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/80 border border-sky-500/50 hover:bg-sky-900/70 disabled:opacity-40 rounded cursor-pointer">
            <BookmarkPlus className="w-3.5 h-3.5 text-sky-400" /><span>Add to watchlist</span>
          </button>
          <button type="button" disabled={!/^0x[0-9a-fA-F]{40}$/.test(watchlistTarget.trim())} onClick={() => handleAddTargetToWatchlist(watchlistTarget, undefined, 'ethereum', true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
            <Play className="w-3.5 h-3.5" /><span>Start with Target Pattern</span>
          </button>
          {watchlistMsg && <span className="text-[11px] font-mono text-emerald-300">{watchlistMsg}</span>}
        </div>
        {!watchlistVal.empty && !watchlistVal.valid && watchlistVal.error && (
          <p role="alert" className="flex items-center gap-1 text-[11px] font-mono text-rose-400"><Ban className="w-3 h-3 shrink-0" /><span>{watchlistVal.error}</span></p>
        )}
      </div>

      <div className="space-y-2">
        {visiblePatterns.map((pat, index) => {
          const mode: VanityPatternMode = pat.mode ?? 'prefix', patId = pat.id || `pat-${index}`
          const compiled = validation.compiledPatterns.find((c) => c.id === patId), pStat = patternStats[patId] ?? { tested: 0, hits: 0 }
          const isRepeat = mode === 'repeat-start' || mode === 'repeat-anywhere', isMirrorOrSame = mode === 'mirror' || mode === 'same-ends'
          const pCheck = mode === 'char-count' || mode === 'palindrome-anywhere' ? { valid: true, error: null } : validateStrictHexInput(pat.prefix, { maxLength: MAX_VANITY_HEX_LENGTH, fieldName: `Pattern #${index + 1} prefix` })
          const sCheck = mode === 'suffix' || mode === 'both' ? validateStrictHexInput(pat.suffix, { maxLength: MAX_VANITY_HEX_LENGTH, fieldName: `Pattern #${index + 1} suffix` }) : { valid: true, error: null }
          const rowInvalidErr = pCheck.error ?? sCheck.error
          return (
            <div key={patId} className="p-2.5 rounded-md border border-slate-800 bg-slate-950/80 space-y-1.5">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                <div className="md:col-span-2">
                  <select disabled={disabled} value={mode} onChange={(e) => handleModeSelect(index, pat, e.target.value as VanityPatternMode)} className="w-full px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
                    {MODE_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </div>
                <div className="md:col-span-5 flex flex-wrap items-center gap-2">
                  {mode === 'char-count' && <VanityCharCountRow pattern={pat} effectiveSpeed={effectiveSpeed} disabled={disabled} onChange={(next) => onChangePattern(index, next)} />}
                  {mode === 'palindrome-anywhere' && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                      <span>Odd length L:</span>
                      <NumberStepperInput ariaLabel="Palindrome odd length" min={3} max={39} step={2} disabled={disabled} value={pat.length && pat.length % 2 === 1 ? pat.length : 7} onChange={(val) => { const odd = val % 2 === 0 ? Math.min(39, val + 1) : val; onChangePattern(index, { ...pat, length: odd, prefix: String(odd) }) }} compact className="w-24" />
                      <select disabled={disabled} value={pat.palindromeLengthMode ?? 'min'} onChange={(e) => onChangePattern(index, { ...pat, palindromeLengthMode: e.target.value as 'exact' | 'min' })} aria-label="Palindrome length mode" className="px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100">
                        <option value="min">At least ≥ L (odd)</option><option value="exact">Exact length L</option>
                      </select>
                    </div>
                  )}
                  {(mode === 'prefix' || mode === 'both' || mode === 'contains') && (
                    <input type="text" disabled={disabled} value={pat.prefix} onChange={(e) => onChangePattern(index, { ...pat, prefix: normalizeInputCase(e.target.value, pat.caseSensitive) })} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!pCheck.valid} placeholder={mode === 'contains' ? 'Substring (0-9, a-f)' : 'Prefix (0-9, a-f)'} className={`flex-1 min-w-[90px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />
                  )}
                  {(mode === 'suffix' || mode === 'both') && (
                    <input type="text" disabled={disabled} value={pat.suffix} onChange={(e) => onChangePattern(index, { ...pat, suffix: normalizeInputCase(e.target.value, pat.caseSensitive) })} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!sCheck.valid} placeholder="Suffix (0-9, a-f)" className={`flex-1 min-w-[90px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!sCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />
                  )}
                  {isRepeat && (
                    <>
                      <div className="flex items-center gap-1.5 text-xs text-slate-300">
                        <span>Run N:</span>
                        <NumberStepperInput ariaLabel="Repeat run length" min={4} max={8} step={1} disabled={disabled} value={pat.length ?? 4} onChange={(val) => onChangePattern(index, { ...pat, length: val })} compact className="w-24" />
                      </div>
                      <label className="flex items-center gap-1 text-xs text-slate-300 cursor-pointer">
                        <input type="checkbox" disabled={disabled} checked={Boolean(pat.freeChars)} onChange={(e) => onChangePattern(index, { ...pat, freeChars: e.target.checked })} /><span>Any char</span>
                      </label>
                      {!pat.freeChars && (
                        <input type="text" maxLength={1} disabled={disabled} value={pat.prefix.slice(0, 1)} onChange={(e) => onChangePattern(index, { ...pat, prefix: normalizeInputCase(e.target.value, pat.caseSensitive).slice(0, 1) })} aria-invalid={!pCheck.valid} placeholder="Hex" className={`w-16 px-2 py-1 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />
                      )}
                    </>
                  )}
                  {isMirrorOrSame && (
                    <>
                      <label className="flex items-center gap-1 text-xs text-slate-300 cursor-pointer">
                        <input type="checkbox" disabled={disabled} checked={Boolean(pat.freeChars)} onChange={(e) => onChangePattern(index, { ...pat, freeChars: e.target.checked })} /><span>Free chars</span>
                      </label>
                      {pat.freeChars ? (
                        <div className="flex items-center gap-1.5 text-xs text-slate-300">
                          <span>Len:</span>
                          <NumberStepperInput ariaLabel="Mirror or same-ends length" min={1} max={8} step={1} disabled={disabled} value={pat.length ?? 4} onChange={(val) => onChangePattern(index, { ...pat, length: val })} compact className="w-24" />
                        </div>
                      ) : (
                        <input type="text" disabled={disabled} value={pat.prefix} onChange={(e) => onChangePattern(index, { ...pat, prefix: normalizeInputCase(e.target.value, pat.caseSensitive).slice(0, 8) })} aria-invalid={!pCheck.valid} placeholder="Fixed prefix (0-9, a-f)" className={`flex-1 min-w-[96px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />
                      )}
                    </>
                  )}
                  <div className="relative flex-1 min-w-[135px]">
                    <Tag className="w-3 h-3 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} disabled={disabled} aria-label={`Pattern ${index + 1} label`} value={pat.label ?? ''} onChange={(e) => onChangePattern(index, { ...pat, label: e.target.value.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) })} placeholder="e.g. Daily spending" className="w-full pl-6 pr-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500" />
                  </div>
                </div>
                <div className="md:col-span-5 flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input type="checkbox" disabled={disabled} checked={Boolean(pat.caseSensitive)} onChange={(e) => onChangePattern(index, { ...pat, caseSensitive: e.target.checked })} /><span>EIP-55</span>
                  </label>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {rowInvalidErr ? <span className="text-rose-400">Invalid hex</span> : compiled ? `1 in ${compiled.oddsOneIn.toLocaleString()}` : 'Empty'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono tabular-nums text-slate-300">
                    Tested: <strong className="text-sky-300">{pStat.tested.toLocaleString()}</strong> · Hits: <strong className={pStat.hits > 0 ? 'text-emerald-400' : 'text-slate-400'}>{pStat.hits}</strong>
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <button type="button" disabled={!compiled || Boolean(rowInvalidErr)} onClick={() => onStartWithPatterns([pat])} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-30 rounded cursor-pointer"><Play className="w-3 h-3" /><span>Start</span></button>
                    <button type="button" disabled={disabled || patterns.length <= 1} onClick={() => onRemovePattern(index)} className="p-1 text-slate-400 hover:text-rose-400 disabled:opacity-30 cursor-pointer" aria-label={`Remove pattern ${index + 1}`}><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              </div>
              {rowInvalidErr && (
                <p role="alert" className="flex items-center gap-1 text-[11px] font-mono text-rose-400"><Ban className="w-3 h-3 shrink-0" /><span>{rowInvalidErr}</span></p>
              )}
            </div>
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

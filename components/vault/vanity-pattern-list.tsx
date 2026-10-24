// components/vault/vanity-pattern-list.tsx — Per-pattern vanity mode builder with EIP-55 toggle, odds, and red warning banner
'use client'

import { AlertTriangle, Plus, Trash2 } from 'lucide-react'
import {
  formatDurationEta, MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERNS, MIN_VANITY_WORKERS,
  MAX_VANITY_WORKERS, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
  type VanityPatternInput, type VanityPatternMode, type VanityPerPatternCounters, type VanitySearchConfigValidation,
} from '@/lib/vanity'

interface VanityPatternListProps {
  patterns: VanityPatternInput[]
  onChangePattern: (index: number, next: VanityPatternInput) => void
  onAddPattern: () => void
  onRemovePattern: (index: number) => void
  workerCount: number
  onChangeWorkerCount: (count: number) => void
  validation: VanitySearchConfigValidation
  effectiveSpeed: number
  patternStats?: VanityPerPatternCounters
  disabled: boolean
}

const MODE_OPTIONS: Array<{ value: VanityPatternMode; label: string }> = [
  { value: 'prefix', label: 'Prefix (0x…)' },
  { value: 'suffix', label: 'Suffix (…end)' },
  { value: 'both', label: 'Prefix + Suffix' },
  { value: 'contains', label: 'Contains anywhere' },
  { value: 'repeat-start', label: 'Repeated run (at start)' },
  { value: 'repeat-anywhere', label: 'Repeated run (anywhere)' },
  { value: 'mirror', label: 'Mirror (reversed prefix)' },
  { value: 'same-ends', label: 'Same prefix & suffix' },
]

export const VanityPatternList = ({
  patterns, onChangePattern, onAddPattern, onRemovePattern, workerCount, onChangeWorkerCount, validation, effectiveSpeed, patternStats = {}, disabled,
}: VanityPatternListProps): React.ReactElement => {
  const cleanHex = (val: string, keepCase?: boolean): string => {
    const raw = val.replace(/[^0-9a-fA-F]/g, '').slice(0, MAX_VANITY_HEX_LENGTH)
    return keepCase ? raw : raw.toLowerCase()
  }
  const meanSeconds = validation.combinedExpectedAttempts / Math.max(1, effectiveSpeed)
  const medianSeconds = meanSeconds * 0.693
  const showRedWarning = validation.exceedsWarningThreshold || meanSeconds > WARN_EXPECTED_SECONDS

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-medium text-slate-300">Pattern Rules ({patterns.length}/{MAX_VANITY_PATTERNS}) — Any 1 match counts</span>
          <p className="text-[11px] text-slate-400">Select mode per pattern. Enable EIP-55 Case to double odds per letter (a–f / A–F).</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <span>Workers ({MIN_VANITY_WORKERS}–{MAX_VANITY_WORKERS}):</span>
            <input
              type="number" min={MIN_VANITY_WORKERS} max={MAX_VANITY_WORKERS} disabled={disabled} value={workerCount}
              onChange={(e) => onChangeWorkerCount(Math.max(MIN_VANITY_WORKERS, Math.min(MAX_VANITY_WORKERS, Number(e.target.value) || 1)))}
              className="w-14 px-2 py-1 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100"
            />
          </label>
          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={onAddPattern} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /><span>Add Pattern</span>
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {patterns.map((pat, index) => {
          const mode: VanityPatternMode = pat.mode ?? 'prefix'
          const patId = pat.id || `pat-${index}`
          const compiled = validation.compiledPatterns.find((c) => c.id === patId)
          const pStat = patternStats[patId] ?? { tested: 0, hits: 0 }
          const isRepeat = mode === 'repeat-start' || mode === 'repeat-anywhere'
          const isMirrorOrSame = mode === 'mirror' || mode === 'same-ends'
          return (
            <div key={patId} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 rounded-md border border-slate-800 bg-slate-950/80">
              <div className="md:col-span-3">
                <select disabled={disabled} value={mode} onChange={(e) => onChangePattern(index, { ...pat, mode: e.target.value as VanityPatternMode })} className="w-full px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
                  {MODE_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              <div className="md:col-span-4 flex flex-wrap items-center gap-2">
                {(mode === 'prefix' || mode === 'both' || mode === 'contains') && (
                  <input type="text" disabled={disabled} value={pat.prefix} onChange={(e) => onChangePattern(index, { ...pat, prefix: cleanHex(e.target.value, pat.caseSensitive) })} placeholder={mode === 'contains' ? 'Substring (e.g. dead)' : 'Prefix (e.g. dead)'} className="flex-1 min-w-[100px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100" />
                )}
                {(mode === 'suffix' || mode === 'both') && (
                  <input type="text" disabled={disabled} value={pat.suffix} onChange={(e) => onChangePattern(index, { ...pat, suffix: cleanHex(e.target.value, pat.caseSensitive) })} placeholder="Suffix (e.g. beef)" className="flex-1 min-w-[100px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100" />
                )}
                {isRepeat && (
                  <>
                    <label className="flex items-center gap-1 text-xs text-slate-300">
                      <span>Run N (4–8):</span>
                      <input type="number" min={4} max={8} disabled={disabled} value={pat.length ?? 4} onChange={(e) => onChangePattern(index, { ...pat, length: Math.max(4, Math.min(8, Number(e.target.value) || 4)) })} className="w-14 px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100" />
                    </label>
                    <label className="flex items-center gap-1 text-xs text-slate-300 cursor-pointer">
                      <input type="checkbox" disabled={disabled} checked={Boolean(pat.freeChars)} onChange={(e) => onChangePattern(index, { ...pat, freeChars: e.target.checked })} /><span>Any char</span>
                    </label>
                    {!pat.freeChars && (
                      <input type="text" maxLength={1} disabled={disabled} value={pat.prefix.slice(0, 1)} onChange={(e) => onChangePattern(index, { ...pat, prefix: cleanHex(e.target.value, pat.caseSensitive).slice(0, 1) })} placeholder="Hex char" className="w-20 px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100" />
                    )}
                  </>
                )}
                {isMirrorOrSame && (
                  <>
                    <label className="flex items-center gap-1 text-xs text-slate-300 cursor-pointer">
                      <input type="checkbox" disabled={disabled} checked={Boolean(pat.freeChars)} onChange={(e) => onChangePattern(index, { ...pat, freeChars: e.target.checked })} /><span>Free chars</span>
                    </label>
                    {pat.freeChars ? (
                      <label className="flex items-center gap-1 text-xs text-slate-300">
                        <span>Len (1–8):</span>
                        <input type="number" min={1} max={8} disabled={disabled} value={pat.length ?? 4} onChange={(e) => onChangePattern(index, { ...pat, length: Math.max(1, Math.min(8, Number(e.target.value) || 4)) })} className="w-14 px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100" />
                      </label>
                    ) : (
                      <input type="text" disabled={disabled} value={pat.prefix} onChange={(e) => onChangePattern(index, { ...pat, prefix: cleanHex(e.target.value, pat.caseSensitive).slice(0, 8) })} placeholder="Fixed prefix (e.g. abcd)" className="flex-1 min-w-[110px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100" />
                    )}
                  </>
                )}
              </div>
              <div className="md:col-span-5 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input type="checkbox" disabled={disabled} checked={Boolean(pat.caseSensitive)} onChange={(e) => onChangePattern(index, { ...pat, caseSensitive: e.target.checked })} /><span>EIP-55</span>
                </label>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">{compiled ? `1 in ${compiled.oddsOneIn.toLocaleString()}` : 'Empty'}</span>
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono tabular-nums text-slate-300" title="Worker-computed per-pattern candidates tested and hits">
                  Tested: <strong className="text-sky-300">{pStat.tested.toLocaleString()}</strong> · Hits: <strong className={pStat.hits > 0 ? 'text-emerald-400' : 'text-slate-400'}>{pStat.hits}</strong>
                </span>
                <button type="button" disabled={disabled || patterns.length <= 1} onClick={() => onRemovePattern(index)} className="p-1 text-slate-400 hover:text-rose-400 disabled:opacity-30 cursor-pointer" aria-label={`Remove pattern ${index + 1}`}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-md border border-slate-800 bg-slate-950/60 text-xs font-mono">
        <div>
          <span className="text-slate-400">Combined Expected Attempts: </span>
          <strong className="text-sky-300">1 in {validation.combinedExpectedAttempts.toLocaleString()}</strong>
          <span className="text-slate-500 ml-2">(Max eff. hex: {validation.maxHexChars.toFixed(2)})</span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span>Mean time: <strong className="text-emerald-300">{formatDurationEta(meanSeconds)}</strong></span>
          <span>Median (0.693×): <strong className="text-sky-300">{formatDurationEta(medianSeconds)}</strong></span>
        </div>
      </div>

      {showRedWarning && (
        <div className="flex items-start gap-2.5 p-3 text-xs text-rose-200 bg-rose-950/40 border border-rose-500/50 rounded-md">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold text-rose-300">High Difficulty Warning:</strong>{' '}
            Pattern exceeds {WARN_VANITY_HEX_LENGTH} effective hex characters ({validation.maxHexChars.toFixed(2)}) or 10 hours expected time ({formatDurationEta(meanSeconds)} mean).
          </div>
        </div>
      )}
    </div>
  )
}

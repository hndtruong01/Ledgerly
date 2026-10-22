// components/vault/vanity-pattern-list.tsx — Match mode selector, multi-pattern list (up to 10), repeating-char option, per-pattern odds, and >8 hex warning
'use client'

import { AlertTriangle, Cpu, Plus, Repeat, Trash2 } from 'lucide-react'
import {
  clampWorkerCount,
  MAX_VANITY_HEX_LENGTH,
  MAX_VANITY_PATTERNS,
  MAX_VANITY_WORKERS,
  MIN_VANITY_WORKERS,
  WARN_VANITY_HEX_LENGTH,
  type VanityMatchMode,
  type VanityPatternInput,
  type VanityRepeatingConfig,
  type VanitySearchConfigValidation,
} from '@/lib/vanity'

interface VanityPatternListProps {
  mode: VanityMatchMode
  onChangeMode: (mode: VanityMatchMode) => void
  patterns: VanityPatternInput[]
  onChangePattern: (index: number, next: VanityPatternInput) => void
  onAddPattern: () => void
  onRemovePattern: (index: number) => void
  repeating: VanityRepeatingConfig
  onChangeRepeating: (next: VanityRepeatingConfig) => void
  workerCount: number
  onChangeWorkerCount: (count: number) => void
  validation: VanitySearchConfigValidation
  disabled: boolean
}

const MATCH_MODES: ReadonlyArray<{ id: VanityMatchMode; label: string; hint: string }> = [
  { id: 'prefix', label: 'Prefix', hint: '0x<hex>…' },
  { id: 'suffix', label: 'Suffix', hint: '…<hex>' },
  { id: 'either', label: 'Either', hint: 'Prefix OR Suffix' },
  { id: 'both', label: 'Both', hint: 'Prefix AND Suffix' },
]

export const VanityPatternList = ({
  mode, onChangeMode, patterns, onChangePattern, onAddPattern, onRemovePattern,
  repeating, onChangeRepeating, workerCount, onChangeWorkerCount, validation, disabled,
}: VanityPatternListProps): React.ReactElement => {
  const oddsMap = new Map(validation.compiledPatterns.map((c) => [c.id, c]))

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-6 space-y-1.5">
          <label className="block text-xs font-medium text-slate-300">Match Mode</label>
          <div className="grid grid-cols-4 gap-1.5 bg-slate-950 p-1 border border-slate-800 rounded-lg">
            {MATCH_MODES.map((m) => (
              <button
                key={m.id} type="button" disabled={disabled} onClick={() => onChangeMode(m.id)}
                title={m.hint}
                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  mode === m.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="md:col-span-4 space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Repeat className="w-3.5 h-3.5 text-sky-400" />
            <span>Repeating Characters Option</span>
          </label>
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5">
            <input
              type="checkbox" disabled={disabled} checked={repeating.enabled}
              onChange={(e) => onChangeRepeating({ ...repeating, enabled: e.target.checked })}
              className="rounded border-slate-700 bg-slate-900 text-sky-400 focus:ring-0 cursor-pointer"
            />
            <span className="text-xs text-slate-300">Run of</span>
            <input
              type="number" min={2} max={MAX_VANITY_HEX_LENGTH} disabled={disabled || !repeating.enabled}
              value={repeating.length}
              onChange={(e) => onChangeRepeating({ ...repeating, length: Math.max(2, Math.min(MAX_VANITY_HEX_LENGTH, Number(e.target.value) || 5)) })}
              className="w-14 px-2 py-0.5 text-xs font-mono text-center bg-slate-900 border border-slate-700 rounded text-slate-100"
            />
            <span className="text-[11px] font-mono text-slate-400 truncate">
              {repeating.enabled ? `1 in ${validation.repeatingOddsOneIn.toLocaleString()}` : 'Identical hex'}
            </span>
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-sky-400" />
            <span>Workers ({MIN_VANITY_WORKERS}–{MAX_VANITY_WORKERS})</span>
          </label>
          <input
            type="number" min={MIN_VANITY_WORKERS} max={MAX_VANITY_WORKERS} disabled={disabled}
            value={workerCount} onChange={(e) => onChangeWorkerCount(clampWorkerCount(Number(e.target.value)))}
            className="w-full px-3 py-1.5 font-mono text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">
            Multi-Pattern List ({patterns.length} / {MAX_VANITY_PATTERNS} max · Hex 0-9, a-f only)
          </span>
          <button
            type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={onAddPattern}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-sky-300 bg-sky-950/50 border border-sky-700/60 rounded hover:bg-sky-900/50 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /><span>Add Pattern</span>
          </button>
        </div>

        <div className="space-y-2">
          {patterns.map((pat, idx) => {
            const patId = pat.id || `pat-${idx}`
            const compiled = oddsMap.get(patId)
            const showPrefix = mode !== 'suffix'
            const showSuffix = mode !== 'prefix'
            return (
              <div key={patId} className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-slate-950/90 border border-slate-800 rounded-lg p-2">
                <span className="text-xs font-mono text-slate-500 w-6 text-center">#{idx + 1}</span>
                {showPrefix && (
                  <div className="flex items-center flex-1 bg-slate-900 border border-slate-800 rounded px-2.5 py-1 focus-within:border-sky-500">
                    <span className="font-mono text-xs text-slate-500 mr-1">0x</span>
                    <input
                      type="text" disabled={disabled} maxLength={MAX_VANITY_HEX_LENGTH} value={pat.prefix}
                      onChange={(e) => onChangePattern(idx, { ...pat, prefix: e.target.value })}
                      placeholder={mode === 'either' ? 'prefix or single hex (e.g. dead)' : 'prefix (e.g. dead)'}
                      className="w-full bg-transparent font-mono text-xs text-slate-100 focus:outline-none"
                    />
                  </div>
                )}
                {showSuffix && (
                  <div className="flex items-center flex-1 bg-slate-900 border border-slate-800 rounded px-2.5 py-1 focus-within:border-sky-500">
                    <span className="font-mono text-xs text-slate-500 mr-1">…</span>
                    <input
                      type="text" disabled={disabled} maxLength={MAX_VANITY_HEX_LENGTH} value={pat.suffix}
                      onChange={(e) => onChangePattern(idx, { ...pat, suffix: e.target.value })}
                      placeholder={mode === 'either' ? 'optional suffix (e.g. beef)' : 'suffix (e.g. beef)'}
                      className="w-full bg-transparent font-mono text-xs text-slate-100 focus:outline-none"
                    />
                  </div>
                )}
                <div className="px-2.5 py-1 rounded bg-slate-900/80 border border-slate-800 text-[11px] font-mono tabular-nums text-slate-300 min-w-[140px] text-right">
                  {compiled ? `Odds: 1 in ${compiled.oddsOneIn.toLocaleString()}` : 'Empty pattern'}
                </div>
                <button
                  type="button" disabled={disabled || patterns.length <= 1} onClick={() => onRemovePattern(idx)}
                  title="Remove pattern"
                  className="p-1.5 text-slate-500 hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {validation.exceedsWarningThreshold && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-950/30 border border-amber-700/70 text-xs text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <div>
            <span className="font-semibold">High Complexity Warning (&gt;{WARN_VANITY_HEX_LENGTH} Combined Hex Characters): </span>
            <span>
              A pattern requires {validation.maxHexChars} combined hex characters (1 in {Math.pow(16, validation.maxHexChars).toLocaleString()}).
              Difficulty grows by 16× per hex character and may take hours or days to match.
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

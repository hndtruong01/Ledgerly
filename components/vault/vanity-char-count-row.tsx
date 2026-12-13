// components/vault/vanity-char-count-row.tsx — Editor for Vanity "Character count" mode with immediate 0-9a-f validation, At-least/Exact toggle, multinomial probability, 2^160 count, and ETA
'use client'

import { AlertTriangle, Ban, Plus, X } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import { VanityOddsReadout } from '@/components/vault/vanity-odds-display'
import {
  formatDurationEta,
  parseCharCountSpec,
  serializeCharCountSpec,
  validateCharCountTargets,
  type VanityCharCountComparator,
  type VanityCharCountTarget,
  type VanityPatternInput,
} from '@/lib/vanity'

const HEX_CHARS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd', 'e', 'f']

interface VanityCharCountRowProps {
  pattern: VanityPatternInput
  effectiveSpeed: number
  disabled: boolean
  onChange: (next: VanityPatternInput) => void
}

export const VanityCharCountRow = ({
  pattern,
  effectiveSpeed,
  disabled,
  onChange,
}: VanityCharCountRowProps): React.ReactElement => {
  const caseSensitive = Boolean(pattern.caseSensitive)
  const comparator: VanityCharCountComparator = pattern.charCountComparator === 'exact' ? 'exact' : 'at-least'
  const targets: VanityCharCountTarget[] =
    Array.isArray(pattern.charCounts) && pattern.charCounts.length > 0
      ? pattern.charCounts
      : parseCharCountSpec(pattern.prefix, undefined, caseSensitive).length > 0
        ? parseCharCountSpec(pattern.prefix, undefined, caseSensitive)
        : [{ char: 'a', count: 5 }]

  const validation = validateCharCountTargets(targets, comparator, caseSensitive)
  const meanSeconds = validation.valid ? validation.oddsOneIn / Math.max(1, effectiveSpeed) : 0

  const isAutoLabel = pattern.labelAuto === true || (pattern.labelAuto === undefined && Boolean(pattern.label) && (pattern.id.startsWith('design-') || pattern.id.startsWith('quick-')))

  const applyTargets = (nextTargets: VanityCharCountTarget[], nextComparator: VanityCharCountComparator = comparator): void => {
    onChange({
      ...pattern,
      mode: 'char-count',
      prefix: serializeCharCountSpec(nextTargets),
      charCounts: nextTargets,
      charCountComparator: nextComparator,
      ...(isAutoLabel ? { label: '', labelAuto: false } : {}),
    })
  }

  const handleUpdateTarget = (idx: number, patch: Partial<VanityCharCountTarget>): void => {
    const next = targets.map((t, i) => {
      if (i !== idx) return t
      const rawChar = patch.char !== undefined ? patch.char.slice(0, 1) : t.char
      const nextChar = caseSensitive ? rawChar : rawChar.toLowerCase()
      const cleanCount = patch.count !== undefined ? Math.max(1, Math.min(40, Math.floor(patch.count))) : t.count
      return { char: nextChar, count: cleanCount }
    })
    applyTargets(next)
  }

  const handleAddTargetChar = (): void => {
    const used = new Set(targets.map((t) => t.char.toLowerCase()))
    const nextUnused = HEX_CHARS.find((c) => !used.has(c)) ?? '0'
    applyTargets([...targets, { char: nextUnused, count: 4 }])
  }

  const handleRemoveTarget = (idx: number): void => {
    if (targets.length <= 1) return
    applyTargets(targets.filter((_, i) => i !== idx))
  }

  return (
    <div className="w-full space-y-2 rounded-md border border-slate-800/90 bg-slate-950/90 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {targets.map((target, idx) => {
            const isCharValid = /^[0-9a-fA-F]$/.test(target.char)
            return (
              <div
                key={`target-${idx}`}
                className={`inline-flex items-center gap-1 rounded border bg-slate-900 px-2 py-1 text-xs ${
                  isCharValid ? 'border-slate-700' : 'border-rose-500'
                }`}
              >
                <span className="text-[11px] text-slate-400">{comparator === 'exact' ? '=' : '≥'}</span>
                <NumberStepperInput
                  ariaLabel={`Target count for hex ${target.char || idx + 1}`}
                  min={1}
                  max={40}
                  step={1}
                  disabled={disabled}
                  value={target.count}
                  onChange={(val) => handleUpdateTarget(idx, { count: val })}
                  compact
                  className="w-20"
                />
                <span className="text-[11px] text-slate-400">of</span>
                <input
                  type="text"
                  maxLength={1}
                  disabled={disabled}
                  aria-label={`Hex character ${idx + 1}`}
                  aria-invalid={!isCharValid}
                  value={target.char}
                  onChange={(e) => handleUpdateTarget(idx, { char: e.target.value })}
                  placeholder="a"
                  className={`w-10 sm:w-8 min-h-[44px] sm:min-h-0 text-center rounded border bg-slate-950 px-1 py-0.5 font-mono text-base sm:text-xs font-semibold ${
                    isCharValid ? 'border-slate-700 text-sky-300' : 'border-rose-500 text-rose-300'
                  }`}
                />
                {targets.length > 1 && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveTarget(idx)}
                    aria-label={`Remove character target ${target.char}`}
                    className="p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )
          })}
          {targets.length < 16 && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleAddTargetChar}
              className="inline-flex items-center gap-1 rounded border border-sky-700/60 bg-sky-950/40 px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-900/40 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>+ Hex char</span>
            </button>
          )}
        </div>

        <div className="inline-flex items-center rounded border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
          <button
            type="button"
            disabled={disabled}
            onClick={() => applyTargets(targets, 'at-least')}
            className={`px-2 py-0.5 rounded cursor-pointer ${comparator === 'at-least' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-slate-100'}`}
          >
            At least N (≥)
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => applyTargets(targets, 'exact')}
            className={`px-2 py-0.5 rounded cursor-pointer ${comparator === 'exact' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-slate-100'}`}
          >
            Exactly N (=)
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300 pt-1 border-t border-slate-800/80">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            Requested sum:{' '}
            <strong className={validation.totalRequestedPositions > 40 ? 'text-rose-400' : 'text-slate-100'}>
              {validation.totalRequestedPositions}/40 positions
            </strong>
          </span>
          {validation.valid && (
            <>
              <span>
                Multinomial P:{' '}
                <strong className="text-sky-300">
                  {validation.probability >= 0.001
                    ? `${(validation.probability * 100).toFixed(4)}%`
                    : validation.probability.toExponential(3)}
                </strong>
              </span>
              <VanityOddsReadout oddsOneIn={validation.oddsOneIn} probability={validation.probability} oddsPrefixLabel="Expected:" />
              <span>
                Est. time: <strong className="text-emerald-300">{formatDurationEta(meanSeconds)}</strong>
              </span>
            </>
          )}
        </div>
      </div>

      {!validation.valid && validation.error && (
        <div role="alert" className="flex items-center gap-1.5 text-[11px] font-mono text-rose-400">
          <Ban className="w-3.5 h-3.5 shrink-0" />
          <span>{validation.error}</span>
        </div>
      )}
      {validation.valid && validation.warning && (
        <div className="flex items-center gap-1.5 text-[11px] text-amber-300 bg-amber-950/40 border border-amber-700/50 rounded px-2 py-1">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          <span>{validation.warning}</span>
        </div>
      )}
    </div>
  )
}

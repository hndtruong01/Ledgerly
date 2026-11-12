// components/vault/vanity-pattern-row.tsx — Single vanity pattern row with shared feasibility bar, plain-language odds + ETA, and Hits flash
'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Ban, Play, Tag, Trash2 } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import { VanityCharCountRow } from '@/components/vault/vanity-char-count-row'
import { VanityFeasibilityBar } from '@/components/vault/vanity-feasibility-bar'
import { VanityFixedPositionsPicker } from '@/components/vault/vanity-fixed-positions-picker'
import { VanityMultiAndRow } from '@/components/vault/vanity-multi-and-row'
import { parseFixedPositionsSpec, serializeFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { validateStrictHexInput } from '@/lib/vanity-hex-words'
import { computePatternPositionCount, feasibilityForPattern } from '@/lib/vanity-positions'
import {
  formatDurationEta, MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERN_LABEL_LENGTH,
  type CompiledVanityPattern, type VanityPatternCounter, type VanityPatternInput, type VanityPatternMode,
} from '@/lib/vanity-rules'

export const MODE_OPTIONS: ReadonlyArray<{ value: VanityPatternMode; label: string }> = [
  { value: 'prefix', label: 'Prefix (0x…)' },
  { value: 'suffix', label: 'Suffix (…end)' },
  { value: 'both', label: 'Prefix + Suffix' },
  { value: 'contains', label: 'Contains anywhere' },
  { value: 'multi-substring-and', label: 'Multi-substring AND (all present)' },
  { value: 'fixed-positions', label: 'Fixed positions (specific slots)' },
  { value: 'char-count', label: 'Character count (any position)' },
  { value: 'palindrome-anywhere', label: 'Palindrome substring (anywhere)' },
  { value: 'repeat-start', label: 'Repeated run (at start)' },
  { value: 'repeat-anywhere', label: 'Repeated run (anywhere)' },
  { value: 'mirror', label: 'Mirror (reversed prefix)' },
  { value: 'same-ends', label: 'Same prefix & suffix' },
]

const isVanityPatternMode = (v: string): v is VanityPatternMode =>
  MODE_OPTIONS.some((m) => m.value === v)

interface VanityPatternRowProps {
  index: number; pattern: VanityPatternInput; compiled?: CompiledVanityPattern; pStat: VanityPatternCounter
  canRemove: boolean; disabled: boolean; effectiveSpeed: number
  confirmedOver9?: boolean; onChangeConfirmedOver9?: (confirmed: boolean) => void
  onChangePattern: (index: number, next: VanityPatternInput) => void
  onRemovePattern: (index: number) => void
  onStartWithPattern: (pat: VanityPatternInput) => void
  onStartCurrent: () => void
}

const VanityPatternRowInner = ({
  index, pattern, compiled, pStat, canRemove, disabled, effectiveSpeed,
  confirmedOver9 = false, onChangeConfirmedOver9,
  onChangePattern, onRemovePattern, onStartWithPattern, onStartCurrent,
}: VanityPatternRowProps): React.ReactElement => {
  const mode: VanityPatternMode = pattern.mode ?? 'prefix'
  const isRepeat = mode === 'repeat-start' || mode === 'repeat-anywhere'
  const isMirrorOrSame = mode === 'mirror' || mode === 'same-ends'
  const isSpecialMode = mode === 'char-count' || mode === 'palindrome-anywhere' || mode === 'fixed-positions' || mode === 'multi-substring-and'
  const isFeasibilityRow =
    mode === 'fixed-positions' ||
    mode === 'prefix' ||
    mode === 'suffix' ||
    mode === 'both' ||
    mode === 'contains' ||
    mode === 'multi-substring-and'

  const prevHitsRef = useRef<number>(pStat.hits)
  const [hitsFlashing, setHitsFlashing] = useState<boolean>(false)

  useEffect(() => {
    if (pStat.hits > prevHitsRef.current) {
      prevHitsRef.current = pStat.hits
      const startTimer = window.setTimeout(() => setHitsFlashing(true), 0)
      const endTimer = window.setTimeout(() => setHitsFlashing(false), 320)
      return () => { window.clearTimeout(startTimer); window.clearTimeout(endTimer) }
    }
    prevHitsRef.current = pStat.hits
    return undefined
  }, [pStat.hits])

  const pCheck = isSpecialMode
    ? { valid: true, error: null }
    : validateStrictHexInput(pattern.prefix, { maxLength: isRepeat ? 1 : MAX_VANITY_HEX_LENGTH, fieldName: `Pattern #${index + 1} ${isRepeat ? 'character' : 'prefix'}` })
  const sCheck = mode === 'suffix' || mode === 'both'
    ? validateStrictHexInput(pattern.suffix, { maxLength: MAX_VANITY_HEX_LENGTH, fieldName: `Pattern #${index + 1} suffix` })
    : { valid: true, error: null }
  const rowInvalidErr = pCheck.error ?? sCheck.error

  const normalizeHex = (v: string): string => v.trim().replace(/^0x/i, '').slice(0, MAX_VANITY_HEX_LENGTH)
  const isAutoLabel = pattern.labelAuto === true || (pattern.labelAuto === undefined && Boolean(pattern.label) && (pattern.id.startsWith('design-') || pattern.id.startsWith('quick-')))
  const clearAuto = (next: VanityPatternInput): VanityPatternInput => (isAutoLabel ? { ...next, label: '', labelAuto: false } : next)

  const handleModeChange = (rawVal: string): void => {
    if (!isVanityPatternMode(rawVal)) return
    const nextMode = rawVal
    if (nextMode === 'fixed-positions') {
      onChangePattern(index, clearAuto({ ...pattern, mode: 'fixed-positions', fixedPositions: pattern.fixedPositions ?? { 0: 'a', 39: 'f' }, prefix: '0:a,39:f' }))
      return
    }
    if (nextMode === 'multi-substring-and') {
      onChangePattern(index, clearAuto({ ...pattern, mode: 'multi-substring-and', substrings: pattern.substrings ?? ['cafe', 'babe'], prefix: 'cafe+babe' }))
      return
    }
    if (nextMode === 'palindrome-anywhere') {
      onChangePattern(index, clearAuto({ ...pattern, mode: 'palindrome-anywhere', length: 7, prefix: '7', palindromeLengthMode: 'min' }))
      return
    }
    if (nextMode === 'char-count') {
      onChangePattern(index, clearAuto({ ...pattern, mode: 'char-count', prefix: 'a:5', charCounts: [{ char: 'a', count: 5 }], charCountComparator: 'at-least' }))
      return
    }
    if (nextMode === 'repeat-start' || nextMode === 'repeat-anywhere') {
      const charVal = (pattern.prefix || '0').replace(/^0x/i, '').slice(0, 1) || '0'
      onChangePattern(index, clearAuto({ ...pattern, mode: nextMode, prefix: pattern.freeChars ? '' : charVal, length: pattern.length ?? 4 }))
      return
    }
    onChangePattern(index, clearAuto({ ...pattern, mode: nextMode, prefix: isSpecialMode ? 'dead' : pattern.prefix }))
  }

  const targetCount = pattern.targetMatches ?? 0
  const isTargetMet = targetCount > 0 && pStat.hits >= targetCount
  const repeatCharValue = pattern.freeChars ? '' : pattern.prefix.slice(0, 1)
  const parsedFixedPos = pattern.fixedPositions ?? parseFixedPositionsSpec(pattern.prefix)

  const positionCount = useMemo(() => computePatternPositionCount(pattern, compiled), [pattern, compiled])
  const rowFeasibility = useMemo(
    () =>
      compiled && !rowInvalidErr && isFeasibilityRow
        ? feasibilityForPattern({
            probability: compiled.probability,
            positionCount,
            speed: effectiveSpeed,
            confirmed: confirmedOver9,
          })
        : null,
    [compiled, rowInvalidErr, isFeasibilityRow, positionCount, effectiveSpeed, confirmedOver9]
  )

  return (
    <div className="p-2.5 rounded-md border border-slate-800 bg-slate-950/80 space-y-1.5">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
        <div className="md:col-span-2">
          <select disabled={disabled} value={mode} onChange={(e) => handleModeChange(e.target.value)} className="w-full px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
            {MODE_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>

        <div className="md:col-span-6 flex flex-wrap items-center gap-2">
          {mode === 'fixed-positions' && (
            <VanityFixedPositionsPicker
              positions={Object.keys(parsedFixedPos).length > 0 ? parsedFixedPos : { 0: 'a', 39: 'f' }}
              caseSensitive={Boolean(pattern.caseSensitive)}
              effectiveSpeed={effectiveSpeed}
              disabled={disabled}
              onChange={(nextPos) => onChangePattern(index, clearAuto({ ...pattern, fixedPositions: nextPos, prefix: serializeFixedPositionsSpec(nextPos) }))}
            />
          )}
          {mode === 'multi-substring-and' && (
            <VanityMultiAndRow pattern={pattern} effectiveSpeed={effectiveSpeed} disabled={disabled} onChange={(next) => onChangePattern(index, clearAuto(next))} />
          )}
          {mode === 'char-count' && <VanityCharCountRow pattern={pattern} effectiveSpeed={effectiveSpeed} disabled={disabled} onChange={(next) => onChangePattern(index, clearAuto(next))} />}
          {mode === 'palindrome-anywhere' && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span>Odd length L:</span>
              <NumberStepperInput ariaLabel="Palindrome odd length" min={3} max={39} step={2} disabled={disabled} value={pattern.length ?? 7} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val, prefix: String(val) }))} compact className="w-24" />
              <select disabled={disabled} value={pattern.palindromeLengthMode ?? 'min'} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, palindromeLengthMode: e.target.value === 'exact' ? 'exact' : 'min' }))} className="px-2 py-1 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
                <option value="min">At least ≥ L</option><option value="exact">Exact length L</option>
              </select>
            </div>
          )}
          {(mode === 'prefix' || mode === 'both' || mode === 'contains') && (
            <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!pCheck.valid} placeholder={mode === 'contains' ? 'Substring (0-9, a-f)' : 'Prefix (0-9, a-f)'} className={`flex-1 min-w-[90px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />
          )}
          {(mode === 'suffix' || mode === 'both') && (
            <input type="text" disabled={disabled} value={pattern.suffix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, suffix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!sCheck.valid} placeholder="Suffix (0-9, a-f)" className={`flex-1 min-w-[90px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!sCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />
          )}
          {isRepeat && (
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-300">
              <label className="inline-flex items-center gap-1.5">
                <span>Run N:</span>
                <NumberStepperInput ariaLabel="Repeat run length" min={3} max={8} step={1} disabled={disabled} value={pattern.length ?? 4} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val }))} compact className="w-24" />
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>Character:</span>
                <input type="text" maxLength={1} disabled={disabled} aria-label="Repeated hex character" value={repeatCharValue} onChange={(e) => { const nextCh = normalizeHex(e.target.value).slice(0, 1); onChangePattern(index, clearAuto({ ...pattern, prefix: nextCh, freeChars: nextCh.length === 0 })) }} placeholder="Any" className={`w-12 px-2 py-1 text-xs font-mono text-center bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />
              </label>
            </div>
          )}
          {isMirrorOrSame && !pattern.freeChars && (
            <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value).slice(0, 8) }))} aria-invalid={!pCheck.valid} placeholder="Fixed prefix (0-9, a-f)" className={`flex-1 min-w-[96px] px-2.5 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />
          )}

          <div className="relative flex-1 min-w-[130px]">
            <Tag className="w-3 h-3 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} disabled={disabled} value={pattern.label ?? ''} onChange={(e) => onChangePattern(index, { ...pattern, label: e.target.value.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH), labelAuto: false })} placeholder="Label (optional)" className="w-full pl-6 pr-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500" />
          </div>
        </div>

        <div className="md:col-span-4 flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 text-[11px] text-slate-300" title="Goals override the global match count, the run stops when every goal is met, patterns without a goal don't count.">
            <span>Pattern goal</span>
            <input type="number" min={0} max={1000} disabled={disabled} value={pattern.targetMatches ?? ''} onChange={(e) => { const val = e.target.value === '' ? undefined : Math.max(0, Number.parseInt(e.target.value, 10)); onChangePattern(index, { ...pattern, targetMatches: val }) }} placeholder="No goal" className="w-16 px-1.5 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100 text-center" />
          </div>

          <span className={`px-2 py-0.5 rounded border text-[11px] font-mono tabular-nums text-slate-300 motion-safe:transition-[transform,opacity] motion-safe:duration-300 motion-reduce:transition-none ${hitsFlashing ? 'motion-safe:scale-110 opacity-100 border-emerald-400 bg-emerald-950/70' : 'scale-100 opacity-95 border-slate-800 bg-slate-900'}`}>
            {targetCount > 0 ? (
              <span className={isTargetMet ? 'text-emerald-400 font-bold' : 'text-sky-300'}>
                {pattern.prefix || pattern.label || `Pat #${index + 1}`}: {pStat.hits}/{targetCount} {isTargetMet && '✓'}
              </span>
            ) : (
              <span>Hits: <strong className={pStat.hits > 0 ? 'text-emerald-400' : 'text-slate-400'}>{pStat.hits}</strong></span>
            )}
          </span>

          <div className="inline-flex items-center gap-1">
            <button type="button" disabled={!compiled || Boolean(rowInvalidErr) || Boolean(rowFeasibility?.blocked)} onClick={() => onStartWithPattern(pattern)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-30 rounded cursor-pointer">
              <Play className="w-3 h-3" /><span>Start</span>
            </button>
            <button type="button" disabled={disabled || !canRemove} onClick={() => onRemovePattern(index)} className="p-1 text-slate-400 hover:text-rose-400 disabled:opacity-30 cursor-pointer" aria-label={`Remove pattern ${index + 1}`}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {rowFeasibility && (
        <VanityFeasibilityBar
          feasibility={rowFeasibility}
          speed={effectiveSpeed}
          confirmed={confirmedOver9}
          onChangeConfirmed={onChangeConfirmedOver9}
          disabled={disabled}
        />
      )}

      {compiled && !rowInvalidErr && !isFeasibilityRow && mode !== 'char-count' && (
        <div className="pt-1 border-t border-slate-800/70 text-[11px] font-mono text-slate-300 flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-400">{compiled.label}</span>
          <span>
            Odds: <strong className="text-sky-300">1 in {Math.max(1, Math.round(compiled.oddsOneIn)).toLocaleString('en-US')}</strong> · ETA: <strong className="text-emerald-300">~{formatDurationEta(compiled.oddsOneIn / Math.max(1, effectiveSpeed))}</strong>
          </span>
        </div>
      )}

      {rowInvalidErr && (
        <p role="alert" className="flex items-center gap-1 text-[11px] font-mono text-rose-400">
          <Ban className="w-3 h-3 shrink-0" /><span>{rowInvalidErr}</span>
        </p>
      )}
    </div>
  )
}

export const VanityPatternRow = React.memo(VanityPatternRowInner)

// components/vault/vanity-pattern-row.tsx — Pattern card with inline feasibility chip using live speed, ⋯ menu (label, goal, case), and shared feasibility bar
'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Power, PowerOff, Trash2 } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import { VanityCharCountRow } from '@/components/vault/vanity-char-count-row'
import { VanityFeasibilityBar } from '@/components/vault/vanity-feasibility-bar'
import { VanityFixedPositionsPicker } from '@/components/vault/vanity-fixed-positions-picker'
import { VanityMultiAndRow } from '@/components/vault/vanity-multi-and-row'
import { VanityPatternMenu } from '@/components/vault/vanity-pattern-menu'
import { parseFixedPositionsSpec, serializeFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { validateStrictHexInput } from '@/lib/vanity-hex-words'
import { computePatternPositionCount } from '@/lib/vanity-positions'
import { getMemoizedRowFeasibility } from '@/lib/vanity-perf-mode'
import { isSameCompiledPatternRow } from '@/lib/vanity-pattern-list-helpers'
import {
  formatDurationEta, MAX_VANITY_HEX_LENGTH, type CompiledVanityPattern,
  type VanityPatternCounter, type VanityPatternInput, type VanityPatternMode, type VanityTargetGroup,
} from '@/lib/vanity-rules'

export const MODE_OPTIONS: ReadonlyArray<{ value: VanityPatternMode; label: string }> = [
  { value: 'prefix', label: 'Prefix (0x…)' }, { value: 'suffix', label: 'Suffix (…end)' },
  { value: 'both', label: 'Prefix + Suffix' }, { value: 'contains', label: 'Contains anywhere' },
  { value: 'multi-substring-and', label: 'Multi-substring AND' }, { value: 'fixed-positions', label: 'Fixed positions' },
  { value: 'char-count', label: 'Character count' }, { value: 'palindrome-anywhere', label: 'Palindrome substring' },
  { value: 'repeat-start', label: 'Repeated run (start)' }, { value: 'repeat-anywhere', label: 'Repeated run (anywhere)' },
  { value: 'mirror', label: 'Mirror (reversed prefix)' }, { value: 'same-ends', label: 'Same prefix & suffix' },
]

const isVanityPatternMode = (v: string): v is VanityPatternMode => MODE_OPTIONS.some((m) => m.value === v)

export interface VanityPatternRowProps {
  index: number; rowId?: string; pattern: VanityPatternInput; compiled?: CompiledVanityPattern; pStat: VanityPatternCounter
  canRemove?: boolean; disabled: boolean; effectiveSpeed: number; confirmedOver9?: boolean; compact?: boolean; selected?: boolean
  targetGroups?: readonly VanityTargetGroup[]; onAssignTargetGroup?: (index: number, selectionValue: string) => void
  onChangeConfirmedOver9?: (confirmed: boolean) => void; onChangePattern: (index: number, next: VanityPatternInput) => void
  onRemovePattern: (index: number) => void; onStartWithPattern: (pat: VanityPatternInput) => void; onStartCurrent: () => void
  onToggleSelect?: (rowId: string) => void; onRowRender?: (index: number) => void
}
const VanityPatternRowInner = ({
  index, rowId, pattern, compiled, pStat, canRemove = true, disabled, effectiveSpeed, confirmedOver9 = false, compact = false, selected = false,
  targetGroups = [], onAssignTargetGroup, onChangeConfirmedOver9, onChangePattern, onRemovePattern, onStartWithPattern, onStartCurrent, onToggleSelect, onRowRender,
}: VanityPatternRowProps): React.ReactElement => {
  onRowRender?.(index)
  const mode: VanityPatternMode = pattern.mode ?? 'prefix'
  const isRepeat = mode === 'repeat-start' || mode === 'repeat-anywhere'
  const isMirrorOrSame = mode === 'mirror' || mode === 'same-ends'
  const isSpecialMode = mode === 'char-count' || mode === 'palindrome-anywhere' || mode === 'fixed-positions' || mode === 'multi-substring-and'
  const isFeasibilityRow = mode === 'fixed-positions' || mode === 'prefix' || mode === 'suffix' || mode === 'both' || mode === 'contains' || mode === 'multi-substring-and'

  const prevHitsRef = useRef<number>(pStat.hits)
  const [hitsFlashing, setHitsFlashing] = useState<boolean>(false)
  useEffect(() => {
    const prev = prevHitsRef.current; prevHitsRef.current = pStat.hits
    if (pStat.hits <= prev) return undefined
    const t1 = window.setTimeout(() => setHitsFlashing(true), 0), t2 = window.setTimeout(() => setHitsFlashing(false), 320)
    return () => { window.clearTimeout(t1); window.clearTimeout(t2) }
  }, [pStat.hits])

  const pCheck = isSpecialMode ? { valid: true, error: null } : validateStrictHexInput(pattern.prefix, { maxLength: isRepeat ? 1 : MAX_VANITY_HEX_LENGTH, fieldName: `Pattern #${index + 1} prefix` })
  const sCheck = mode === 'suffix' || mode === 'both' ? validateStrictHexInput(pattern.suffix, { maxLength: MAX_VANITY_HEX_LENGTH, fieldName: `Pattern #${index + 1} suffix` }) : { valid: true, error: null }
  const rowInvalidErr = pCheck.error ?? sCheck.error
  const normalizeHex = (v: string): string => v.trim().replace(/^0x/i, '').slice(0, MAX_VANITY_HEX_LENGTH)
  const isAutoLabel = pattern.labelAuto === true || (pattern.labelAuto === undefined && Boolean(pattern.label) && (pattern.id.startsWith('design-') || pattern.id.startsWith('quick-')))
  const clearAuto = (next: VanityPatternInput): VanityPatternInput => (isAutoLabel ? { ...next, label: '', labelAuto: false } : next)

  const handleModeChange = (rawVal: string): void => {
    if (!isVanityPatternMode(rawVal)) return
    if (rawVal === 'fixed-positions') { onChangePattern(index, clearAuto({ ...pattern, mode: 'fixed-positions', fixedPositions: pattern.fixedPositions ?? { 0: 'a', 39: 'f' }, prefix: '0:a,39:f' })); return }
    if (rawVal === 'multi-substring-and') { onChangePattern(index, clearAuto({ ...pattern, mode: 'multi-substring-and', substrings: pattern.substrings ?? ['cafe', 'babe'], prefix: '', suffix: '' })); return }
    if (rawVal === 'palindrome-anywhere') { onChangePattern(index, clearAuto({ ...pattern, mode: 'palindrome-anywhere', length: 7, prefix: '7', palindromeLengthMode: 'min' })); return }
    if (rawVal === 'char-count') { onChangePattern(index, clearAuto({ ...pattern, mode: 'char-count', prefix: 'a:5', charCounts: [{ char: 'a', count: 5 }], charCountComparator: 'at-least' })); return }
    if (rawVal === 'repeat-start' || rawVal === 'repeat-anywhere') { const ch = (pattern.prefix || '0').replace(/^0x/i, '').slice(0, 1) || '0'; onChangePattern(index, clearAuto({ ...pattern, mode: rawVal, prefix: pattern.freeChars ? '' : ch, length: pattern.length ?? 4 })); return }
    onChangePattern(index, clearAuto({ ...pattern, mode: rawVal, prefix: isSpecialMode ? 'dead' : pattern.prefix }))
  }
  const targetCount = pattern.targetMatches ?? 0, isTargetMet = targetCount > 0 && pStat.hits >= targetCount
  const parsedFixedPos = pattern.fixedPositions ?? parseFixedPositionsSpec(pattern.prefix)
  const positionCount = useMemo(() => computePatternPositionCount(pattern, compiled), [pattern, compiled])
  const rowFeasibility = useMemo(
    () => (compiled && !rowInvalidErr && isFeasibilityRow ? getMemoizedRowFeasibility(pattern, compiled, effectiveSpeed, confirmedOver9) : null),
    [pattern, compiled, rowInvalidErr, isFeasibilityRow, effectiveSpeed, confirmedOver9]
  )
  const liveEtaSec = compiled ? compiled.oddsOneIn / Math.max(1, effectiveSpeed) : 0
  const chipColor = rowFeasibility?.band === 'green' ? 'border-emerald-600/50 bg-emerald-950/40 text-emerald-300' : rowFeasibility?.band === 'yellow' ? 'border-amber-600/50 bg-amber-950/40 text-amber-300' : 'border-rose-600/50 bg-rose-950/40 text-rose-300'
  const dotColor = rowFeasibility?.band === 'green' ? 'bg-emerald-400' : rowFeasibility?.band === 'yellow' ? 'bg-amber-400' : 'bg-rose-400'
  const padY = compact ? 'py-1' : 'py-1.5'

  const resolvedRowId = rowId ?? (pattern.id || `pat-${index}`), rowDisabled = Boolean(pattern.disabled)
  const borderClass = rowInvalidErr ? 'border-rose-500/70' : selected ? 'border-sky-500/70' : 'border-slate-800'
  return (
    <div id={`vanity-pattern-row-${index}`} data-pattern-index={index} className={`${compact ? 'px-2.5 py-1.5 space-y-1' : 'p-2.5 space-y-2'} rounded-lg border ${borderClass} bg-slate-950/80 ${rowDisabled ? 'opacity-60' : ''}`}>
      <div className={`flex flex-wrap items-center justify-between ${compact ? 'gap-1.5' : 'gap-2'}`}>
        <div className={`flex flex-wrap items-center ${compact ? 'gap-1.5' : 'gap-2'} flex-1 min-w-0 w-full sm:w-auto`}>
          {onToggleSelect && <input type="checkbox" disabled={disabled} checked={selected} onChange={() => onToggleSelect(resolvedRowId)} aria-label={`Select pattern ${index + 1}`} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-sky-400 cursor-pointer shrink-0" />}
          <span className="text-[11px] font-mono text-slate-500 tabular-nums w-8 shrink-0">#{index + 1}</span>
          <select disabled={disabled} value={mode} onChange={(e) => handleModeChange(e.target.value)} className={`max-w-full min-h-[44px] sm:min-h-0 px-2 ${padY} text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-100`}>
            {MODE_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          {(mode === 'prefix' || mode === 'both' || mode === 'contains') && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!pCheck.valid} placeholder={mode === 'contains' ? 'Substring (0-9, a-f)' : 'Prefix (0-9, a-f)'} className={`${compact ? 'w-full sm:w-36' : 'w-full sm:w-44'} min-w-0 min-h-[44px] sm:min-h-0 px-2 ${padY} text-base sm:text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
          {(mode === 'suffix' || mode === 'both') && <input type="text" disabled={disabled} value={pattern.suffix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, suffix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!sCheck.valid} placeholder="Suffix (0-9, a-f)" className={`${compact ? 'w-full sm:w-36' : 'w-full sm:w-44'} min-w-0 min-h-[44px] sm:min-h-0 px-2 ${padY} text-base sm:text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!sCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
          {isRepeat && <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300"><NumberStepperInput ariaLabel="Repeat run length" min={3} max={8} step={1} disabled={disabled} value={pattern.length ?? 4} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val }))} compact className="w-24 sm:w-20" /><input type="text" maxLength={1} disabled={disabled} aria-label="Repeated hex character" value={pattern.freeChars ? '' : pattern.prefix.slice(0, 1)} onChange={(e) => { const nextCh = normalizeHex(e.target.value).slice(0, 1); onChangePattern(index, clearAuto({ ...pattern, prefix: nextCh, freeChars: nextCh.length === 0 })) }} placeholder="Any" className="w-12 min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs font-mono text-center bg-slate-900 border border-slate-800 rounded text-slate-100" /></div>}
          {isMirrorOrSame && !pattern.freeChars && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value).slice(0, 8) }))} placeholder="Fixed prefix" className={`w-full sm:w-32 min-w-0 min-h-[44px] sm:min-h-0 px-2 ${padY} text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100`} />}
          {mode === 'palindrome-anywhere' && <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300"><NumberStepperInput ariaLabel="Palindrome odd length" min={3} max={39} step={2} disabled={disabled} value={pattern.length ?? 7} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val, prefix: String(val) }))} compact className="w-24 sm:w-20" /><select disabled={disabled} value={pattern.palindromeLengthMode ?? 'min'} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, palindromeLengthMode: e.target.value === 'exact' ? 'exact' : 'min' }))} className="min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"><option value="min">≥ L</option><option value="exact">= L</option></select></div>}
          {pattern.label?.trim() && <span className="text-[11px] font-mono text-slate-400 truncate max-w-[140px]">#{pattern.label.trim()}</span>}
          {pattern.caseSensitive && <span title="Case-sensitive EIP-55 match" className="text-[11px] font-mono text-amber-300">Aa</span>}
          {onAssignTargetGroup && (
            <select aria-label={`Target group for pattern ${index + 1}`} disabled={disabled} value={pattern.targetGroupId ?? ''} onChange={(e) => onAssignTargetGroup(index, e.target.value)} className={`max-w-full sm:max-w-[140px] min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-[11px] bg-slate-900 border rounded truncate ${pattern.targetGroupId ? 'border-sky-500/50 text-sky-200' : 'border-slate-800 text-slate-300'}`}>
              <option value="">Standalone (OR)</option>
              {targetGroups.map((g) => <option key={g.id} value={g.id}>Target: {g.label}</option>)}
              <option value="__new__">+ New Target…</option>
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
          {compiled && !rowInvalidErr && (
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border ${rowFeasibility ? chipColor : 'border-slate-800 bg-slate-900 text-slate-300'}`}>
              {rowFeasibility && <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />}
              <span>{rowFeasibility ? rowFeasibility.label : `${positionCount} pos`}</span>
              <span className="text-slate-500">·</span>
              <span>~{rowFeasibility ? rowFeasibility.formattedTime : formatDurationEta(liveEtaSec)}</span>
              {rowFeasibility?.blocked && <strong className="text-rose-400">BLOCKED (&gt;9)</strong>}
            </span>
          )}
          <span className={`px-2 py-0.5 rounded border text-slate-300 ${hitsFlashing ? 'border-emerald-400 bg-emerald-950/70' : 'border-slate-800 bg-slate-900'}`}>
            {targetCount > 0 ? <span className={isTargetMet ? 'text-emerald-400 font-bold' : 'text-sky-300'}>{pStat.hits}/{targetCount}{isTargetMet ? ' ✓' : ''}</span> : <span>Hits: <strong className={pStat.hits > 0 ? 'text-emerald-400' : 'text-slate-400'}>{pStat.hits}</strong></span>}
          </span>
          <VanityPatternMenu index={index} pattern={pattern} disabled={disabled} canStartSingle={Boolean(compiled && !rowInvalidErr && !rowFeasibility?.blocked)} onChangePattern={onChangePattern} onStartWithPattern={onStartWithPattern} />
          <button type="button" disabled={disabled} onClick={() => onChangePattern(index, rowDisabled ? { ...pattern, disabled: undefined } : { ...pattern, disabled: true })} className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 cursor-pointer disabled:opacity-30 ${rowDisabled ? 'text-amber-400 hover:text-emerald-300' : 'text-slate-400 hover:text-amber-300'}`} aria-label={rowDisabled ? `Enable pattern ${index + 1}` : `Disable pattern ${index + 1}`} title={rowDisabled ? 'Enable pattern row' : 'Disable pattern row'}>{rowDisabled ? <PowerOff className="w-3.5 h-3.5" /> : <Power className="w-3.5 h-3.5" />}</button>
          <button type="button" disabled={disabled || !canRemove} onClick={() => onRemovePattern(index)} className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-rose-400 disabled:opacity-30 cursor-pointer" aria-label={`Remove pattern ${index + 1}`}><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      {mode === 'fixed-positions' && <VanityFixedPositionsPicker positions={Object.keys(parsedFixedPos).length > 0 ? parsedFixedPos : { 0: 'a', 39: 'f' }} caseSensitive={Boolean(pattern.caseSensitive)} effectiveSpeed={effectiveSpeed} disabled={disabled} onChange={(nextPos) => onChangePattern(index, clearAuto({ ...pattern, fixedPositions: nextPos, prefix: serializeFixedPositionsSpec(nextPos) }))} />}
      {mode === 'multi-substring-and' && <VanityMultiAndRow pattern={pattern} effectiveSpeed={effectiveSpeed} disabled={disabled} onChange={(next) => onChangePattern(index, clearAuto(next))} />}
      {mode === 'char-count' && <VanityCharCountRow pattern={pattern} effectiveSpeed={effectiveSpeed} disabled={disabled} onChange={(next) => onChangePattern(index, clearAuto(next))} />}
      {rowFeasibility && (!compact || rowFeasibility.blocked) && <VanityFeasibilityBar feasibility={rowFeasibility} speed={effectiveSpeed} confirmed={confirmedOver9} onChangeConfirmed={onChangeConfirmedOver9} disabled={disabled} />}
    </div>
  )
}
const areRowPropsEqual = (prev: VanityPatternRowProps, next: VanityPatternRowProps): boolean => (
  prev.index === next.index && prev.rowId === next.rowId && prev.pattern === next.pattern && prev.compact === next.compact &&
  prev.selected === next.selected && prev.canRemove === next.canRemove && prev.disabled === next.disabled && prev.effectiveSpeed === next.effectiveSpeed &&
  prev.confirmedOver9 === next.confirmedOver9 && prev.targetGroups === next.targetGroups &&
  prev.pStat.hits === next.pStat.hits && prev.pStat.tested === next.pStat.tested &&
  prev.onAssignTargetGroup === next.onAssignTargetGroup && prev.onChangeConfirmedOver9 === next.onChangeConfirmedOver9 &&
  prev.onChangePattern === next.onChangePattern && prev.onRemovePattern === next.onRemovePattern &&
  prev.onStartWithPattern === next.onStartWithPattern && prev.onStartCurrent === next.onStartCurrent &&
  prev.onToggleSelect === next.onToggleSelect && prev.onRowRender === next.onRowRender && isSameCompiledPatternRow(prev.compiled, next.compiled)
)
export const VanityPatternRow = React.memo(VanityPatternRowInner, areRowPropsEqual)

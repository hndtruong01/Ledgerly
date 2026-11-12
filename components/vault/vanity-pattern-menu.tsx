// components/vault/vanity-pattern-menu.tsx — Pattern card ⋯ popover menu for Label, Pattern Goal, and Case sensitivity
'use client'

import React, { useEffect, useRef, useState } from 'react'
import { CaseSensitive, MoreHorizontal, Play, Tag, Target } from 'lucide-react'
import { MAX_VANITY_PATTERN_LABEL_LENGTH, type VanityPatternInput } from '@/lib/vanity-rules'

export interface VanityPatternMenuProps {
  index: number
  pattern: VanityPatternInput
  disabled: boolean
  canStartSingle: boolean
  onChangePattern: (index: number, next: VanityPatternInput) => void
  onStartWithPattern: (pat: VanityPatternInput) => void
}

export const VanityPatternMenu = ({
  index, pattern, disabled, canStartSingle, onChangePattern, onStartWithPattern,
}: VanityPatternMenuProps): React.ReactElement => {
  const [open, setOpen] = useState<boolean>(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onOutside = (e: MouseEvent): void => {
      if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [open])

  const hasCustomOptions = Boolean(pattern.label?.trim()) || (typeof pattern.targetMatches === 'number' && pattern.targetMatches > 0) || Boolean(pattern.caseSensitive)

  return (
    <div ref={menuRef} className="relative inline-block">
      <button
        type="button" disabled={disabled} onClick={() => setOpen((prev) => !prev)}
        aria-label={`Pattern ${index + 1} options (label, goal, case)`} aria-expanded={open}
        title="Pattern options: Label, Goal, and Case sensitivity"
        className={`inline-flex items-center justify-center px-2 py-1 text-xs font-mono rounded border cursor-pointer transition-colors disabled:opacity-40 ${hasCustomOptions ? 'border-sky-500/50 bg-sky-950/40 text-sky-300' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'}`}
      >
        <MoreHorizontal className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-64 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs">
          <div className="font-semibold text-slate-200 border-b border-slate-800 pb-1.5">Pattern #{index + 1} Options</div>

          <div className="space-y-1">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
              <Tag className="w-3 h-3 text-sky-400" /><span>Label (optional)</span>
            </label>
            <input
              type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} disabled={disabled} value={pattern.label ?? ''}
              onChange={(e) => onChangePattern(index, { ...pattern, label: e.target.value.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH), labelAuto: false })}
              placeholder="e.g. Treasury Vault"
              className="w-full px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1">
            <label className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1.5"><Target className="w-3 h-3 text-emerald-400" /><span>Goal (match target)</span></span>
              <input
                type="number" min={0} max={1000} disabled={disabled} value={pattern.targetMatches ?? ''}
                onChange={(e) => {
                  const val = e.target.value === '' ? undefined : Math.max(0, Number.parseInt(e.target.value, 10))
                  onChangePattern(index, { ...pattern, targetMatches: val })
                }}
                placeholder="No goal"
                className="w-20 px-1.5 py-1 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 text-center"
              />
            </label>
          </div>

          <label className="flex items-center justify-between pt-1 border-t border-slate-800 text-[11px] text-slate-200 cursor-pointer select-none">
            <span className="inline-flex items-center gap-1.5"><CaseSensitive className="w-3.5 h-3.5 text-amber-400" /><span>Case-sensitive (EIP-55)</span></span>
            <input type="checkbox" disabled={disabled} checked={Boolean(pattern.caseSensitive)} onChange={(e) => onChangePattern(index, { ...pattern, caseSensitive: e.target.checked })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
          </label>

          <div className="pt-1.5 border-t border-slate-800">
            <button
              type="button" disabled={!canStartSingle}
              onClick={() => { setOpen(false); onStartWithPattern(pattern) }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer"
            >
              <Play className="w-3 h-3" /><span>Run only Pattern #{index + 1}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

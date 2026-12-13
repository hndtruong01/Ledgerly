// components/vault/recovery-cell.tsx — Recovery grid cell with prefix autocomplete, invalid-word suggestions, and touch-friendly '?' & hint buttons
'use client'

import { useRef, useState } from 'react'
import { AlertCircle, SlidersHorizontal } from 'lucide-react'
import { useMobileLayer } from '@/hooks/use-mobile-layer'
import { getPrefixAutocomplete } from '@/lib/bip39'
import { shouldPreventAutoFocusOnTouch } from '@/lib/mobile-layer-close'
import {
  filterWordlistByHint,
  getNearestBip39Suggestions,
  isCellMissing,
  isValidBip39Word,
  type RecoveryCellHint,
} from '@/lib/recovery-helpers'

interface RecoveryCellProps {
  index: number; value: string; hint: RecoveryCellHint
  onChangeWord: (index: number, val: string) => void
  onChangeHint: (index: number, hint: RecoveryCellHint) => void
  disabled: boolean; isTargetWrongSlot?: boolean
}

const WORD_LENGTH_OPTIONS = [3, 4, 5, 6, 7, 8] as const

export const RecoveryCell = ({ index, value, hint, onChangeWord, onChangeHint, disabled, isTargetWrongSlot = false }: RecoveryCellProps): React.ReactElement => {
  const [isFocused, setIsFocused] = useState<boolean>(false)
  const [activeIdx, setActiveIdx] = useState<number>(0)
  const [showHintBox, setShowHintBox] = useState<boolean>(false)
  const cellRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useMobileLayer({ open: isFocused, onClose: () => setIsFocused(false), layerRefs: [cellRef], closeOnEscape: false })

  const raw = (value ?? '').trim().toLowerCase()
  const isMissing = isCellMissing(raw)
  const isValidWord = !isMissing && isValidBip39Word(raw)
  const isInvalidWord = !isMissing && !isValidWord

  const autocompleteItems = !isMissing && isFocused ? getPrefixAutocomplete(raw, 6, 'english').filter((item) => item.word !== raw) : []
  const nearestSuggestions = isInvalidWord ? getNearestBip39Suggestions(raw, 4) : []
  const hasActiveHint = Boolean(hint.prefix.trim()) || Boolean(hint.length)
  const hintCandidateCount = isMissing || isTargetWrongSlot ? filterWordlistByHint(hint).length : 0

  const handleToggleMissing = (): void => {
    if (disabled) return
    if (raw === '?') {
      onChangeWord(index, '')
      const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
      if (!shouldPreventAutoFocusOnTouch(coarse)) {
        setTimeout(() => inputRef.current?.focus(), 0)
      }
    } else {
      onChangeWord(index, '?')
    }
  }

  const handleSelectWord = (word: string): void => {
    onChangeWord(index, word)
    setIsFocused(false)
    setActiveIdx(0)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (autocompleteItems.length === 0) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((prev) => (prev + 1) % autocompleteItems.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx((prev) => (prev - 1 + autocompleteItems.length) % autocompleteItems.length) }
    else if (e.key === 'Enter' || e.key === 'Tab') {
      const target = autocompleteItems[activeIdx] ?? autocompleteItems[0]
      if (target) { e.preventDefault(); handleSelectWord(target.word) }
    } else if (e.key === 'Escape') {
      setIsFocused(false)
    }
  }

  const borderStyle = isInvalidWord
    ? 'border-rose-500/90 bg-rose-950/20 shadow-[0_0_10px_rgba(244,63,94,0.15)]'
    : isTargetWrongSlot
      ? 'border-sky-500/80 bg-sky-950/15 shadow-[0_0_8px_rgba(56,189,248,0.15)]'
      : isMissing
        ? 'border-amber-500/70 shadow-[0_0_8px_rgba(245,158,11,0.12)]'
        : 'border-emerald-700/60 focus-within:border-sky-500'

  const textStyle = isInvalidWord ? 'text-rose-300 font-semibold' : isMissing ? 'text-amber-300 placeholder:text-amber-400/70 font-semibold' : 'text-emerald-300'

  return (
    <div ref={cellRef} className={`relative flex flex-col rounded-md border bg-slate-950 p-2 transition-colors ${borderStyle}`}>
      <div className="flex items-center gap-1">
        <span className="text-[11px] font-mono text-slate-500 select-none w-5 shrink-0">{index + 1}.</span>
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          value={value}
          placeholder="?"
          onFocus={() => { setIsFocused(true); setActiveIdx(0) }}
          onChange={(e) => { onChangeWord(index, e.target.value.toLowerCase()); setActiveIdx(0) }}
          onKeyDown={handleKeyDown}
          className={`w-full min-w-0 py-1 text-base sm:text-xs font-mono bg-transparent focus:outline-none ${textStyle}`}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setShowHintBox((prev) => !prev)}
          title="Optional hint: first letters or word length"
          className={`min-w-[30px] min-h-[30px] sm:min-w-[26px] sm:min-h-[26px] px-1.5 py-0.5 flex items-center justify-center text-[10px] font-mono rounded border transition-colors cursor-pointer shrink-0 ${hasActiveHint || showHintBox ? 'bg-sky-500/20 border-sky-500/60 text-sky-300' : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'}`}
        >
          <SlidersHorizontal className="w-3 h-3" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={handleToggleMissing}
          title="Toggle missing '?' state"
          className={`min-w-[30px] min-h-[30px] sm:min-w-[26px] sm:min-h-[26px] px-1.5 py-0.5 flex items-center justify-center text-[11px] font-mono font-bold rounded border transition-colors cursor-pointer shrink-0 ${isMissing ? 'bg-amber-500/25 border-amber-500/70 text-amber-300' : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-amber-300 hover:border-amber-500/50'}`}
        >
          ?
        </button>
      </div>

      {autocompleteItems.length > 0 && (
        <div className="absolute left-0 right-0 top-10 z-30 rounded-md border border-slate-700 bg-slate-900 shadow-xl py-1 max-h-44 overflow-y-auto">
          {autocompleteItems.map((entry, i) => (
            <button
              key={entry.index}
              type="button"
              onPointerDown={(e) => { e.preventDefault(); handleSelectWord(entry.word) }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left text-xs font-mono cursor-pointer ${i === activeIdx ? 'bg-sky-500/20 text-sky-300' : 'text-slate-200 hover:bg-slate-800'}`}
            >
              <span>{entry.word}</span>
              <span className="text-[10px] text-slate-500">#{entry.index}</span>
            </button>
          ))}
        </div>
      )}

      {isInvalidWord && (
        <div className="mt-1.5 pt-1.5 border-t border-rose-800/50 space-y-1">
          <div className="flex items-center gap-1 text-[10px] text-rose-400 font-medium">
            <AlertCircle className="w-3 h-3 shrink-0" /><span>Not in BIP-39 list</span>
          </div>
          {nearestSuggestions.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {nearestSuggestions.map((s) => (
                <button key={s.index} type="button" disabled={disabled} onClick={() => handleSelectWord(s.word)} className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-rose-900/50 hover:bg-rose-800/70 text-rose-200 border border-rose-700/60 transition-colors cursor-pointer">
                  {s.word}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {(isMissing || isTargetWrongSlot || showHintBox || hasActiveHint) && (
        <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 space-y-1">
          <div className="grid grid-cols-2 gap-1">
            <input
              type="text"
              disabled={disabled}
              value={hint.prefix}
              maxLength={4}
              placeholder="1st letters"
              onChange={(e) => {
                const nextPrefix = e.target.value.replace(/[^a-zA-Z]/g, '').toLowerCase()
                if (!isMissing && !isTargetWrongSlot && nextPrefix) onChangeWord(index, '?')
                onChangeHint(index, { ...hint, prefix: nextPrefix })
              }}
              className="w-full px-1.5 py-1 text-base sm:text-[10px] font-mono bg-slate-900 border border-slate-800 rounded text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
            <select
              disabled={disabled}
              value={hint.length ?? ''}
              onChange={(e) => {
                const val = e.target.value ? Number(e.target.value) : null
                if (!isMissing && !isTargetWrongSlot && val) onChangeWord(index, '?')
                onChangeHint(index, { ...hint, length: val })
              }}
              className="w-full px-1 py-1 text-base sm:text-[10px] font-mono bg-slate-900 border border-slate-800 rounded text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="">Len: Any</option>
              {WORD_LENGTH_OPTIONS.map((len) => <option key={len} value={len}>{len} chars</option>)}
            </select>
          </div>
          {(isMissing || isTargetWrongSlot) && hasActiveHint && (
            <div className="flex items-center justify-between text-[10px] font-mono text-sky-400">
              <span>{hintCandidateCount} words</span>
              <button type="button" disabled={disabled} onClick={() => onChangeHint(index, { prefix: '', length: null })} className="text-slate-500 hover:text-slate-300 cursor-pointer">Clear</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

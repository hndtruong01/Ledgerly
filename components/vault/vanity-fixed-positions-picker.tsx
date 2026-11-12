// components/vault/vanity-fixed-positions-picker.tsx — Visual 40-slot position picker (16x40 style) with exact (1/16)^k odds, 2^160 address count, & safeguards
'use client'

import { useMemo, useState } from 'react'
import { AlertCircle, Ban, X } from 'lucide-react'
import { VanityOddsReadout } from '@/components/vault/vanity-odds-display'
import {
  validateFixedPositions,
  type FixedPositionMap,
} from '@/lib/vanity-fixed-positions'
import { CONFIRM_EXPECTED_SECONDS, formatDurationEta, MAX_ALLOWED_EXPECTED_SECONDS } from '@/lib/vanity-rules'

interface VanityFixedPositionsPickerProps {
  positions: FixedPositionMap
  caseSensitive?: boolean
  effectiveSpeed: number
  disabled?: boolean
  onChange: (nextPositions: FixedPositionMap) => void
}

export const VanityFixedPositionsPicker = ({
  positions,
  caseSensitive = false,
  effectiveSpeed,
  disabled = false,
  onChange,
}: VanityFixedPositionsPickerProps): React.ReactElement => {
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null)
  const [slotChar, setSlotChar] = useState<string>('')

  const validation = useMemo(() => validateFixedPositions(positions, caseSensitive), [positions, caseSensitive])
  const expectedSeconds = validation.oddsOneIn > 0 ? validation.oddsOneIn / Math.max(1, effectiveSpeed) : 0
  const isOver24h = expectedSeconds > CONFIRM_EXPECTED_SECONDS
  const isOver30d = expectedSeconds > MAX_ALLOWED_EXPECTED_SECONDS || validation.count > 9

  const handleSelectSlot = (slotIdx: number): void => {
    if (disabled) return
    setSelectedSlot(slotIdx)
    setSlotChar(positions[slotIdx] ?? '')
  }

  const handleApplyChar = (ch: string): void => {
    if (selectedSlot === null) return
    const clean = ch.trim()
    if (!clean) {
      const next = { ...positions }
      delete next[selectedSlot]
      onChange(next)
      setSelectedSlot(null)
      return
    }
    if (/^[0-9a-fA-F]$/.test(clean)) {
      const next = { ...positions, [selectedSlot]: caseSensitive ? clean : clean.toLowerCase() }
      onChange(next)
      setSelectedSlot(null)
    }
  }

  const handleClearAll = (): void => {
    if (disabled) return
    onChange({})
    setSelectedSlot(null)
  }

  return (
    <div className="space-y-2 p-2.5 rounded border border-slate-800 bg-slate-900/60 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium text-slate-200">
          <span>40-Slot Address Position Picker</span>
          <span className="px-1.5 py-0.2 rounded bg-sky-950 text-sky-400 border border-sky-800 text-[10px] font-mono">
            {validation.count} fixed
          </span>
        </div>
        <div className="flex items-center gap-2">
          {validation.count > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleClearAll}
              className="text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
            >
              Clear all
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-10 gap-1 font-mono text-[11px]">
        {Array.from({ length: 40 }, (_, idx) => {
          const char = positions[idx]
          const isSelected = selectedSlot === idx
          return (
            <button
              key={idx}
              type="button"
              disabled={disabled}
              onClick={() => handleSelectSlot(idx)}
              className={`h-7 rounded flex flex-col items-center justify-center border transition-colors cursor-pointer ${
                isSelected
                  ? 'border-sky-400 bg-sky-950 text-sky-200 font-bold'
                  : char
                    ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-300 font-semibold'
                    : 'border-slate-800 bg-slate-950/40 text-slate-500 hover:border-slate-700 hover:text-slate-300'
              }`}
              title={`Position ${idx}: ${char ? `'${char}'` : 'unconstrained'}`}
            >
              <span className="text-[9px] opacity-60 leading-none">{idx}</span>
              <span className="leading-none text-xs">{char ?? '·'}</span>
            </button>
          )
        })}
      </div>

      {selectedSlot !== null && (
        <div className="flex items-center gap-2 p-1.5 rounded bg-slate-950 border border-sky-600/40">
          <span className="text-[11px] text-sky-300">Set pos {selectedSlot}:</span>
          <input
            type="text"
            maxLength={1}
            autoFocus
            value={slotChar}
            onChange={(e) => {
              const val = e.target.value
              setSlotChar(val)
              if (/^[0-9a-fA-F]$/.test(val)) handleApplyChar(val)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setSelectedSlot(null)
              if (e.key === 'Backspace' && !slotChar) handleApplyChar('')
            }}
            placeholder="0–f"
            className="w-10 px-1.5 py-0.5 text-center font-mono font-bold bg-slate-900 border border-slate-700 rounded text-slate-100 uppercase"
          />
          <button
            type="button"
            onClick={() => handleApplyChar(slotChar)}
            className="px-2 py-0.5 text-[11px] font-semibold bg-sky-500 text-slate-950 rounded hover:bg-sky-400 cursor-pointer"
          >
            Set
          </button>
          <button
            type="button"
            onClick={() => handleApplyChar('')}
            className="px-2 py-0.5 text-[11px] text-slate-400 hover:text-rose-400 cursor-pointer"
          >
            Clear slot
          </button>
          <button
            type="button"
            onClick={() => setSelectedSlot(null)}
            className="p-1 text-slate-500 hover:text-slate-300 cursor-pointer ml-auto"
            aria-label="Close slot editor"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 pt-1 border-t border-slate-800/80">
        <div>
          {validation.valid ? (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span>(1/16)^{validation.count}:</span>
              <VanityOddsReadout oddsOneIn={validation.oddsOneIn} probability={validation.probability} oddsPrefixLabel="Odds:" />
            </span>
          ) : (
            <span>Odds: <strong className="text-sky-300">None</strong></span>
          )}
        </div>
        <div>
          <span>Est. Time: </span>
          <strong className={isOver24h ? 'text-amber-400' : 'text-emerald-400'}>
            {formatDurationEta(expectedSeconds)}
          </strong>
        </div>
      </div>

      {isOver30d && (
        <div className="flex items-center gap-1.5 text-[11px] text-rose-400 bg-rose-950/40 p-1.5 rounded border border-rose-800">
          <Ban className="w-3.5 h-3.5 shrink-0" />
          <span>{validation.error ?? 'Difficulty exceeds 30-day limit. Please remove one or more fixed positions.'}</span>
        </div>
      )}
      {isOver24h && !isOver30d && (
        <div className="flex items-center gap-1.5 text-[11px] text-amber-300 bg-amber-950/40 p-1.5 rounded border border-amber-800">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Search expected to take &gt; 24 hours. Confirmation required to start.</span>
        </div>
      )}
    </div>
  )
}

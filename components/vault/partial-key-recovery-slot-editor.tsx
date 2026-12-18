// components/vault/partial-key-recovery-slot-editor.tsx — Inline slot editor bar + 0-f tap keypad (no popovers)
'use client'

import React from 'react'
import { X } from 'lucide-react'

const HEX_KEYS = '0123456789abcdef'.split('')

export interface PartialKeyRecoverySlotEditorProps {
  slotIndex: number
  currentChar: string
  disabled?: boolean
  onSetHexChar: (idx: number, hexChar: string) => void
  onClose: () => void
}

export const PartialKeyRecoverySlotEditor = ({
  slotIndex,
  currentChar,
  disabled = false,
  onSetHexChar,
  onClose,
}: PartialKeyRecoverySlotEditorProps): React.ReactElement => {
  return (
    <div className="p-2.5 rounded-md bg-slate-950 border border-sky-500/40 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-sky-300">Edit slot #{slotIndex}:</span>
          <input
            type="text"
            maxLength={1}
            disabled={disabled}
            value={currentChar === '_' ? '' : currentChar}
            onChange={(e) => onSetHexChar(slotIndex, e.target.value)}
            placeholder="_"
            aria-label={`Hex value for slot ${slotIndex}`}
            className="w-14 min-h-[44px] px-2 text-base text-center font-mono font-bold bg-slate-900 border border-slate-700 rounded text-slate-100 uppercase"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSetHexChar(slotIndex, '_')}
            className="min-h-[44px] px-3 text-xs font-mono font-semibold text-amber-300 bg-amber-950/40 border border-amber-500/50 rounded cursor-pointer whitespace-nowrap"
          >
            Blank (_)
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inline slot editor"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-400 hover:text-slate-100 border border-slate-800 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-8 sm:grid-cols-16 gap-1">
        {HEX_KEYS.map((hex) => (
          <button
            key={hex}
            type="button"
            disabled={disabled}
            onClick={() => onSetHexChar(slotIndex, hex)}
            className={`min-h-[44px] rounded font-mono text-sm uppercase border cursor-pointer ${
              currentChar === hex
                ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                : 'bg-slate-900 text-slate-200 border-slate-800 hover:border-slate-600'
            }`}
          >
            {hex}
          </button>
        ))}
      </div>
    </div>
  )
}

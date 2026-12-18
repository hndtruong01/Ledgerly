// components/vault/partial-key-recovery-grid.tsx — Phone-first 64-slot hex grid & template paste input with tap-to-toggle blank/fixed
'use client'

import React, { useMemo, useRef, useState } from 'react'
import { PartialKeyRecoverySlotEditor } from '@/components/vault/partial-key-recovery-slot-editor'
import { sanitizeKeyTemplateInput, type KeyGranularity } from '@/lib/partial-key-recovery'

const SAMPLE_TEMPLATE = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____'

export interface PartialKeyRecoveryGridProps {
  template: string
  granularity: KeyGranularity
  disabled?: boolean
  error?: string | null
  onChangeTemplate: (nextTemplate: string) => void
}

const padTo64 = (raw: string): string[] => {
  const clean = sanitizeKeyTemplateInput(raw)
  return Array.from({ length: 64 }, (_, i) => {
    const ch = clean[i]
    if (!ch || ch === '_' || ch === '?') return '_'
    return /^[0-9a-fA-F]$/.test(ch) ? ch.toLowerCase() : '_'
  })
}

export const PartialKeyRecoveryGrid = ({
  template, granularity, disabled = false, error, onChangeTemplate,
}: PartialKeyRecoveryGridProps): React.ReactElement => {
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null)
  const lastHexRef = useRef<Record<number, string>>({})
  const slots = useMemo(() => padTo64(template), [template])

  const handleToggleSlot = (idx: number): void => {
    if (disabled) return
    const next = [...slots]
    if (granularity === 'byte') {
      const base = Math.floor(idx / 2) * 2
      if (next[base] === '_' || next[base + 1] === '_') {
        next[base] = lastHexRef.current[base] ?? '0'
        next[base + 1] = lastHexRef.current[base + 1] ?? '0'
        setSelectedSlot(idx)
      } else {
        lastHexRef.current[base] = next[base] ?? '0'
        lastHexRef.current[base + 1] = next[base + 1] ?? '0'
        next[base] = '_'; next[base + 1] = '_'
        if (selectedSlot === base || selectedSlot === base + 1) setSelectedSlot(null)
      }
      onChangeTemplate(next.join(''))
      return
    }
    const cur = next[idx] ?? '_'
    if (cur === '_') {
      next[idx] = lastHexRef.current[idx] ?? '0'
      setSelectedSlot(idx)
    } else {
      lastHexRef.current[idx] = cur
      next[idx] = '_'
      if (selectedSlot === idx) setSelectedSlot(null)
    }
    onChangeTemplate(next.join(''))
  }

  const handleSetHexChar = (idx: number, hexChar: string): void => {
    if (disabled) return
    const clean = hexChar.trim().toLowerCase()
    const next = [...slots]
    if (clean === '_' || clean === '?') {
      if (next[idx] && next[idx] !== '_') lastHexRef.current[idx] = next[idx]
      next[idx] = '_'
      onChangeTemplate(next.join(''))
      return
    }
    if (/^[0-9a-f]$/.test(clean)) {
      lastHexRef.current[idx] = clean
      next[idx] = clean
      onChangeTemplate(next.join(''))
    }
  }

  return (
    <div className="space-y-2.5 p-3 rounded-lg border border-slate-800 bg-slate-900/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="pkr-template-input" className="text-xs font-medium text-slate-200">
          64-Hex Private Key Template (paste string or tap grid slots below)
        </label>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={disabled} onClick={() => { onChangeTemplate(SAMPLE_TEMPLATE); setSelectedSlot(null) }} className="min-h-[44px] sm:min-h-[32px] px-3 py-1 text-xs font-medium text-sky-300 bg-slate-950 border border-slate-800 hover:border-sky-500/50 rounded-md cursor-pointer disabled:opacity-40 whitespace-nowrap">
            Load sample
          </button>
          <button type="button" disabled={disabled} onClick={() => { onChangeTemplate(slots.map((c) => (c === '_' ? '0' : c)).join('')); setSelectedSlot(null) }} className="min-h-[44px] sm:min-h-[32px] px-3 py-1 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 hover:border-slate-600 rounded-md cursor-pointer disabled:opacity-40 whitespace-nowrap">
            Fill blanks (0)
          </button>
        </div>
      </div>

      <textarea
        id="pkr-template-input" rows={2} disabled={disabled} value={template} onChange={(e) => onChangeTemplate(e.target.value)}
        placeholder="Paste 64 hex characters using _ or ? for unknown blanks (optional 0x prefix stripped)"
        className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-base font-mono text-slate-100 focus:outline-none focus:border-sky-500 break-all disabled:opacity-50"
      />
      {error && <p role="alert" className="text-xs font-mono text-rose-400">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <span>Tap any slot to toggle blank (_) / fixed hex</span>
        <span><span className="text-amber-300">_ Blank</span> · <span className="text-emerald-300">0–f Fixed</span></span>
      </div>

      <div className="grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-16 gap-1.5 font-mono">
        {slots.map((char, idx) => {
          const isBlank = char === '_'
          const isSelected = selectedSlot === idx
          return (
            <button
              key={idx} type="button" disabled={disabled} onClick={() => handleToggleSlot(idx)} aria-label={`Slot ${idx}: ${isBlank ? 'blank' : char}`}
              className={`min-h-[44px] rounded flex flex-col items-center justify-center border transition-colors cursor-pointer disabled:opacity-50 ${
                isSelected ? 'border-sky-400 bg-sky-950/70 text-sky-200 font-bold'
                  : isBlank ? 'border-amber-500/60 border-dashed bg-amber-950/25 text-amber-300 font-bold'
                    : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-300 hover:border-emerald-400/70'
              }`}
            >
              <span className="text-[9px] opacity-60 leading-none">{idx}</span>
              <span className="text-sm leading-tight uppercase">{char}</span>
            </button>
          )
        })}
      </div>

      {selectedSlot !== null && (
        <PartialKeyRecoverySlotEditor
          slotIndex={selectedSlot} currentChar={slots[selectedSlot] ?? '_'} disabled={disabled}
          onSetHexChar={handleSetHexChar} onClose={() => setSelectedSlot(null)}
        />
      )}
    </div>
  )
}

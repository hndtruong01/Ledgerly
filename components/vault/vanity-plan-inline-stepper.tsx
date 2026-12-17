// components/vault/vanity-plan-inline-stepper.tsx — Phone-first 44px inline stepper button pair with 16px input
'use client'

import React from 'react'
import { Minus, Plus } from 'lucide-react'

export interface VanityPlanInlineStepperProps {
  label: string
  value: number
  min: number
  max: number
  disabled?: boolean
  ariaLabel: string
  onChange: (next: number) => void
}

export const VanityPlanInlineStepper = ({
  label, value, min, max, disabled = false, ariaLabel, onChange,
}: VanityPlanInlineStepperProps): React.ReactElement => {
  const clamp = (n: number): number => Math.max(min, Math.min(max, Math.floor(n)))
  return (
    <div className="inline-flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded px-1.5 py-0.5">
      <span className="text-[11px] font-mono text-slate-400 mr-0.5">{label}</span>
      <button
        type="button" disabled={disabled || value <= min} aria-label={`Decrease ${ariaLabel}`}
        onClick={() => onChange(clamp(value - 1))}
        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      <input
        type="number" min={min} max={max} disabled={disabled} aria-label={ariaLabel} value={value}
        onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(clamp(n)) }}
        className="w-14 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1 text-base font-mono tabular-nums text-center text-slate-100"
      />
      <button
        type="button" disabled={disabled || value >= max} aria-label={`Increase ${ariaLabel}`}
        onClick={() => onChange(clamp(value + 1))}
        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

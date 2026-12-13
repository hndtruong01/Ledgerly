// components/ui/number-stepper-input.tsx — Touch-friendly numeric input with mobile-safe backspace editing, 36px+ +/- steppers, and quick preset chips
'use client'

import { useEffect, useState } from 'react'
import { Minus, Plus } from 'lucide-react'

export interface NumberPresetOption {
  label: string
  value: number
}

export interface NumberStepperInputProps {
  value: number
  min: number
  max: number
  step?: number
  disabled?: boolean
  onChange: (next: number) => void
  presets?: readonly NumberPresetOption[]
  ariaLabel?: string
  className?: string
  compact?: boolean
}

export const NumberStepperInput = ({
  value,
  min,
  max,
  step = 1,
  disabled = false,
  onChange,
  presets,
  ariaLabel,
  className = '',
  compact = false,
}: NumberStepperInputProps): React.ReactElement => {
  const [draft, setDraft] = useState<string>(() => String(value))
  const [focused, setFocused] = useState<boolean>(false)

  useEffect(() => {
    if (!focused) setDraft(String(value))
  }, [value, focused])

  const clamp = (n: number): number => Math.max(min, Math.min(max, Math.round(n)))

  const handleInputChange = (raw: string): void => {
    const cleaned = raw.replace(/[^0-9]/g, '')
    setDraft(cleaned)
    if (cleaned === '') return
    const parsed = Number(cleaned)
    if (Number.isFinite(parsed) && parsed >= min && parsed <= max) onChange(parsed)
  }

  const commitDraft = (): void => {
    setFocused(false)
    if (draft.trim() === '') { setDraft(String(value)); return }
    const parsed = Number(draft)
    if (!Number.isFinite(parsed)) { setDraft(String(value)); return }
    const next = clamp(parsed)
    setDraft(String(next))
    if (next !== value) onChange(next)
  }

  const handleStep = (delta: number): void => {
    if (disabled) return
    const next = clamp(value + delta)
    setDraft(String(next))
    onChange(next)
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div
        className={`flex items-stretch rounded-md border border-slate-800 bg-slate-950 overflow-hidden focus-within:border-sky-500 ${
          compact ? 'min-h-[44px] sm:min-h-0 sm:h-9' : 'min-h-[44px] sm:min-h-0 sm:h-9'
        }`}
      >
        <button
          type="button"
          disabled={disabled || value <= min}
          onClick={() => handleStep(-step)}
          aria-label="Decrease value"
          className="min-w-[44px] sm:min-w-[32px] px-2.5 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800/80 active:bg-slate-800 border-r border-slate-800 disabled:opacity-35 cursor-pointer shrink-0"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={ariaLabel}
          disabled={disabled}
          value={draft}
          onFocus={() => setFocused(true)}
          onChange={(e) => handleInputChange(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          className="w-full min-w-[3rem] px-2 text-center text-base sm:text-xs font-mono tabular-nums bg-transparent text-slate-100 focus:outline-none disabled:opacity-50"
        />

        <button
          type="button"
          disabled={disabled || value >= max}
          onClick={() => handleStep(step)}
          aria-label="Increase value"
          className="min-w-[44px] sm:min-w-[32px] px-2.5 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800/80 active:bg-slate-800 border-l border-slate-800 disabled:opacity-35 cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {presets && presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {presets.map((p) => {
            const active = value === p.value
            return (
              <button
                key={p.label}
                type="button"
                disabled={disabled}
                onClick={() => {
                  const next = clamp(p.value)
                  setDraft(String(next))
                  onChange(next)
                }}
                className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors cursor-pointer disabled:opacity-40 ${
                  active
                    ? 'bg-sky-400 text-slate-950 font-semibold'
                    : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

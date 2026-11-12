// components/vault/quick-use-positions-strip.tsx — 40-cell interactive strip, masked preview, and shared feasibility bar
'use client'

import React from 'react'
import { VanityFeasibilityBar } from '@/components/vault/vanity-feasibility-bar'
import type { FixedPositionMap } from '@/lib/vanity-fixed-positions'
import type {
  FeasibilityResult,
  SmartScoreBreakdown,
} from '@/lib/vanity-positions'

export interface QuickUsePositionsStripProps {
  addressBody: string
  positions: FixedPositionMap
  maskedPreview: string
  smartScore: SmartScoreBreakdown
  feasibility: FeasibilityResult
  onToggleSlot: (slotIndex: number) => void
}

export const QuickUsePositionsStrip = ({
  addressBody,
  positions,
  maskedPreview,
  smartScore,
  feasibility,
  onToggleSlot,
}: QuickUsePositionsStripProps): React.ReactElement => {
  const selectedCount = Object.keys(positions).length

  return (
    <div className="space-y-2.5">
      <div
        role="group"
        aria-label="40-slot wallet address position strip"
        className="grid grid-cols-10 gap-1 font-mono text-[11px]"
      >
        {Array.from({ length: 40 }, (_, slot) => {
          const char = addressBody[slot] ?? '0'
          const isSelected = positions[slot] !== undefined
          const cellStyle = isSelected
            ? 'border-sky-400 bg-sky-950/90 text-sky-200 font-bold'
            : 'border-slate-800 bg-slate-950/40 text-slate-500 hover:border-slate-700 hover:text-slate-300'

          return (
            <button
              key={slot}
              type="button"
              onClick={() => onToggleSlot(slot)}
              aria-pressed={isSelected}
              title={`Slot ${slot}: '${char}' (click to toggle in manual mode)`}
              className={`h-7 rounded flex flex-col items-center justify-center border transition-colors cursor-pointer ${cellStyle}`}
            >
              <span className="text-[9px] opacity-60 leading-none">{slot}</span>
              <span className="leading-none text-xs">{char}</span>
            </button>
          )
        })}
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-2 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <span className="text-slate-400">Masked preview ({selectedCount} fixed):</span>
          <span className="text-sky-300">
            Smart score: <strong>{smartScore.total}</strong> (ends {smartScore.endsVisibility} · uniq{' '}
            {smartScore.uniqueness}
            {smartScore.mixBonus > 0 ? ` · mix +${smartScore.mixBonus}` : ''})
          </span>
        </div>
        <div
          aria-label="Masked address preview"
          className="font-mono text-xs tracking-tight break-all text-slate-200 select-all"
        >
          {maskedPreview}
        </div>
      </div>

      <VanityFeasibilityBar feasibility={feasibility} />
    </div>
  )
}

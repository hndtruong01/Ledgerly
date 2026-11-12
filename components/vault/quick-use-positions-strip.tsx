// components/vault/quick-use-positions-strip.tsx — 40-cell interactive strip, masked preview, and feasibility bar
'use client'

import React from 'react'
import { Ban } from 'lucide-react'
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
  const barWidthPct = Math.min(100, Math.max(8, Math.round((selectedCount / 9) * 100)))

  const bandColor =
    feasibility.band === 'green'
      ? 'bg-emerald-400'
      : feasibility.band === 'yellow'
        ? 'bg-amber-400'
        : 'bg-rose-500'

  const bandTextClass =
    feasibility.band === 'green'
      ? 'text-emerald-300'
      : feasibility.band === 'yellow'
        ? 'text-amber-300'
        : 'text-rose-300'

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

      <div className="rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-2 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
          <span className={bandTextClass}>
            Feasibility: <strong className="uppercase">{feasibility.band}</strong>
            {feasibility.blocked ? ' · BLOCKED (>9)' : ''}
          </span>
          <span className="text-slate-300">
            Tries: <strong className="text-sky-300">1 in {feasibility.tries.toLocaleString()}</strong> · Est:{' '}
            <strong className={bandTextClass}>~{feasibility.formattedTime}</strong>
          </span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
          <div
            className={`h-full transition-all ${bandColor}`}
            style={{ width: `${barWidthPct}%` }}
          />
        </div>

        {feasibility.blocked && (
          <div
            role="alert"
            className="flex items-center gap-1.5 text-[11px] text-rose-300 pt-0.5 font-mono"
          >
            <Ban className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>{feasibility.warning ?? 'Start blocked above 9 fixed positions.'}</span>
          </div>
        )}
      </div>
    </div>
  )
}

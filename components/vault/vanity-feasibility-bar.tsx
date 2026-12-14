// components/vault/vanity-feasibility-bar.tsx — Shared memoized feasibility bar (Feasible, Hard, Unrealistic) with informational high-estimate warning
'use client'

import React from 'react'
import { AlertTriangle } from 'lucide-react'
import type { FeasibilityResult } from '@/lib/vanity-positions'

export interface VanityFeasibilityBarProps {
  feasibility: FeasibilityResult
  speed?: number
}

const VanityFeasibilityBarInner = ({
  feasibility,
  speed,
}: VanityFeasibilityBarProps): React.ReactElement => {
  const barWidthPct = Math.min(
    100,
    Math.max(8, Math.round((feasibility.positionCount / 9) * 100))
  )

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

  const safeSpeed = speed && speed > 0 ? Math.round(speed) : null

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-2 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
        <span className={bandTextClass}>
          Feasibility: <strong>{feasibility.label}</strong>
          <span className="text-slate-500 ml-1">
            ({feasibility.positionCount} pos
            {safeSpeed ? ` @ ${safeSpeed.toLocaleString('en-US')}/s` : ''})
          </span>
          {feasibility.positionCount > 9 ? (
            <span className="text-amber-300 font-semibold ml-1">· High compute (&gt;9)</span>
          ) : null}
        </span>
        <span className="text-slate-300">
          Tries:{' '}
          <strong className="text-sky-300">
            1 in {Math.max(1, feasibility.tries).toLocaleString('en-US')}
          </strong>{' '}
          · Est: <strong className={bandTextClass}>~{feasibility.formattedTime}</strong>
        </span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
        <div
          className={`h-full transition-all ${bandColor}`}
          style={{ width: `${barWidthPct}%` }}
        />
      </div>

      {feasibility.positionCount > 9 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-mono"
        >
          <span className="inline-flex items-center gap-1.5 text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              {feasibility.warning ??
                `High compute estimate (${feasibility.positionCount} positions). Start remains enabled.`}
            </span>
          </span>
        </div>
      )}
    </div>
  )
}

export const VanityFeasibilityBar = React.memo(VanityFeasibilityBarInner)

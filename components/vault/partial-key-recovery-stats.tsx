// components/vault/partial-key-recovery-stats.tsx — Stats cards for granularity, known vs blanks, combinations, and non-blocking ETA
'use client'

import React from 'react'
import { Info } from 'lucide-react'
import type { KeyGranularity, KeyRecoverySpeedEstimate, ParsedKeyTemplate } from '@/lib/partial-key-recovery'

export interface PartialKeyRecoveryStatsProps {
  granularity: KeyGranularity
  onGranularityChange: (g: KeyGranularity) => void
  parsed: ParsedKeyTemplate
  estimate: KeyRecoverySpeedEstimate | null
}

export const PartialKeyRecoveryStats = ({
  granularity,
  onGranularityChange,
  parsed,
  estimate,
}: PartialKeyRecoveryStatsProps): React.ReactElement => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
      <div className="p-2 rounded bg-slate-900/70 border border-slate-800/80 flex flex-col gap-1">
        <span className="text-[11px] text-slate-400">Granularity</span>
        <div className="inline-flex rounded border border-slate-800 p-0.5">
          <button
            type="button"
            onClick={() => onGranularityChange('nibble')}
            className={`flex-1 min-h-[44px] px-2 py-1 rounded text-xs transition-colors cursor-pointer ${
              granularity === 'nibble'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Nibble (16)
          </button>
          <button
            type="button"
            onClick={() => onGranularityChange('byte')}
            className={`flex-1 min-h-[44px] px-2 py-1 rounded text-xs transition-colors cursor-pointer ${
              granularity === 'byte'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Byte (256)
          </button>
        </div>
      </div>

      <div className="p-2 rounded bg-slate-900/70 border border-slate-800/80 flex flex-col justify-between">
        <span className="text-[11px] text-slate-400">Known vs Blanks</span>
        <div className="text-base text-slate-100 tabular-nums">
          {parsed.knownCount} known · {parsed.blankCount} blanks
        </div>
      </div>

      <div className="p-2 rounded bg-slate-900/70 border border-slate-800/80 flex flex-col justify-between">
        <span className="text-[11px] text-slate-400">Combinations</span>
        <div className="text-base text-sky-300 font-semibold tabular-nums truncate">
          {estimate?.formattedCombinations ?? '0'}
        </div>
      </div>

      <div className="p-2 rounded bg-slate-900/70 border border-slate-800/80 flex flex-col justify-between">
        <span className="text-[11px] text-slate-400 flex items-center gap-1">
          <span>Est. Time @ 500k/s</span>
          <span title="Information only, never blocking">
            <Info className="w-3 h-3 text-slate-500" />
          </span>
        </span>
        <div className="text-base text-amber-300 font-semibold tabular-nums">
          {estimate?.formattedDuration ?? '—'}
        </div>
      </div>
    </div>
  )
}

// components/vault/vanity-odds-display.tsx — Reusable "Show as: Odds / Absolute count / Both" toggle and 2^160 EVM address-space readout component
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  computeEvmAddressSpaceCount,
  getVanityOddsDisplayMode,
  setVanityOddsDisplayMode,
  subscribeVanityOddsDisplayMode,
  type VanityOddsDisplayMode,
} from '@/lib/vanity-address-space'

export const useVanityOddsDisplayMode = (): [VanityOddsDisplayMode, (next: VanityOddsDisplayMode) => void] => {
  const [mode, setMode] = useState<VanityOddsDisplayMode>(() => getVanityOddsDisplayMode())
  useEffect(() => subscribeVanityOddsDisplayMode(setMode), [])
  return [mode, setVanityOddsDisplayMode]
}

export interface VanityOddsModeToggleProps {
  compact?: boolean
  className?: string
}

export const VanityOddsModeToggle = ({
  compact = false,
  className = '',
}: VanityOddsModeToggleProps): React.ReactElement => {
  const [mode, setMode] = useVanityOddsDisplayMode()
  const options: ReadonlyArray<{ id: VanityOddsDisplayMode; label: string }> = [
    { id: 'odds', label: 'Odds' },
    { id: 'absolute', label: 'Absolute count' },
    { id: 'both', label: 'Both' },
  ]

  return (
    <div
      role="group"
      aria-label="Show vanity rarity as Odds, Absolute count, or Both"
      className={`inline-flex items-center gap-1.5 font-mono ${compact ? 'text-[10px]' : 'text-[11px]'} text-slate-300 ${className}`}
    >
      <span className="text-slate-400">Show as:</span>
      <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5">
        {options.map((opt) => {
          const active = mode === opt.id
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                active ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export interface VanityOddsReadoutProps {
  oddsOneIn: number
  probability?: number
  compact?: boolean
  showComparison?: boolean
  oddsPrefixLabel?: string
  className?: string
}

export const VanityOddsReadout = ({
  oddsOneIn,
  probability,
  compact = false,
  showComparison = true,
  oddsPrefixLabel,
  className = '',
}: VanityOddsReadoutProps): React.ReactElement => {
  const [displayMode] = useVanityOddsDisplayMode()
  const spaceInfo = useMemo(
    () => computeEvmAddressSpaceCount({ probability, oddsOneIn }),
    [probability, oddsOneIn]
  )

  const showOdds = displayMode === 'odds' || displayMode === 'both'
  const showAbsolute = displayMode === 'absolute' || displayMode === 'both'
  const safeOdds = Math.max(1, Math.round(oddsOneIn))

  if (compact) {
    return (
      <span
        className={`inline-flex flex-wrap items-center gap-1 font-mono ${className}`}
        title={`${spaceInfo.summaryLabel} (Exact: ${spaceInfo.exactCountDecimal})`}
      >
        {showOdds && (
          <span className="text-sky-300">
            {oddsPrefixLabel ? `${oddsPrefixLabel} ` : ''}1 in {safeOdds.toLocaleString('en-US')}
          </span>
        )}
        {showOdds && showAbsolute && <span className="text-slate-500">·</span>}
        {showAbsolute && (
          <span className="text-amber-300">
            {spaceInfo.scientificNotation} in 2^160
          </span>
        )}
      </span>
    )
  }

  return (
    <span
      className={`inline-flex flex-wrap items-center gap-1.5 font-mono ${className}`}
      title={`Exact matching addresses in 2^160 space: ${spaceInfo.exactCountDecimal}`}
    >
      {showOdds && (
        <span>
          {oddsPrefixLabel ? <span className="text-slate-400">{oddsPrefixLabel} </span> : null}
          <strong className="text-sky-300">1 in {safeOdds.toLocaleString('en-US')}</strong>
        </span>
      )}
      {showOdds && showAbsolute && <span className="text-slate-500">·</span>}
      {showAbsolute && (
        <span className="text-amber-200">
          <strong className="text-amber-300">{spaceInfo.scientificNotation}</strong> addresses exist with this trait
          {showComparison && (
            <span className="text-slate-400"> — {spaceInfo.magnitudeComparison}</span>
          )}
        </span>
      )}
    </span>
  )
}

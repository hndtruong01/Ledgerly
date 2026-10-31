// components/markets/market-confluence-visuals.tsx — Descriptive visual gauges and deviation icons for Confluence Summary and Historical Log
'use client'

import { ArrowDown, ArrowUp } from 'lucide-react'

/**
 * Computes a neutral-to-warm color along a continuous 0–100 scale.
 * 40–60 is neutral slate; shifting toward 0 or 100 smoothly transitions to warm amber/orange.
 * Purely reflects numeric extremity in 0–100, never directional buy/sell framing.
 */
export const getZeroToHundredExtremityColor = (value: number): string => {
  const clamped = Math.max(0, Math.min(100, value))
  const distFromNeutral = clamped < 40 ? (40 - clamped) / 40 : clamped > 60 ? (clamped - 60) / 40 : 0
  if (distFromNeutral <= 0) return '#94a3b8'
  if (distFromNeutral < 0.5) return '#eab308'
  return '#f59e0b'
}

export const RsiZeroToHundredGauge = ({ value }: { value: number | null }): React.ReactElement | null => {
  if (value === null || !Number.isFinite(value)) return null
  const clamped = Math.max(0, Math.min(100, value))
  const markerColor = getZeroToHundredExtremityColor(clamped)

  return (
    <span
      className="inline-flex items-center gap-1.5 align-middle shrink-0"
      title={`Position: ${clamped.toFixed(1)} / 100 (neutral 40–60, warm near 0 & 100 extremes)`}
    >
      <span
        className="relative inline-block w-16 h-2 rounded-full border border-slate-700/80 overflow-hidden bg-slate-950"
        style={{
          backgroundImage:
            'linear-gradient(90deg, rgba(245,158,11,0.42) 0%, rgba(148,163,184,0.18) 40%, rgba(148,163,184,0.18) 60%, rgba(245,158,11,0.42) 100%)',
        }}
      >
        <span className="absolute inset-y-0 left-[40%] w-px bg-slate-600/70" />
        <span className="absolute inset-y-0 left-[60%] w-px bg-slate-600/70" />
        <span
          className="absolute top-0 bottom-0 w-1.5 -ml-0.5 rounded-full shadow-sm"
          style={{ left: `${clamped}%`, backgroundColor: markerColor }}
        />
      </span>
    </span>
  )
}

export const AtrVolatilityGauge = ({
  currentAtrPct,
  avgAtrPct90d,
}: {
  currentAtrPct: number
  avgAtrPct90d: number
}): React.ReactElement => {
  const ratio = avgAtrPct90d > 0 ? currentAtrPct / avgAtrPct90d : 1
  const pct = Math.max(4, Math.min(100, (ratio / 2) * 100))
  const barColor = ratio > 1.2 ? '#f59e0b' : ratio < 0.8 ? '#64748b' : '#94a3b8'

  return (
    <span
      className="inline-flex items-center gap-1.5 align-middle shrink-0"
      title={`Current ATR ${currentAtrPct.toFixed(2)}% vs 90d avg ${avgAtrPct90d.toFixed(2)}% (${ratio.toFixed(2)}x, center tick = 1.0x 90d avg)`}
    >
      <span className="relative inline-block w-16 h-2 rounded-full bg-slate-950 border border-slate-700/80 overflow-hidden">
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${pct}%`, backgroundColor: barColor }}
        />
        <span className="absolute inset-y-0 left-1/2 w-0.5 bg-slate-200/80 z-10" />
      </span>
    </span>
  )
}

export const VolumeTrendGauge = ({ ratioToAvg }: { ratioToAvg: number }): React.ReactElement => {
  const pct = Math.max(4, Math.min(100, (ratioToAvg / 2) * 100))
  const barColor = ratioToAvg >= 1.0 ? '#38bdf8' : '#64748b'

  return (
    <span
      className="inline-flex items-center gap-1.5 align-middle shrink-0"
      title={`Volume ${ratioToAvg.toFixed(2)}x vs 1.0x 20-period average (center tick = 1.0x)`}
    >
      <span className="relative inline-block w-16 h-2 rounded-full bg-slate-950 border border-slate-700/80 overflow-hidden">
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${pct}%`, backgroundColor: barColor }}
        />
        <span className="absolute inset-y-0 left-1/2 w-0.5 bg-slate-200/80 z-10" />
      </span>
    </span>
  )
}

export const ConfluenceStateVisual = ({
  indicatorId,
  stateLabel,
}: {
  indicatorId: string
  stateLabel: string
}): React.ReactElement => {
  if (indicatorId === 'rsi14') {
    const match = stateLabel.match(/\(([0-9]+(?:\.[0-9]+)?)\)/)
    const val = match ? parseFloat(match[1]) : null
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span>{stateLabel}</span>
        <RsiZeroToHundredGauge value={val} />
      </span>
    )
  }

  if (indicatorId === 'stochRsi') {
    const match = stateLabel.match(/K\s+([0-9]+(?:\.[0-9]+)?)/)
    const kVal = match ? parseFloat(match[1]) : null
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span>{stateLabel}</span>
        <RsiZeroToHundredGauge value={kVal} />
      </span>
    )
  }

  if (indicatorId === 'ma20' || indicatorId === 'ema25') {
    const match = stateLabel.match(/^(Price:\s+(?:above|below|at)\s+[A-Z0-9]+\s+\()([+-]?[0-9]+(?:\.[0-9]+)?%)(\))$/)
    if (!match) return <span>{stateLabel}</span>
    const [, prefix, pctStr, suffix] = match
    const isNegative = pctStr.startsWith('-')
    const signColor = isNegative ? 'text-amber-300' : 'text-sky-300'
    return (
      <span className="inline-flex flex-wrap items-center">
        <span>{prefix}</span>
        <span className={`inline-flex items-center gap-0.5 font-semibold ${signColor}`}>
          {isNegative ? (
            <ArrowDown className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
          ) : (
            <ArrowUp className="w-3 h-3 text-sky-400 shrink-0" aria-hidden="true" />
          )}
          <span>{pctStr}</span>
        </span>
        <span>{suffix}</span>
      </span>
    )
  }

  if (indicatorId === 'atr90') {
    const match = stateLabel.match(/\(([0-9]+(?:\.[0-9]+)?)%\s+vs\s+90d\s+avg\s+([0-9]+(?:\.[0-9]+)?)%\)/)
    const cur = match ? parseFloat(match[1]) : null
    const avg = match ? parseFloat(match[2]) : null
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span>{stateLabel}</span>
        {cur !== null && avg !== null && <AtrVolatilityGauge currentAtrPct={cur} avgAtrPct90d={avg} />}
      </span>
    )
  }

  if (indicatorId === 'vol20') {
    const match = stateLabel.match(/\(([0-9]+(?:\.[0-9]+)?)x\)/)
    const ratio = match ? parseFloat(match[1]) : null
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span>{stateLabel}</span>
        {ratio !== null && <VolumeTrendGauge ratioToAvg={ratio} />}
      </span>
    )
  }

  return <span>{stateLabel}</span>
}

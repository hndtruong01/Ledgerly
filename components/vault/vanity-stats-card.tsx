// components/vault/vanity-stats-card.tsx — Readout card for Vanity probability bar, matches flash, speed, and ETA
'use client'

import React, { useEffect, useRef, useState } from 'react'
import { VanityOddsModeToggle, VanityOddsReadout } from '@/components/vault/vanity-odds-display'
import { formatDurationEta } from '@/lib/vanity'

export interface VanityStatsCardProps {
  probText: string
  probBarPct: number
  expectedAttempts: number
  expectedMatches: number
  meanSeconds: number
  medianSeconds: number
  matchCount: number
  attempts: number
  attemptsPerSecond: number
  effectiveSpeed: number
  stopReason: string | null
  elapsedMs: number
  autoSavePaused?: boolean
}

export const VanityStatsCard = ({
  probText,
  probBarPct,
  expectedAttempts,
  expectedMatches,
  meanSeconds,
  medianSeconds,
  matchCount,
  attempts,
  attemptsPerSecond,
  effectiveSpeed,
  stopReason,
  elapsedMs,
  autoSavePaused,
}: VanityStatsCardProps): React.ReactElement => {
  const prevMatchCountRef = useRef<number>(matchCount)
  const [matchFlash, setMatchFlash] = useState<boolean>(false)

  useEffect(() => {
    if (matchCount > prevMatchCountRef.current) {
      prevMatchCountRef.current = matchCount
      const startTimer = window.setTimeout(() => setMatchFlash(true), 0)
      const endTimer = window.setTimeout(() => setMatchFlash(false), 320)
      return () => {
        window.clearTimeout(startTimer)
        window.clearTimeout(endTimer)
      }
    }
    prevMatchCountRef.current = matchCount
    return undefined
  }, [matchCount])

  const clampedScale = Math.max(0, Math.min(1, probBarPct / 100))

  return (
    <section className="p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-3">
      {autoSavePaused && (
        <div className="px-3 py-1.5 rounded bg-amber-950/60 border border-amber-500/50 text-xs text-amber-200">
          Auto-save paused: Reached maximum 50 auto-saves for this run.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono">
        <div className="flex flex-wrap items-center gap-1.5">
          <span>Cumulative Probability: {probText} (</span>
          <VanityOddsReadout oddsOneIn={expectedAttempts} />
          <span>) · Expected: {expectedMatches.toFixed(3)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <VanityOddsModeToggle compact />
          <span>Mean: {formatDurationEta(meanSeconds)} · Median: {formatDurationEta(medianSeconds)}</span>
        </div>
      </div>
      <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
        <div
          className="h-full w-full bg-sky-400 origin-left opacity-95 motion-safe:transition-transform motion-safe:duration-200 motion-reduce:transition-none"
          style={{ transform: `scaleX(${clampedScale})` }}
        />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-1 font-mono tabular-nums text-xs">
        <div
          className={`rounded px-1.5 py-0.5 -mx-1.5 motion-safe:transition-[transform,opacity] motion-safe:duration-300 motion-reduce:transition-none ${
            matchFlash ? 'motion-safe:scale-105 opacity-100 bg-emerald-950/60' : 'scale-100 opacity-95'
          }`}
        >
          <span className="text-slate-400 block">Matches Found</span>
          <strong className="text-sm text-emerald-400">{matchCount}</strong>
        </div>
        <div><span className="text-slate-400 block">Expected Matches</span><strong className="text-sm text-violet-300">{expectedMatches.toFixed(3)}</strong></div>
        <div><span className="text-slate-400 block">Attempts</span><strong className="text-sm text-slate-100">{attempts.toLocaleString()}</strong></div>
        <div><span className="text-slate-400 block">Speed</span><strong className="text-sm text-sky-300">{attemptsPerSecond > 0 ? `${attemptsPerSecond.toLocaleString()} /s` : `~${effectiveSpeed.toLocaleString()} /s`}</strong></div>
        <div><span className="text-slate-400 block">Stop Reason</span><strong className="text-sm text-slate-100">{stopReason ?? '—'}</strong></div>
        <div><span className="text-slate-400 block">Elapsed Time</span><strong className="text-sm text-amber-300">{(elapsedMs / 1000).toFixed(2)}s</strong></div>
      </div>
    </section>
  )
}

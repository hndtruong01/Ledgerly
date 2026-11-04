// components/vault/vanity-stats-card.tsx — Readout card for Vanity probability bar, 2^160 address count, speed, matches, and ETA
'use client'

import React from 'react'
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
        <div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${probBarPct}%` }} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-1 font-mono tabular-nums text-xs">
        <div><span className="text-slate-400 block">Matches Found</span><strong className="text-sm text-emerald-400">{matchCount}</strong></div>
        <div><span className="text-slate-400 block">Expected Matches</span><strong className="text-sm text-violet-300">{expectedMatches.toFixed(3)}</strong></div>
        <div><span className="text-slate-400 block">Attempts</span><strong className="text-sm text-slate-100">{attempts.toLocaleString()}</strong></div>
        <div><span className="text-slate-400 block">Speed</span><strong className="text-sm text-sky-300">{attemptsPerSecond > 0 ? `${attemptsPerSecond.toLocaleString()} /s` : `~${effectiveSpeed.toLocaleString()} /s`}</strong></div>
        <div><span className="text-slate-400 block">Stop Reason</span><strong className="text-sm text-slate-100">{stopReason ?? '—'}</strong></div>
        <div><span className="text-slate-400 block">Elapsed Time</span><strong className="text-sm text-amber-300">{(elapsedMs / 1000).toFixed(2)}s</strong></div>
      </div>
    </section>
  )
}

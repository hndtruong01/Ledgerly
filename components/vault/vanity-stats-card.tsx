// components/vault/vanity-stats-card.tsx — Single horizontal Stat Strip replacing multi-box probability cards and ETA lines
'use client'

import React, { useEffect, useRef, useState } from 'react'
import { VanityOddsReadout } from '@/components/vault/vanity-odds-display'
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

  return (
    <section
      aria-label="Search statistics strip"
      className="px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-2"
    >
      {autoSavePaused && (
        <div className="px-2.5 py-1 rounded bg-amber-950/60 border border-amber-500/50 text-xs text-amber-200">
          Auto-save paused: Reached low-specialness auto-save threshold for this run.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 font-mono tabular-nums text-xs text-slate-300">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-400">Odds:</span>
          <VanityOddsReadout compact oddsOneIn={expectedAttempts} />
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            <span className="text-slate-400">Prob: </span>
            <strong className="text-emerald-300">{probText}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            <span className="text-slate-400">ETA: </span>
            <strong className="text-emerald-300">{formatDurationEta(meanSeconds)}</strong>
            <span className="text-slate-500"> (med {formatDurationEta(medianSeconds)})</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-1.5 py-0.5 rounded transition-colors ${
              matchFlash ? 'bg-emerald-950/80 text-emerald-200' : ''
            }`}
          >
            <span className="text-slate-400">Matches: </span>
            <strong className="text-emerald-400">{matchCount}</strong>
            <span className="text-slate-500"> (exp {expectedMatches.toFixed(2)})</span>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            <span className="text-slate-400">Tries: </span>
            <strong className="text-slate-100">{attempts.toLocaleString()}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            <span className="text-slate-400">Speed: </span>
            <strong className="text-sky-300">
              {attemptsPerSecond > 0
                ? `${attemptsPerSecond.toLocaleString()}/s`
                : `~${effectiveSpeed.toLocaleString()}/s`}
            </strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            <span className="text-slate-400">Time: </span>
            <strong className="text-amber-300">{(elapsedMs / 1000).toFixed(1)}s</strong>
          </span>
          {stopReason && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>
                <span className="text-slate-400">Stop: </span>
                <strong className="text-slate-200">{stopReason}</strong>
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

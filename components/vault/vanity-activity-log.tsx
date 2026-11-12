// components/vault/vanity-activity-log.tsx — Collapsible 50-line ring-buffer live activity log with seeds/s, addresses/s, per-worker health dots, warming-up state, and 5s no-samples warning
'use client'

import React, { useEffect, useState } from 'react'
import { Activity, AlertTriangle, ChevronDown, ChevronUp, Loader2, Pause, Play, Trash2 } from 'lucide-react'
import { VanityActivityLogRow } from '@/components/vault/vanity-activity-log-row'

export interface VanityActivityLogLine {
  id: number
  timeText: string
  address: string
  matchedPrefixLen: number
  targetLen: number
  isNearMiss: boolean
  highlightRange?: [number, number]
  highlightRanges?: Array<[number, number]>
  matchedPatternId?: string
  matchedPatternLabel?: string
  matchedPatternIndex?: number
  accountIndex?: number
  attempts?: number
}

export interface VanityActivityLogProps {
  lines: VanityActivityLogLine[]
  bestMatch: { len: number; targetLen: number; address: string; patternLabel?: string; patternIndex?: number } | null
  workerAttemptsPerSec: number
  seedsPerSec?: number
  generationMode?: 'raw-key' | 'seed-12'
  workerCount?: number
  perWorkerSpeeds?: number[]
  elapsedMs?: number
  nearMissCount: number
  isLogPaused: boolean
  onTogglePauseLog: () => void
  onClearLog: () => void
}

const NO_SAMPLES_WARN_MS = 5000

export const VanityActivityLog = ({
  lines,
  bestMatch,
  workerAttemptsPerSec,
  seedsPerSec = 0,
  generationMode = 'raw-key',
  workerCount = 1,
  perWorkerSpeeds = [],
  elapsedMs = 0,
  nearMissCount,
  isLogPaused,
  onTogglePauseLog,
  onClearLog,
}: VanityActivityLogProps): React.ReactElement => {
  const [expanded, setExpanded] = useState<boolean>(true)
  const [waitExpired, setWaitExpired] = useState<boolean>(false)
  const hasSamples = lines.length > 0

  useEffect(() => {
    if (hasSamples) {
      setWaitExpired(false)
      return
    }
    const timer = window.setTimeout(() => setWaitExpired(true), NO_SAMPLES_WARN_MS)
    return () => window.clearTimeout(timer)
  }, [hasSamples])

  const isNoSamplesAfter5s = !hasSamples && (waitExpired || elapsedMs >= NO_SAMPLES_WARN_MS)
  const isWarmingUp = !hasSamples && !isNoSamplesAfter5s
  const totalWorkers = Math.max(1, workerCount, perWorkerSpeeds.length)
  const workerSlots = Array.from({ length: totalWorkers }, (_, idx) => perWorkerSpeeds[idx] ?? 0)

  return (
    <section className="px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
        <button type="button" onClick={() => setExpanded((prev) => !prev)} aria-expanded={expanded} className="inline-flex items-center gap-2 text-left text-slate-200 hover:text-sky-300 cursor-pointer min-w-0">
          <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-sans font-semibold text-slate-100 shrink-0">Live Worker Activity Log</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
        </button>

        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {generationMode === 'seed-12' && (
            <span><span className="text-slate-400">Seeds: </span><strong className="text-violet-300">{seedsPerSec > 0 ? `${seedsPerSec.toLocaleString()} seeds/s` : '—'}</strong></span>
          )}
          <span><span className="text-slate-400">Addresses: </span><strong className="text-sky-300">{workerAttemptsPerSec > 0 ? `${workerAttemptsPerSec.toLocaleString()} addr/s` : '—'}</strong></span>
          <span className="truncate">
            <span className="text-slate-400">Best match: </span>
            {bestMatch && bestMatch.len > 0 ? (
              <strong className="text-emerald-300" title={bestMatch.address}>
                {bestMatch.len}/{bestMatch.targetLen} chars{bestMatch.patternLabel ? ` [${bestMatch.patternLabel}]` : ''} ({bestMatch.address.slice(0, 10)}…)
              </strong>
            ) : (
              <span className="text-slate-500">0 chars</span>
            )}
          </span>
          <span><span className="text-slate-400">Near-miss: </span><strong className="text-amber-300">{nearMissCount.toLocaleString()}</strong></span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button type="button" onClick={onTogglePauseLog} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-sans font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
            {isLogPaused ? <Play className="w-3 h-3 text-emerald-400" /> : <Pause className="w-3 h-3 text-amber-400" />}
            <span>{isLogPaused ? 'Resume' : 'Pause'}</span>
          </button>
          <button type="button" disabled={lines.length === 0 && nearMissCount === 0} onClick={onClearLog} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-sans font-medium text-slate-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer">
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70 text-[11px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-400">Worker health:</span>
          {workerSlots.map((spd, idx) => (
            <span key={idx} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300">
              <span className={`w-2 h-2 rounded-full ${spd > 0 ? 'bg-emerald-400' : isNoSamplesAfter5s ? 'bg-rose-400' : 'bg-amber-400 animate-pulse'}`} />
              <span>W{idx + 1}: {spd > 0 ? `${spd.toLocaleString()}/s` : 'warming'}</span>
            </span>
          ))}
        </div>
        {isWarmingUp && <span className="inline-flex items-center gap-1 text-amber-300"><Loader2 className="w-3 h-3 animate-spin" /><span>Warming up workers…</span></span>}
        {isNoSamplesAfter5s && <span role="alert" className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/50 bg-amber-950/50 text-amber-200"><AlertTriangle className="w-3 h-3 text-amber-400" /><span>No samples received after 5s — check worker thread health</span></span>}
      </div>

      {expanded && (
        <div className="rounded-md border border-slate-800 bg-slate-950 overflow-hidden">
          {lines.length === 0 ? (
            <div className="h-20 flex items-center justify-center px-3 text-xs font-mono text-slate-400">
              {isNoSamplesAfter5s
                ? 'Warning: No candidate samples received after 5 seconds (max 10 samples/s expected).'
                : 'Warming up pipeline — waiting for first candidate samples (max 10 samples/s · never logs mnemonic)…'}
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-900 font-mono text-xs">
              {lines.map((line, idx) => <VanityActivityLogRow key={line.id} line={line} isNewest={idx === 0} />)}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

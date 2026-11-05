// components/vault/vanity-activity-log.tsx — Collapsible 50-line ring-buffer live activity log with 1-line summary (best match, speed, near-miss count)
'use client'

import React, { useState } from 'react'
import { Activity, ChevronDown, ChevronUp, Pause, Play, Trash2 } from 'lucide-react'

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
}

export interface VanityActivityLogProps {
  lines: VanityActivityLogLine[]
  bestMatch: { len: number; targetLen: number; address: string; patternLabel?: string; patternIndex?: number } | null
  workerAttemptsPerSec: number
  nearMissCount: number
  isLogPaused: boolean
  onTogglePauseLog: () => void
  onClearLog: () => void
}

const PATTERN_COLORS: ReadonlyArray<{
  badge: string
  dot: string
  highlight: string
}> = [
  { badge: 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300', dot: 'bg-emerald-400', highlight: 'text-emerald-200 font-bold bg-emerald-950/90 border-b border-emerald-400' },
  { badge: 'bg-sky-950/70 border-sky-500/50 text-sky-300', dot: 'bg-sky-400', highlight: 'text-sky-200 font-bold bg-sky-950/90 border-b border-sky-400' },
  { badge: 'bg-fuchsia-950/70 border-fuchsia-500/50 text-fuchsia-300', dot: 'bg-fuchsia-400', highlight: 'text-fuchsia-200 font-bold bg-fuchsia-950/90 border-b border-fuchsia-400' },
  { badge: 'bg-cyan-950/70 border-cyan-500/50 text-cyan-300', dot: 'bg-cyan-400', highlight: 'text-cyan-200 font-bold bg-cyan-950/90 border-b border-cyan-400' },
  { badge: 'bg-purple-950/70 border-purple-500/50 text-purple-300', dot: 'bg-purple-400', highlight: 'text-purple-200 font-bold bg-purple-950/90 border-b border-purple-400' },
  { badge: 'bg-rose-950/70 border-rose-500/50 text-rose-300', dot: 'bg-rose-400', highlight: 'text-rose-200 font-bold bg-rose-950/90 border-b border-rose-400' },
  { badge: 'bg-lime-950/70 border-lime-500/50 text-lime-300', dot: 'bg-lime-400', highlight: 'text-lime-200 font-bold bg-lime-950/90 border-b border-lime-400' },
  { badge: 'bg-orange-950/70 border-orange-500/50 text-orange-300', dot: 'bg-orange-400', highlight: 'text-orange-200 font-bold bg-orange-950/90 border-b border-orange-400' },
]

const renderHighlightedBody = (
  body: string,
  ranges: Array<[number, number]>,
  highlightClass: string
): React.ReactNode => {
  const len = body.length
  const mask = new Array<boolean>(len).fill(false)
  for (const [rawS, rawE] of ranges) {
    const s = Math.max(0, Math.min(len, rawS))
    const e = Math.max(s, Math.min(len, rawE))
    for (let i = s; i < e; i += 1) mask[i] = true
  }
  const nodes: React.ReactNode[] = []
  let idx = 0
  while (idx < len) {
    const isHit = mask[idx]
    let end = idx + 1
    while (end < len && mask[end] === isHit) end += 1
    const chunk = body.slice(idx, end)
    nodes.push(
      isHit ? (
        <span key={idx} className={`${highlightClass} px-0.5 rounded-xs`}>
          {chunk}
        </span>
      ) : (
        <span key={idx}>{chunk}</span>
      )
    )
    idx = end
  }
  return nodes
}

export const VanityActivityLog = ({
  lines,
  bestMatch,
  workerAttemptsPerSec,
  nearMissCount,
  isLogPaused,
  onTogglePauseLog,
  onClearLog,
}: VanityActivityLogProps): React.ReactElement => {
  const [expanded, setExpanded] = useState<boolean>(false)

  return (
    <section className="px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-2 text-left text-slate-200 hover:text-sky-300 cursor-pointer min-w-0"
        >
          <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-sans font-semibold text-slate-100 shrink-0">Live Worker Activity Log</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
        </button>

        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <span className="truncate">
            <span className="text-slate-400">Best match so far: </span>
            {bestMatch && bestMatch.len > 0 ? (
              <strong className="text-emerald-300" title={bestMatch.address}>
                {bestMatch.len}/{bestMatch.targetLen} chars{bestMatch.patternLabel ? ` [${bestMatch.patternLabel}]` : ''} ({bestMatch.address.slice(0, 10)}…)
              </strong>
            ) : (
              <span className="text-slate-500">0 chars</span>
            )}
          </span>
          <span>
            <span className="text-slate-400">Speed: </span>
            <strong className="text-sky-300">{workerAttemptsPerSec > 0 ? `${workerAttemptsPerSec.toLocaleString()} /s` : '—'}</strong>
          </span>
          <span>
            <span className="text-slate-400">Near-miss count: </span>
            <strong className="text-amber-300">{nearMissCount.toLocaleString()}</strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onTogglePauseLog}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-sans font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"
          >
            {isLogPaused ? <Play className="w-3 h-3 text-emerald-400" /> : <Pause className="w-3 h-3 text-amber-400" />}
            <span>{isLogPaused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            disabled={lines.length === 0 && nearMissCount === 0}
            onClick={onClearLog}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-sans font-medium text-slate-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="rounded-md border border-slate-800 bg-slate-950 overflow-hidden">
          {lines.length === 0 ? (
            <div className="h-24 flex items-center justify-center text-xs font-mono text-slate-500">
              Waiting for candidate samples (max 10 samples/s · 50-line ring buffer)…
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-900 font-mono text-xs">
              {lines.map((line, idx) => {
                const body = line.address.startsWith('0x') ? line.address.slice(2) : line.address
                const paletteIdx = (line.matchedPatternIndex ?? 0) % PATTERN_COLORS.length
                const palette = PATTERN_COLORS[paletteIdx] ?? PATTERN_COLORS[0]!
                const activeRanges: Array<[number, number]> =
                  line.highlightRanges && line.highlightRanges.length > 0
                    ? line.highlightRanges
                    : line.highlightRange
                      ? [line.highlightRange]
                      : line.matchedPrefixLen > 0
                        ? [[0, line.matchedPrefixLen]]
                        : []
                const isNewest = idx === 0

                return (
                  <div
                    key={line.id}
                    className={`min-h-7 py-1 px-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 whitespace-nowrap overflow-hidden ${
                      isNewest ? 'bg-sky-950/20 motion-safe:transition-opacity motion-safe:duration-150 motion-reduce:transition-none' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">{line.timeText}</span>
                      <span className="truncate text-slate-300">
                        <span className="text-slate-500">0x</span>
                        {renderHighlightedBody(body, activeRanges, palette.highlight)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {line.matchedPatternLabel && (
                        <span
                          title={`Scored against Pattern #${(line.matchedPatternIndex ?? 0) + 1}: ${line.matchedPatternLabel}`}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono rounded border ${palette.badge}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${palette.dot}`} />
                          <span>#{((line.matchedPatternIndex ?? 0) + 1)} {line.matchedPatternLabel}</span>
                        </span>
                      )}
                      {line.isNearMiss && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-semibold uppercase rounded border ${
                            line.matchedPrefixLen >= line.targetLen
                              ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                              : 'bg-amber-950/70 border-amber-600/60 text-amber-300'
                          }`}
                        >
                          {line.matchedPrefixLen >= line.targetLen
                            ? `Match / Case (${line.matchedPrefixLen}/${line.targetLen})`
                            : `Near miss (${line.matchedPrefixLen}/${line.targetLen})`}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

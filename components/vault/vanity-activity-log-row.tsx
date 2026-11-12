// components/vault/vanity-activity-log-row.tsx — Single candidate sample row in the live activity log (address, prefix-match length, index, attempts)
'use client'

import React from 'react'
import type { VanityActivityLogLine } from '@/components/vault/vanity-activity-log'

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

export interface VanityActivityLogRowProps {
  line: VanityActivityLogLine
  isNewest: boolean
}

export const VanityActivityLogRow = ({
  line,
  isNewest,
}: VanityActivityLogRowProps): React.ReactElement => {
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

  return (
    <div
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
        <span className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-slate-800 bg-slate-900 text-slate-300">
          prefix {line.matchedPrefixLen}/{line.targetLen}
        </span>
        {line.accountIndex !== undefined && (
          <span className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-violet-500/40 bg-violet-950/60 text-violet-300">
            idx #{line.accountIndex}
          </span>
        )}
        {line.attempts !== undefined && (
          <span className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-slate-800 bg-slate-900/80 text-slate-400">
            #{line.attempts.toLocaleString()} tries
          </span>
        )}
        {line.matchedPatternLabel && (
          <span
            title={`Scored against Pattern #${(line.matchedPatternIndex ?? 0) + 1}: ${line.matchedPatternLabel}`}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono rounded border ${palette.badge}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${palette.dot}`} />
            <span>#{(line.matchedPatternIndex ?? 0) + 1} {line.matchedPatternLabel}</span>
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
}

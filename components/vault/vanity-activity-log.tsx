// components/vault/vanity-activity-log.tsx — 50-line ring-buffer live activity log with 5fps rAF render throttle, exact highlight range, near-miss badge, and summary strip (never holds private keys)
'use client'

import { useState } from 'react'
import { Activity, ChevronDown, ChevronUp, Pause, Play, Trash2 } from 'lucide-react'

export interface VanityActivityLogLine {
  id: number
  timeText: string
  address: string
  matchedPrefixLen: number
  targetLen: number
  isNearMiss: boolean
  highlightRange?: [number, number]
}

export interface VanityActivityLogProps {
  lines: VanityActivityLogLine[]
  bestMatch: { len: number; targetLen: number; address: string } | null
  workerAttemptsPerSec: number
  nearMissCount: number
  isLogPaused: boolean
  onTogglePauseLog: () => void
  onClearLog: () => void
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
  // Collapsed by default on mobile (< 640px), expanded on sm+ screens
  const [mobileOpen, setMobileOpen] = useState<boolean>(false)

  return (
    <section className="p-4 sm:p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-100">Live Worker Activity Log</h3>
          <span className="text-[11px] font-mono text-slate-400">(max 10 samples/s · 50-line ring buffer · public addresses only)</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileOpen((p) => !p)}
            className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded cursor-pointer"
          >
            <span>{mobileOpen ? 'Hide Log' : 'Show Log'}</span>
            {mobileOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onTogglePauseLog}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"
          >
            {isLogPaused ? <Play className="w-3 h-3 text-emerald-400" /> : <Pause className="w-3 h-3 text-amber-400" />}
            <span>{isLogPaused ? 'Resume log' : 'Pause log'}</span>
          </button>

          <button
            type="button"
            disabled={lines.length === 0 && nearMissCount === 0}
            onClick={onClearLog}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-2.5 rounded-md bg-slate-950/90 border border-slate-800 text-xs font-mono tabular-nums">
        <div className="flex items-center justify-between sm:justify-start gap-2">
          <span className="text-slate-400">Best match so far:</span>
          {bestMatch && bestMatch.len > 0 ? (
            <span className="text-emerald-300 font-semibold truncate" title={bestMatch.address}>
              {bestMatch.len}/{bestMatch.targetLen} chars ({bestMatch.address.slice(0, 10)}…)
            </span>
          ) : (
            <span className="text-slate-500">0 chars</span>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-2">
          <span className="text-slate-400">Speed / worker:</span>
          <span className="text-sky-300 font-semibold">
            {workerAttemptsPerSec > 0 ? `${workerAttemptsPerSec.toLocaleString()} /s` : '—'}
          </span>
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-2">
          <span className="text-slate-400">Near-miss count:</span>
          <span className="text-amber-300 font-semibold">{nearMissCount.toLocaleString()}</span>
        </div>
      </div>

      {/* Ring buffer log body: collapsed by default on mobile (< 640px) unless mobileOpen is true */}
      <div className={`${mobileOpen ? 'block' : 'hidden'} sm:block rounded-md border border-slate-800 bg-slate-950 overflow-hidden`}>
        {lines.length === 0 ? (
          <div className="h-28 flex items-center justify-center text-xs font-mono text-slate-500">
            Waiting for candidate samples… Start the generator to inspect live candidate stream.
          </div>
        ) : (
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-900 font-mono text-xs">
            {lines.map((line, idx) => {
              const body = line.address.startsWith('0x') ? line.address.slice(2) : line.address
              const [rawStart, rawEnd] = line.highlightRange ?? [0, line.matchedPrefixLen]
              const start = Math.max(0, Math.min(body.length, rawStart))
              const end = Math.max(start, Math.min(body.length, rawEnd))
              const beforePart = body.slice(0, start)
              const matchedPart = body.slice(start, end)
              const afterPart = body.slice(end)
              const isNewest = idx === 0

              return (
                <div
                  key={line.id}
                  className={`h-7 px-3 flex items-center justify-between gap-2 whitespace-nowrap overflow-hidden ${
                    isNewest ? 'bg-sky-950/20 motion-safe:transition-opacity motion-safe:duration-150 motion-reduce:transition-none' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] text-slate-500 tabular-nums shrink-0">{line.timeText}</span>
                    <span className="truncate text-slate-300">
                      <span className="text-slate-500">0x</span>
                      <span>{beforePart}</span>
                      {matchedPart && (
                        <span className="text-emerald-300 font-bold bg-emerald-950/80 border-b border-emerald-400 px-0.5 rounded-xs">
                          {matchedPart}
                        </span>
                      )}
                      <span>{afterPart}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {line.isNearMiss && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase rounded bg-amber-950/70 border border-amber-600/60 text-amber-300">
                        Near miss ({line.matchedPrefixLen}/{line.targetLen})
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}

// components/vault/batch-activity-log.tsx — 50-line ring-buffer live activity log for Wordlist Generate tab (5fps rAF throttle, fixed-height rows, newest-line fade, never holds seeds)
'use client'

import { useState } from 'react'
import { Activity, ChevronDown, ChevronUp, Pause, Play, Trash2 } from 'lucide-react'

export interface BatchActivityLogLine {
  id: number
  timeText: string
  index: number
  derivedAddress: string
  checksumStatus: 'valid' | 'invalid'
}

export interface BatchActivityLogProps {
  lines: BatchActivityLogLine[]
  generatedCount: number
  validCount: number
  speedPerSec: number
  elapsedMs: number
  isLogPaused: boolean
  onTogglePauseLog: () => void
  onClearLog: () => void
}

export const BatchActivityLog = ({
  lines,
  generatedCount,
  validCount,
  speedPerSec,
  elapsedMs,
  isLogPaused,
  onTogglePauseLog,
  onClearLog,
}: BatchActivityLogProps): React.ReactElement => {
  // Collapsed by default on mobile (< 640px), expanded on sm+ viewports
  const [mobileOpen, setMobileOpen] = useState<boolean>(false)

  return (
    <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-lg space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400 shrink-0" />
          <h3 className="text-xs sm:text-sm font-semibold text-slate-100">Live Activity Log</h3>
          <span className="text-[11px] font-mono text-slate-400">
            (max 10 samples/s · 50-line ring buffer · public addresses only)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileOpen((p) => !p)}
            aria-expanded={mobileOpen}
            className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded cursor-pointer"
          >
            <span>{mobileOpen ? 'Hide Log' : 'Show Log'}</span>
            {mobileOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onTogglePauseLog}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"
          >
            {isLogPaused ? (
              <Play className="w-3 h-3 text-emerald-400" />
            ) : (
              <Pause className="w-3 h-3 text-amber-400" />
            )}
            <span>{isLogPaused ? 'Resume log' : 'Pause log'}</span>
          </button>

          <button
            type="button"
            disabled={lines.length === 0}
            onClick={onClearLog}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Summary Strip: generated, valid, speed per second, elapsed */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-md bg-slate-900/90 border border-slate-800 text-xs font-mono tabular-nums">
        <div className="flex items-center justify-between sm:justify-start gap-2">
          <span className="text-slate-400">Generated:</span>
          <span className="text-sky-300 font-semibold">{generatedCount.toLocaleString()}</span>
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-2">
          <span className="text-slate-400">Valid:</span>
          <span className="text-emerald-300 font-semibold">{validCount.toLocaleString()}</span>
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-2">
          <span className="text-slate-400">Speed/sec:</span>
          <span className="text-violet-300 font-semibold">
            {speedPerSec > 0 ? `${speedPerSec.toLocaleString()} /s` : '—'}
          </span>
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-2">
          <span className="text-slate-400">Elapsed:</span>
          <span className="text-amber-300 font-semibold">{(elapsedMs / 1000).toFixed(1)}s</span>
        </div>
      </div>

      {/* Ring buffer rows: collapsed by default on mobile (< 640px) */}
      <div className={`${mobileOpen ? 'block' : 'hidden'} sm:block rounded-md border border-slate-800 bg-slate-950 overflow-hidden`}>
        {lines.length === 0 ? (
          <div className="h-24 flex items-center justify-center text-xs font-mono text-slate-500 px-3 text-center">
            No sampled activity lines yet. Press Start to stream live checksum &amp; derivation samples (never seeds).
          </div>
        ) : (
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-900 font-mono text-xs">
            {lines.map((line, idx) => {
              const isNewest = idx === 0
              const isValid = line.checksumStatus === 'valid'
              return (
                <div
                  key={line.id}
                  className={`h-7 px-3 flex items-center justify-between gap-2 whitespace-nowrap overflow-hidden ${
                    isNewest
                      ? 'bg-sky-950/25 motion-safe:animate-[pulse_0.35s_ease-in-out_1] motion-reduce:animate-none motion-reduce:transition-none'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] text-slate-500 tabular-nums shrink-0">{line.timeText}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">#{line.index}</span>
                    <span className="truncate text-slate-200">{line.derivedAddress}</span>
                  </div>

                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-semibold uppercase rounded shrink-0 ${
                      isValid
                        ? 'bg-emerald-950/70 border border-emerald-600/50 text-emerald-300'
                        : 'bg-rose-950/70 border border-rose-600/50 text-rose-300'
                    }`}
                  >
                    {isValid ? 'Valid' : 'Invalid'}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

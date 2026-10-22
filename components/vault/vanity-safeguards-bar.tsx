// components/vault/vanity-safeguards-bar.tsx — Vanity stop limits, live countdowns, 3s benchmark control, >24h confirm, and >30d disable gate
'use client'

import { AlertTriangle, Ban, Gauge } from 'lucide-react'
import {
  CONFIRM_EXPECTED_SECONDS,
  formatDurationEta,
  MAX_ALLOWED_EXPECTED_SECONDS,
  type VanityStopMode,
} from '@/lib/vanity'

interface VanitySafeguardsBarProps {
  stopMode: VanityStopMode
  onChangeStopMode: (mode: VanityStopMode) => void
  targetMatches: number
  onChangeTargetMatches: (n: number) => void
  targetSeconds: number
  onChangeTargetSeconds: (s: number) => void
  maxRunMinutes: number
  onChangeMaxRunMinutes: (m: number) => void
  maxAttemptsCap: number
  onChangeMaxAttemptsCap: (a: number) => void
  meanSeconds: number
  medianSeconds: number
  confirmedOver24h: boolean
  onChangeConfirmedOver24h: (checked: boolean) => void
  measuredSpeed: number
  isBenchmarking: boolean
  onRunBenchmark: () => void
  isRunning: boolean
  elapsedMs: number
  attempts: number
}

export const VanitySafeguardsBar = ({
  stopMode, onChangeStopMode, targetMatches, onChangeTargetMatches, targetSeconds, onChangeTargetSeconds,
  maxRunMinutes, onChangeMaxRunMinutes, maxAttemptsCap, onChangeMaxAttemptsCap,
  meanSeconds, medianSeconds, confirmedOver24h, onChangeConfirmedOver24h,
  measuredSpeed, isBenchmarking, onRunBenchmark, isRunning, elapsedMs, attempts,
}: VanitySafeguardsBarProps): React.ReactElement => {
  const exceeds24h = meanSeconds > CONFIRM_EXPECTED_SECONDS
  const exceeds30d = meanSeconds > MAX_ALLOWED_EXPECTED_SECONDS

  const effectiveLimitSec = stopMode === 'duration'
    ? Math.min(targetSeconds, maxRunMinutes * 60)
    : maxRunMinutes * 60
  const remainingSec = Math.max(0, effectiveLimitSec - Math.floor(elapsedMs / 1000))
  const remainingAttempts = maxAttemptsCap > 0 ? Math.max(0, maxAttemptsCap - attempts) : 0

  return (
    <div className="space-y-3">
      {/* Stop Mode & Hard Stop Limits */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-md border border-slate-800 bg-slate-950/70">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-300">Stop Mode</label>
          <select
            disabled={isRunning || isBenchmarking} value={stopMode}
            onChange={(e) => onChangeStopMode(e.target.value as VanityStopMode)}
            className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"
          >
            <option value="matches">After N matches</option>
            <option value="duration">After T seconds</option>
            <option value="manual">Until I press Stop (or limit)</option>
          </select>
        </div>

        {stopMode === 'matches' && (
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-300">Target Matches (1–50)</label>
            <input
              type="number" min={1} max={50} disabled={isRunning || isBenchmarking} value={targetMatches}
              onChange={(e) => onChangeTargetMatches(Math.max(1, Math.min(50, Number(e.target.value) || 5)))}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
            />
          </div>
        )}
        {stopMode === 'duration' && (
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-300">Target Seconds (1–600s)</label>
            <input
              type="number" min={1} max={600} disabled={isRunning || isBenchmarking} value={targetSeconds}
              onChange={(e) => onChangeTargetSeconds(Math.max(1, Math.min(600, Number(e.target.value) || 30)))}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
            />
          </div>
        )}
        {stopMode === 'manual' && (
          <div className="space-y-1">
            <span className="block text-xs font-medium text-slate-300">Benchmark Throughput</span>
            <button
              type="button" disabled={isRunning || isBenchmarking} onClick={onRunBenchmark}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 cursor-pointer"
            >
              <Gauge className="w-3.5 h-3.5" />
              <span>{isBenchmarking ? 'Benchmarking (3s)...' : `Re-benchmark (${measuredSpeed.toLocaleString()}/s)`}</span>
            </button>
          </div>
        )}

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label className="font-medium text-slate-300">Max Run Time (1–1440m)</label>
            <span className="font-mono text-[11px] text-amber-300 tabular-nums">
              Left: {formatDurationEta(remainingSec)}
            </span>
          </div>
          <input
            type="number" min={1} max={1440} disabled={isRunning || isBenchmarking} value={maxRunMinutes}
            onChange={(e) => onChangeMaxRunMinutes(Math.max(1, Math.min(1440, Number(e.target.value) || 10)))}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label className="font-medium text-slate-300">Max Attempts Limit</label>
            <span className="font-mono text-[11px] text-amber-300 tabular-nums">
              Left: {remainingAttempts.toLocaleString()}
            </span>
          </div>
          <input
            type="number" min={10000} step={100000} disabled={isRunning || isBenchmarking} value={maxAttemptsCap}
            onChange={(e) => onChangeMaxAttemptsCap(Math.max(10000, Number(e.target.value) || 50_000_000))}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
          />
        </div>
      </div>

      {/* Benchmark & Mean / Median Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded border border-slate-800 bg-slate-950/50 text-xs font-mono">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-400">
            Measured Speed: <strong className="text-sky-300">{isBenchmarking ? 'Measuring (3s)…' : `${measuredSpeed.toLocaleString()} /s`}</strong>
          </span>
          <span className="text-slate-400">Mean ETA: <strong className="text-emerald-300">{formatDurationEta(meanSeconds)}</strong></span>
          <span className="text-slate-400">Median (0.693×): <strong className="text-sky-300">{formatDurationEta(medianSeconds)}</strong></span>
        </div>
        <button
          type="button" disabled={isRunning || isBenchmarking} onClick={onRunBenchmark}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-sky-300 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          <Gauge className="w-3 h-3" /><span>{isBenchmarking ? 'Running 3s test…' : '3s Benchmark'}</span>
        </button>
      </div>

      {/* Safeguard: >24h explicit confirmation checkbox */}
      {exceeds24h && !exceeds30d && (
        <label className="flex items-center gap-2.5 p-3 text-xs text-amber-200 bg-amber-950/30 border border-amber-600/50 rounded-md cursor-pointer">
          <input
            type="checkbox" disabled={isRunning} checked={confirmedOver24h}
            onChange={(e) => onChangeConfirmedOver24h(e.target.checked)}
            className="rounded border-amber-500 bg-slate-950 text-amber-400"
          />
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Mean expected time ({formatDurationEta(meanSeconds)}) exceeds 24 hours (median {formatDurationEta(medianSeconds)}). Check to confirm before starting.
          </span>
        </label>
      )}

      {/* Safeguard: >30d hard block */}
      {exceeds30d && (
        <div className="flex items-center gap-2.5 p-3 text-xs font-semibold text-rose-200 bg-rose-950/50 border border-rose-500/70 rounded-md">
          <Ban className="w-4 h-4 text-rose-400 shrink-0" />
          <span>Pattern too hard for the browser, shorten it (mean {formatDurationEta(meanSeconds)} &gt; 30 days).</span>
        </div>
      )}
    </div>
  )
}

// components/vault/vanity-safeguards-bar.tsx — Vanity stop limits under "Advanced limits" toggle, live time/attempts progress bars while running, 3s benchmark, and >24h/>30d safeguards
'use client'

import React, { useState } from 'react'
import { AlertTriangle, Ban, ChevronDown, ChevronUp, Gauge, SlidersHorizontal } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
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

const MATCH_PRESETS = [{ label: '1', value: 1 }, { label: '5', value: 5 }, { label: '10', value: 10 }, { label: '25', value: 25 }, { label: '50', value: 50 }]
const SEC_PRESETS = [{ label: '15s', value: 15 }, { label: '30s', value: 30 }, { label: '60s', value: 60 }, { label: '300s', value: 300 }]
const MIN_PRESETS = [{ label: '5m', value: 5 }, { label: '10m', value: 10 }, { label: '30m', value: 30 }, { label: '60m', value: 60 }]
const ATTEMPT_PRESETS = [{ label: '1M', value: 1_000_000 }, { label: '10M', value: 10_000_000 }, { label: '50M', value: 50_000_000 }, { label: '100M', value: 100_000_000 }]

const parseStopModeValue = (val: string): VanityStopMode =>
  val === 'duration' ? 'duration' : val === 'manual' ? 'manual' : 'matches'

export const VanitySafeguardsBar = ({
  stopMode, onChangeStopMode, targetMatches, onChangeTargetMatches, targetSeconds, onChangeTargetSeconds,
  maxRunMinutes, onChangeMaxRunMinutes, maxAttemptsCap, onChangeMaxAttemptsCap,
  meanSeconds, medianSeconds, confirmedOver24h, onChangeConfirmedOver24h,
  measuredSpeed, isBenchmarking, onRunBenchmark, isRunning, elapsedMs, attempts,
}: VanitySafeguardsBarProps): React.ReactElement => {
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false)
  const exceeds24h = meanSeconds > CONFIRM_EXPECTED_SECONDS
  const exceeds30d = meanSeconds > MAX_ALLOWED_EXPECTED_SECONDS

  const effectiveLimitSec = stopMode === 'duration'
    ? Math.min(targetSeconds, maxRunMinutes * 60)
    : maxRunMinutes * 60
  const remainingSec = Math.max(0, effectiveLimitSec - Math.floor(elapsedMs / 1000))
  const remainingAttempts = maxAttemptsCap > 0 ? Math.max(0, maxAttemptsCap - attempts) : 0

  const timeProgressRatio = effectiveLimitSec > 0 ? Math.max(0, Math.min(1, elapsedMs / (effectiveLimitSec * 1000))) : 0
  const attemptsProgressRatio = maxAttemptsCap > 0 ? Math.max(0, Math.min(1, attempts / maxAttemptsCap)) : 0

  const stopSummary = stopMode === 'matches'
    ? `After ${targetMatches} match${targetMatches === 1 ? '' : 'es'}`
    : stopMode === 'duration'
      ? `After ${targetSeconds}s`
      : 'Manual stop'

  return (
    <div className="space-y-2.5">
      {/* Benchmark & Mean / Median Readout + Advanced limits toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded border border-slate-800 bg-slate-950/60 text-xs font-mono">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-400">
            Measured Speed: <strong className="text-sky-300">{isBenchmarking ? 'Measuring (3s)…' : `${measuredSpeed.toLocaleString()} /s`}</strong>
          </span>
          <span className="text-slate-400">Mean ETA: <strong className="text-emerald-300">{formatDurationEta(meanSeconds)}</strong></span>
          <span className="text-slate-400">Median: <strong className="text-sky-300">{formatDurationEta(medianSeconds)}</strong></span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAdvancedOpen((prev) => !prev)}
            aria-expanded={advancedOpen}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-sans font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3 text-sky-400" />
            <span>Advanced limits</span>
            <span className="font-mono text-[10px] text-slate-400">({stopSummary} · {maxRunMinutes}m · {(maxAttemptsCap / 1_000_000).toFixed(0)}M)</span>
            {advancedOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          <button
            type="button" disabled={isRunning || isBenchmarking} onClick={onRunBenchmark}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-sky-300 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <Gauge className="w-3 h-3" /><span>{isBenchmarking ? 'Running 3s test…' : '3s Benchmark'}</span>
          </button>
        </div>
      </div>

      {/* Live running progress bar for Time and Attempts (CSS transform & opacity only) */}
      {isRunning && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded border border-slate-800 bg-slate-950/80 text-[11px] font-mono tabular-nums">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-slate-300">
              <span>Time Progress ({(elapsedMs / 1000).toFixed(1)}s / {effectiveLimitSec}s)</span>
              <span className="text-amber-300">Left: {formatDurationEta(remainingSec)}</span>
            </div>
            <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full w-full bg-amber-400 origin-left opacity-90 motion-safe:transition-transform motion-safe:duration-200 motion-reduce:transition-none"
                style={{ transform: `scaleX(${timeProgressRatio})` }}
              />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-slate-300">
              <span>Attempts Progress ({attempts.toLocaleString()} / {maxAttemptsCap.toLocaleString()})</span>
              <span className="text-sky-300">Left: {remainingAttempts.toLocaleString()}</span>
            </div>
            <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full w-full bg-sky-400 origin-left opacity-90 motion-safe:transition-transform motion-safe:duration-200 motion-reduce:transition-none"
                style={{ transform: `scaleX(${attemptsProgressRatio})` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Stop Mode, Target, Max Time & Max Attempts */}
      {advancedOpen && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-md border border-slate-800 bg-slate-950/70">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Stop Mode</label>
            <select
              disabled={isRunning || isBenchmarking} value={stopMode}
              onChange={(e) => onChangeStopMode(parseStopModeValue(e.target.value))}
              className="w-full h-10 sm:h-9 px-2.5 text-xs bg-slate-900 border border-slate-800 rounded-md text-slate-100"
            >
              <option value="matches">After N matches</option>
              <option value="duration">After T seconds</option>
              <option value="manual">Until I press Stop (or limit)</option>
            </select>
          </div>

          {stopMode === 'matches' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Target (1–50 matches)</label>
              <NumberStepperInput
                ariaLabel="Target matches" min={1} max={50} step={1} disabled={isRunning || isBenchmarking}
                value={targetMatches} onChange={onChangeTargetMatches} presets={MATCH_PRESETS}
              />
            </div>
          )}
          {stopMode === 'duration' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Target (1–600s)</label>
              <NumberStepperInput
                ariaLabel="Target seconds" min={1} max={600} step={10} disabled={isRunning || isBenchmarking}
                value={targetSeconds} onChange={onChangeTargetSeconds} presets={SEC_PRESETS}
              />
            </div>
          )}
          {stopMode === 'manual' && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Target</span>
              <div className="h-10 sm:h-9 flex items-center px-2.5 text-xs font-mono text-slate-400 bg-slate-900/60 border border-slate-800 rounded-md">
                Manual stop (capped by Max Time &amp; Attempts)
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-slate-300">Max Time (1–1440m)</label>
              <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                Left: {formatDurationEta(remainingSec)}
              </span>
            </div>
            <NumberStepperInput
              ariaLabel="Max run minutes" min={1} max={1440} step={5} disabled={isRunning || isBenchmarking}
              value={maxRunMinutes} onChange={onChangeMaxRunMinutes} presets={MIN_PRESETS}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-slate-300">Max Attempts</label>
              <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                Left: {remainingAttempts.toLocaleString()}
              </span>
            </div>
            <NumberStepperInput
              ariaLabel="Max attempts limit" min={10000} max={1_000_000_000} step={1_000_000} disabled={isRunning || isBenchmarking}
              value={maxAttemptsCap} onChange={onChangeMaxAttemptsCap} presets={ATTEMPT_PRESETS}
            />
          </div>
        </div>
      )}

      {/* Safeguard: >24h or >9 positions explicit confirmation checkbox */}
      {exceeds24h && (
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

      {/* Safeguard: >30d notice when unconfirmed */}
      {exceeds30d && !confirmedOver24h && (
        <div className="flex items-center gap-2.5 p-3 text-xs font-semibold text-rose-200 bg-rose-950/50 border border-rose-500/70 rounded-md">
          <Ban className="w-4 h-4 text-rose-400 shrink-0" />
          <span>Pattern exceeds 30 days (mean {formatDurationEta(meanSeconds)}). Confirm above or shorten pattern to start.</span>
        </div>
      )}
    </div>
  )
}

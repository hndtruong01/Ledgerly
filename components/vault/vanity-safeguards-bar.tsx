// components/vault/vanity-safeguards-bar.tsx — Sticky mobile run bar with one Start/Stop button, "Apply changes" when edited during a run, merged progress bars, and Limits popover
'use client'

import React, { useRef, useState } from 'react'
import { AlertTriangle, Ban, Play, RefreshCw, RotateCcw, SlidersHorizontal, Square } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import { useMobileLayer } from '@/hooks/use-mobile-layer'
import { CONFIRM_EXPECTED_SECONDS, formatDurationEta, MAX_ALLOWED_EXPECTED_SECONDS, type VanityStopMode } from '@/lib/vanity'

export interface VanitySafeguardsBarProps {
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
  isRunning: boolean
  startDisabled: boolean
  hasPendingChanges: boolean
  onStart: () => void
  onStop: () => void
  onApplyChanges: () => void
  onNewRun?: () => void
  autoSaveMatches: boolean
  onToggleAutoSave: (checked: boolean) => void
  probBarPct: number
  elapsedMs: number
  attempts: number
}

const MATCH_PRESETS = [{ label: '1', value: 1 }, { label: '5', value: 5 }, { label: '10', value: 10 }, { label: '25', value: 25 }]
const SEC_PRESETS = [{ label: '15s', value: 15 }, { label: '30s', value: 30 }, { label: '60s', value: 60 }, { label: '300s', value: 300 }]
const MIN_PRESETS = [{ label: '5m', value: 5 }, { label: '10m', value: 10 }, { label: '30m', value: 30 }, { label: '60m', value: 60 }]
const ATTEMPT_PRESETS = [{ label: '1M', value: 1_000_000 }, { label: '10M', value: 10_000_000 }, { label: '50M', value: 50_000_000 }, { label: '100M', value: 100_000_000 }]

const parseStopModeValue = (val: string): VanityStopMode =>
  val === 'duration' ? 'duration' : val === 'manual' ? 'manual' : 'matches'

export const VanitySafeguardsBar = ({
  stopMode, onChangeStopMode, targetMatches, onChangeTargetMatches, targetSeconds, onChangeTargetSeconds,
  maxRunMinutes, onChangeMaxRunMinutes, maxAttemptsCap, onChangeMaxAttemptsCap,
  meanSeconds, medianSeconds, confirmedOver24h, onChangeConfirmedOver24h,
  isRunning, startDisabled, hasPendingChanges, onStart, onStop, onApplyChanges, onNewRun,
  autoSaveMatches, onToggleAutoSave, probBarPct, elapsedMs, attempts,
}: VanitySafeguardsBarProps): React.ReactElement => {
  const [limitsOpen, setLimitsOpen] = useState<boolean>(false)
  const popRef = useRef<HTMLDivElement | null>(null)

  useMobileLayer({ open: limitsOpen, onClose: () => setLimitsOpen(false), layerRefs: [popRef] })

  const exceeds24h = meanSeconds > CONFIRM_EXPECTED_SECONDS, exceeds30d = meanSeconds > MAX_ALLOWED_EXPECTED_SECONDS
  const effectiveLimitSec = stopMode === 'duration' ? Math.min(targetSeconds, maxRunMinutes * 60) : maxRunMinutes * 60
  const remainingSec = Math.max(0, effectiveLimitSec - Math.floor(elapsedMs / 1000))
  const timeRatio = effectiveLimitSec > 0 ? Math.max(0, Math.min(1, elapsedMs / (effectiveLimitSec * 1000))) : 0
  const attemptsRatio = maxAttemptsCap > 0 ? Math.max(0, Math.min(1, attempts / maxAttemptsCap)) : 0
  const probRatio = Math.max(0, Math.min(1, probBarPct / 100))
  const stopSummary = stopMode === 'matches' ? `${targetMatches} hit${targetMatches === 1 ? '' : 's'}` : stopMode === 'duration' ? `${targetSeconds}s` : 'Manual'

  return (
    <div className="space-y-2.5">
      <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-950/80 space-y-1.5 text-[11px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
          <span>Progress · Odds <strong className="text-sky-300">{probBarPct.toFixed(1)}%</strong></span>
          <span>Time <strong className="text-amber-300">{(elapsedMs / 1000).toFixed(1)}s/{effectiveLimitSec}s</strong> (left {formatDurationEta(remainingSec)})</span>
          <span>Cap <strong className="text-violet-300">{attempts.toLocaleString()}/{(maxAttemptsCap / 1_000_000).toFixed(0)}M</strong></span>
        </div>
        <div className="grid grid-cols-3 gap-1.5 h-1.5">
          <div className="bg-slate-900 rounded-full overflow-hidden border border-slate-800" title="Cumulative probability progress"><div className="h-full w-full bg-sky-400 origin-left motion-safe:transition-transform motion-safe:duration-200" style={{ transform: `scaleX(${probRatio})` }} /></div>
          <div className="bg-slate-900 rounded-full overflow-hidden border border-slate-800" title="Time limit progress"><div className="h-full w-full bg-amber-400 origin-left motion-safe:transition-transform motion-safe:duration-200" style={{ transform: `scaleX(${timeRatio})` }} /></div>
          <div className="bg-slate-900 rounded-full overflow-hidden border border-slate-800" title="Max attempts cap progress"><div className="h-full w-full bg-violet-400 origin-left motion-safe:transition-transform motion-safe:duration-200" style={{ transform: `scaleX(${attemptsRatio})` }} /></div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          {isRunning ? (
            <button type="button" onClick={onStop} className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"><Square className="w-3.5 h-3.5 fill-current" /><span>Stop Search</span></button>
          ) : (
            <button type="button" disabled={startDisabled} onClick={onStart} className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-lg cursor-pointer"><Play className="w-3.5 h-3.5 fill-current" /><span>Start Search</span></button>
          )}
          {isRunning && hasPendingChanges && (
            <button type="button" disabled={startDisabled} onClick={onApplyChanges} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-lg cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /><span>Apply changes</span></button>
          )}
          {onNewRun && (
            <button type="button" onClick={onNewRun} title="Clear patterns, Address plan, counters, logs & on-screen results for a fresh run (keeps saved Vault wallets & presets)" className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-semibold text-amber-200 bg-amber-950/40 hover:bg-amber-900/50 border border-amber-500/50 rounded-lg cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /><span>New Run (Clear All)</span></button>
          )}
          <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg border border-emerald-700/50 bg-emerald-950/30 text-xs text-emerald-300 cursor-pointer select-none">
            <input type="checkbox" checked={autoSaveMatches} onChange={(e) => onToggleAutoSave(e.target.checked)} className="rounded border-slate-700 bg-slate-900 text-emerald-400 cursor-pointer" /><span>Auto-save matches</span>
          </label>
        </div>

        <div ref={popRef} className="relative max-w-full">
          <button type="button" onClick={() => setLimitsOpen((o) => !o)} aria-expanded={limitsOpen} className="inline-flex flex-wrap items-center gap-1.5 min-h-[44px] sm:min-h-0 max-w-full px-3 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 cursor-pointer">
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span>Limits</span><span className="font-mono text-[11px] text-slate-400 truncate">({stopSummary} · {maxRunMinutes}m · {(maxAttemptsCap / 1_000_000).toFixed(0)}M)</span>
          </button>
          {limitsOpen && (
            <div className="max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:max-h-[75vh] max-sm:overflow-y-auto sm:absolute sm:right-0 sm:bottom-full sm:mb-2 sm:w-80 max-w-[calc(100vw-1.5rem)] z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3.5 space-y-3 text-xs">
              <div className="font-semibold text-slate-100 border-b border-slate-800 pb-1.5">Search Stop Limits</div>
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-300">Stop Mode</label>
                <select value={stopMode} onChange={(e) => onChangeStopMode(parseStopModeValue(e.target.value))} className="w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
                  <option value="matches">After N matches</option><option value="duration">After T seconds</option><option value="manual">Manual stop (or cap)</option>
                </select>
              </div>
              {stopMode === 'matches' && <div className="space-y-1"><label className="block text-[11px] text-slate-300">Target Matches (1–50)</label><NumberStepperInput ariaLabel="Target matches" min={1} max={50} step={1} value={targetMatches} onChange={onChangeTargetMatches} presets={MATCH_PRESETS} compact /></div>}
              {stopMode === 'duration' && <div className="space-y-1"><label className="block text-[11px] text-slate-300">Target Seconds (1–600s)</label><NumberStepperInput ariaLabel="Target seconds" min={1} max={600} step={10} value={targetSeconds} onChange={onChangeTargetSeconds} presets={SEC_PRESETS} compact /></div>}
              <div className="space-y-1"><label className="block text-[11px] text-slate-300">Max Time (1–1440m)</label><NumberStepperInput ariaLabel="Max run minutes" min={1} max={1440} step={5} value={maxRunMinutes} onChange={onChangeMaxRunMinutes} presets={MIN_PRESETS} compact /></div>
              <div className="space-y-1"><label className="block text-[11px] text-slate-300">Max Attempts</label><NumberStepperInput ariaLabel="Max attempts limit" min={10000} max={1_000_000_000} step={1_000_000} value={maxAttemptsCap} onChange={onChangeMaxAttemptsCap} presets={ATTEMPT_PRESETS} compact /></div>
            </div>
          )}
        </div>
      </div>

      {exceeds24h && (
        <label className="flex items-center gap-2 p-2.5 text-xs text-amber-200 bg-amber-950/30 border border-amber-600/50 rounded-md cursor-pointer">
          <input type="checkbox" checked={confirmedOver24h} onChange={(e) => onChangeConfirmedOver24h(e.target.checked)} className="rounded border-amber-500 bg-slate-950 text-amber-400" />
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Expected time ({formatDurationEta(meanSeconds)} mean, {formatDurationEta(medianSeconds)} med) exceeds 24h. Confirm to start.</span>
        </label>
      )}
      {exceeds30d && !confirmedOver24h && (
        <div className="flex items-center gap-2 p-2.5 text-xs font-semibold text-rose-200 bg-rose-950/50 border border-rose-500/70 rounded-md">
          <Ban className="w-4 h-4 text-rose-400 shrink-0" /><span>Pattern exceeds 30 days ({formatDurationEta(meanSeconds)}). Confirm above or shorten pattern.</span>
        </div>
      )}
    </div>
  )
}

// components/vault/partial-key-recovery-progress.tsx — Progress bar with Pause, Resume, Cancel & Start/Saved-offset controls
'use client'

import React from 'react'
import { Pause, Play, RotateCcw, Search, Square } from 'lucide-react'
import { computeBigIntPercent, formatRecoveryDuration } from '@/lib/partial-key-recovery'

export type RecoveryRunStatus = 'idle' | 'running' | 'paused' | 'stopped' | 'finished'

export interface PartialKeyRecoveryProgressProps {
  status: RecoveryRunStatus
  startDisabled: boolean
  hasMatchingSavedOffset: boolean
  savedTestedCount: number
  testedCount: number
  totalCombinations: bigint
  evaluatedOffsetCount: bigint
  ratePerSec: number
  elapsedMs: number
  etaSeconds: number
  onStart: () => void
  onResumeSaved: () => void
  onPause: () => void
  onResume: () => void
  onCancel: () => void
  onClearSaved: () => void
}

export const PartialKeyRecoveryProgress = ({
  status,
  startDisabled,
  hasMatchingSavedOffset,
  savedTestedCount,
  testedCount,
  totalCombinations,
  evaluatedOffsetCount,
  ratePerSec,
  elapsedMs,
  etaSeconds,
  onStart,
  onResumeSaved,
  onPause,
  onResume,
  onCancel,
  onClearSaved,
}: PartialKeyRecoveryProgressProps): React.ReactElement => {
  const isActive = status === 'running' || status === 'paused'
  const percent = computeBigIntPercent(evaluatedOffsetCount, totalCombinations)

  return (
    <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/60 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!isActive ? (
          <>
            <button
              type="button"
              disabled={startDisabled}
              onClick={onStart}
              className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              <span>Start Recovery</span>
            </button>
            {hasMatchingSavedOffset && (
              <>
                <button
                  type="button"
                  disabled={startDisabled}
                  onClick={onResumeSaved}
                  className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-200 bg-emerald-950/50 border border-emerald-500/50 hover:bg-emerald-900/50 disabled:opacity-40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 text-emerald-400" />
                  <span>Resume Saved ({savedTestedCount.toLocaleString()} done)</span>
                </button>
                <button
                  type="button"
                  onClick={onClearSaved}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs text-slate-300 bg-slate-950 border border-slate-800 hover:border-slate-600 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Offset</span>
                </button>
              </>
            )}
          </>
        ) : (
          <>
            {status === 'running' ? (
              <button
                type="button"
                onClick={onPause}
                className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-amber-200 bg-amber-950/40 border border-amber-500/60 hover:bg-amber-900/40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Pause className="w-4 h-4 text-amber-400" />
                <span>Pause</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onResume}
                className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-200 bg-emerald-950/40 border border-emerald-500/60 hover:bg-emerald-900/40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 text-emerald-400" />
                <span>Resume</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Cancel</span>
            </button>
          </>
        )}
      </div>

      {(isActive || testedCount > 0) && (
        <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-300">
            <span>
              {status === 'paused' ? 'Paused · ' : status === 'stopped' ? 'Stopped · ' : status === 'finished' ? 'Finished · ' : 'Running · '}
              {testedCount.toLocaleString()} tested ({percent.toFixed(1)}%)
            </span>
            <span className="text-slate-400">
              {ratePerSec.toLocaleString()} keys/s · {(elapsedMs / 1000).toFixed(1)}s · ETA {formatRecoveryDuration(etaSeconds)}
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                status === 'paused' ? 'bg-amber-400' : status === 'finished' ? 'bg-emerald-400' : 'bg-sky-400'
              }`}
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

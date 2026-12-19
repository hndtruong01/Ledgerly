// components/vault/partial-key-recovery-activity-log.tsx — 4Hz Live Worker Activity Log for 5. Key Recovery matching Vanity Search console
'use client'

import React, { useCallback, useState } from 'react'
import { Activity, ArrowDownRight, Pause, Play, Sparkles, Trash2 } from 'lucide-react'
import { PartialKeyRecoveryWorkerCard } from '@/components/vault/partial-key-recovery-worker-card'
import { computeBigIntPercent, formatRecoveryDuration, type RecoveryMatchSaveState, type RecoveryWorkerLogSnapshot } from '@/lib/partial-key-recovery'

export interface PartialKeyRecoveryActivityLogProps {
  readonly snapshot: RecoveryWorkerLogSnapshot
  readonly onTogglePauseLog: () => void
  readonly onClearLog: () => void
  readonly onJumpToMatches?: () => void
}

const formatElapsedLabel = (elapsedMs: number): string => {
  const sec = Math.max(0, elapsedMs) / 1000
  if (sec >= 60) {
    const mins = Math.floor(sec / 60)
    const rem = (sec % 60).toFixed(0).padStart(2, '0')
    return `${mins}m ${rem}s`
  }
  return `${sec.toFixed(1)}s`
}

const SAVE_STATE_LABEL: Record<RecoveryMatchSaveState, string> = {
  saved: 'Saved',
  saving: 'Saving',
  'not-saved': 'Not saved',
  'not-synced': 'Not synced',
}

export const PartialKeyRecoveryActivityLog = ({
  snapshot,
  onTogglePauseLog,
  onClearLog,
  onJumpToMatches,
}: PartialKeyRecoveryActivityLogProps): React.ReactElement => {
  const [expandedWorkerId, setExpandedWorkerId] = useState<number | null>(null)

  const handleToggleWorker = useCallback((workerId: number): void => {
    setExpandedWorkerId((prev) => (prev === workerId ? null : workerId))
  }, [])

  const canClear = snapshot.recentMatches.length > 0 || snapshot.workers.some((w) => w.events.length > 0)
  const spacePct = computeBigIntPercent(BigInt(snapshot.totalTested), snapshot.totalCombinations)

  return (
    <section className="p-3.5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-3 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex items-center gap-2 min-w-0">
          <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <h3 className="font-semibold text-slate-100 truncate">Live Worker Activity Log</h3>
          <span className="font-mono tabular-nums text-[11px] text-slate-400">
            Elapsed {formatElapsedLabel(snapshot.elapsedMs)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onTogglePauseLog}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap shrink-0"
          >
            {snapshot.isPaused ? <Play className="w-3 h-3 text-emerald-400" /> : <Pause className="w-3 h-3 text-amber-400" />}
            <span>{snapshot.isPaused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            disabled={!canClear}
            onClick={onClearLog}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-[11px] font-medium text-slate-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs font-mono tabular-nums">
        <div className="p-2 rounded bg-slate-950/80 border border-slate-800/80 min-w-0">
          <div className="text-[10px] font-sans text-slate-400">
            {snapshot.engineMode === 'kangaroo' ? 'Kangaroo Herds' : snapshot.engineMode === 'bsgs' ? 'BSGS Phase' : 'Active Cores'}
          </div>
          <div className="text-sm font-semibold text-violet-300 truncate">
            {snapshot.engineMode === 'bsgs'
              ? (snapshot.bsgsPhase === 'giant' ? 'Giant Steps' : 'Baby Table')
              : `${snapshot.activeWorkers} / ${snapshot.workerCount} ${snapshot.engineMode === 'kangaroo' ? 'Tame+Wild' : snapshot.runStatus}`}
          </div>
        </div>
        <div className="p-2 rounded bg-slate-950/80 border border-slate-800/80 min-w-0">
          <div className="text-[10px] font-sans text-slate-400">
            {snapshot.engineMode === 'kangaroo' ? 'Jumps / s' : snapshot.engineMode === 'bsgs' ? 'Ops / s' : 'Keys / s'}
          </div>
          <div className="text-sm font-semibold text-sky-300 truncate">
            {snapshot.keysPerSec > 0 ? snapshot.keysPerSec.toLocaleString() : '—'}
          </div>
        </div>
        <div className="p-2 rounded bg-slate-950/80 border border-slate-800/80 min-w-0">
          <div className="text-[10px] font-sans text-slate-400">
            {snapshot.engineMode === 'kangaroo' ? 'Total Jumps' : snapshot.engineMode === 'bsgs' ? 'Steps (Max)' : 'Total Tested'}
          </div>
          <div className="text-sm font-semibold text-slate-100 truncate">
            {snapshot.engineMode === 'bsgs'
              ? `${(snapshot.bsgsPhase === 'giant' ? snapshot.bsgsGiantDone ?? 0 : snapshot.bsgsBabyBuilt ?? 0).toLocaleString()} / ${(snapshot.bsgsPhase === 'giant' ? snapshot.bsgsMaxGiant ?? 0 : snapshot.bsgsBabyTotal ?? 0).toLocaleString()}`
              : (
                <>
                  {snapshot.totalTested.toLocaleString()}{' '}
                  {snapshot.engineMode === 'kangaroo' && snapshot.kangarooExpectedSteps > 0
                    ? `(~${Math.min(100, Math.round((snapshot.totalTested / snapshot.kangarooExpectedSteps) * 100))}%)`
                    : `(${spacePct.toFixed(1)}%)`}
                </>
              )}
          </div>
        </div>
        <div className="p-2 rounded bg-slate-950/80 border border-slate-800/80 min-w-0">
          <div className="text-[10px] font-sans text-slate-400">
            {snapshot.engineMode === 'kangaroo' ? 'DP Points · ETA' : snapshot.engineMode === 'bsgs' ? 'Table RAM · ETA' : 'Matches · ETA'}
          </div>
          <div className="text-sm font-semibold text-emerald-300 truncate">
            {snapshot.engineMode === 'kangaroo'
              ? `${snapshot.kangarooDpCount} DPs`
              : snapshot.engineMode === 'bsgs'
                ? `${((snapshot.bsgsEstMemoryKb ?? 0) / 1024).toFixed(2)} MB`
                : snapshot.matchCount} · {formatRecoveryDuration(snapshot.etaSeconds)}
          </div>
        </div>
      </div>

      {snapshot.recentMatches.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-mono">
          <span className="inline-flex items-center gap-1 text-emerald-300 font-sans font-medium shrink-0">
            <Sparkles className="w-3 h-3" />
            <span>Last {snapshot.recentMatches.length} matches:</span>
          </span>
          {snapshot.recentMatches.map((m) => (
            <a
              key={m.id}
              href="#pkr-matches-section"
              onClick={(e) => {
                if (onJumpToMatches) {
                  e.preventDefault()
                  onJumpToMatches()
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/60 max-w-full truncate"
              title={`Jump to Matches (${m.address})`}
            >
              <span className="truncate">{m.address.slice(0, 10)}…{m.address.slice(-4)}</span>
              <span className="text-slate-300 shrink-0">S#{m.shardIndex + 1} · {SAVE_STATE_LABEL[m.saveState]}</span>
              <ArrowDownRight className="w-3 h-3 shrink-0" />
            </a>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {snapshot.workers.map((worker) => (
          <PartialKeyRecoveryWorkerCard
            key={worker.workerId}
            worker={worker}
            isExpanded={expandedWorkerId === worker.workerId}
            onToggleExpand={handleToggleWorker}
          />
        ))}
      </div>
    </section>
  )
}

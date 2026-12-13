// components/vault/vanity-activity-log.tsx — Per-worker card Live Activity Log with 4 stat tiles, Pause/Clear controls, and last-5 matches strip
'use client'

import React, { useCallback, useState } from 'react'
import { Activity, ArrowDownRight, Pause, Play, Sparkles, Trash2 } from 'lucide-react'
import { VanityWorkerCard } from '@/components/vault/vanity-worker-card'
import type { VanityWorkerLogSnapshot } from '@/lib/vanity-worker-log'

export interface VanityActivityLogProps {
  snapshot: VanityWorkerLogSnapshot
  onTogglePauseLog: () => void
  onClearLog: () => void
  onJumpToResults?: () => void
  onCardRender?: (workerId: number) => void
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

export const VanityActivityLog = ({
  snapshot,
  onTogglePauseLog,
  onClearLog,
  onJumpToResults,
  onCardRender,
}: VanityActivityLogProps): React.ReactElement => {
  const [expandedWorkerId, setExpandedWorkerId] = useState<number | null>(null)

  const handleToggleWorker = useCallback((workerId: number): void => {
    setExpandedWorkerId((prev) => (prev === workerId ? null : workerId))
  }, [])

  const best = snapshot.bestMatch
  const canClear = snapshot.nearMissCount > 0 || snapshot.recentMatches.length > 0 || snapshot.workers.some((w) => w.events.length > 0)

  return (
    <section className="p-3.5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-3 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex items-center gap-2 min-w-0">
          <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <h3 className="font-semibold text-slate-100 truncate">Live Worker Activity Log</h3>
          <span className="font-mono tabular-nums text-[11px] text-slate-400">Elapsed {formatElapsedLabel(snapshot.elapsedMs)}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onTogglePauseLog}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"
          >
            {snapshot.isPaused ? <Play className="w-3 h-3 text-emerald-400" /> : <Pause className="w-3 h-3 text-amber-400" />}
            <span>{snapshot.isPaused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            disabled={!canClear}
            onClick={onClearLog}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-[11px] font-medium text-slate-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs font-mono tabular-nums">
        <div className="p-2 rounded bg-slate-950/80 border border-slate-800/80 min-w-0">
          <div className="text-[10px] font-sans uppercase tracking-wide text-slate-400">Seeds / s</div>
          <div className="text-sm font-semibold text-violet-300 truncate">
            {snapshot.generationMode === 'seed-12' && snapshot.seedsPerSec > 0 ? snapshot.seedsPerSec.toLocaleString() : '—'}
          </div>
        </div>
        <div className="p-2 rounded bg-slate-950/80 border border-slate-800/80 min-w-0">
          <div className="text-[10px] font-sans uppercase tracking-wide text-slate-400">Addr / s</div>
          <div className="text-sm font-semibold text-sky-300 truncate">
            {snapshot.attemptsPerSec > 0 ? snapshot.attemptsPerSec.toLocaleString() : '—'}
          </div>
        </div>
        <div className="p-2 rounded bg-slate-950/80 border border-slate-800/80 min-w-0" title={best?.address ?? 'No match samples yet'}>
          <div className="text-[10px] font-sans uppercase tracking-wide text-slate-400">Best Match</div>
          <div className="text-sm font-semibold text-emerald-300 truncate">
            {best && best.matchedLen > 0 ? `${best.matchedLen}/${best.targetLen} (${best.qualityPct}%)` : '0 chars'}
          </div>
        </div>
        <div className="p-2 rounded bg-slate-950/80 border border-slate-800/80 min-w-0">
          <div className="text-[10px] font-sans uppercase tracking-wide text-slate-400">Near-Misses</div>
          <div className="text-sm font-semibold text-amber-300 truncate">{snapshot.nearMissCount.toLocaleString()}</div>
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
              href="#vanity-results-section"
              onClick={(e) => {
                if (onJumpToResults) {
                  e.preventDefault()
                  onJumpToResults()
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/60 max-w-full truncate"
              title={`Jump to Results (${m.address})`}
            >
              <span className="truncate">{m.address.slice(0, 10)}…{m.address.slice(-4)}</span>
              <span className="text-emerald-400 shrink-0">[{m.matchedLabel ?? m.matchedPattern}]</span>
              <ArrowDownRight className="w-3 h-3 shrink-0" />
            </a>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {snapshot.workers.map((worker) => (
          <VanityWorkerCard
            key={worker.workerId}
            worker={worker}
            isExpanded={expandedWorkerId === worker.workerId}
            onToggleExpand={handleToggleWorker}
            onRender={onCardRender}
          />
        ))}
      </div>
    </section>
  )
}

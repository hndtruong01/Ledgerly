// components/vault/partial-key-recovery-worker-card.tsx — Memoized per-shard worker card with speed, shard progress, safe public address sample, and 20-event drawer
'use client'

import React from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { RecoveryShardCardSnapshot, RecoveryWorkerCardStatus } from '@/lib/partial-key-recovery'

export interface PartialKeyRecoveryWorkerCardProps {
  readonly worker: RecoveryShardCardSnapshot
  readonly isExpanded: boolean
  readonly onToggleExpand: (workerId: number) => void
}

const DOT_CLASS_BY_STATUS: Record<RecoveryWorkerCardStatus, string> = {
  idle: 'bg-slate-600',
  warming: 'bg-amber-400 motion-safe:animate-pulse',
  running: 'bg-emerald-400',
  paused: 'bg-sky-400',
  stopped: 'bg-slate-500',
  finished: 'bg-emerald-300',
}

const arePropsEqual = (prev: PartialKeyRecoveryWorkerCardProps, next: PartialKeyRecoveryWorkerCardProps): boolean => {
  if (prev.isExpanded !== next.isExpanded || prev.onToggleExpand !== next.onToggleExpand) return false
  const a = prev.worker
  const b = next.worker
  if (a === b) return true
  if (
    a.workerId !== b.workerId ||
    a.state !== b.state ||
    a.speed !== b.speed ||
    a.tries !== b.tries ||
    a.progressPct !== b.progressPct ||
    a.currentOffset !== b.currentOffset
  ) {
    return false
  }
  if ((a.lastEvent?.id ?? null) !== (b.lastEvent?.id ?? null)) return false
  if (next.isExpanded && (a.events.length !== b.events.length || a.events[0]?.id !== b.events[0]?.id)) return false
  return true
}

const PartialKeyRecoveryWorkerCardInner = ({
  worker,
  isExpanded,
  onToggleExpand,
}: PartialKeyRecoveryWorkerCardProps): React.ReactElement => {
  const last = worker.lastEvent
  const speedText = worker.speed > 0 ? `${worker.speed.toLocaleString()}/s` : worker.state

  return (
    <div
      className={`min-w-0 overflow-hidden rounded-md border bg-slate-950/90 ${
        isExpanded ? 'col-span-2 md:col-span-4 border-sky-500/50' : 'border-slate-800 hover:border-slate-700'
      }`}
    >
      <button
        type="button"
        onClick={() => onToggleExpand(worker.workerId)}
        aria-expanded={isExpanded}
        className="w-full min-w-0 p-2.5 text-left space-y-1.5 cursor-pointer block overflow-hidden"
      >
        <div className="flex items-center justify-between gap-1.5 min-w-0 text-[11px] font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-100 shrink-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${DOT_CLASS_BY_STATUS[worker.state]}`} />
            <span>{worker.label}</span>
            <span className="text-slate-500 font-normal">· {worker.shardLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-sky-300 truncate">
            <span>{speedText}</span>
            {isExpanded ? <ChevronUp className="w-3 h-3 text-slate-400 shrink-0" /> : <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-slate-400">
          <span className="truncate">{worker.tries.toLocaleString()} tries</span>
          <span className="shrink-0 text-slate-300">{worker.progressPct.toFixed(1)}%</span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full motion-safe:transition-[width] motion-safe:duration-150 motion-reduce:transition-none ${
              worker.state === 'finished' ? 'bg-emerald-400' : worker.state === 'paused' ? 'bg-amber-400' : 'bg-sky-400'
            }`}
            style={{ width: `${Math.max(0, Math.min(100, worker.progressPct))}%` }}
          />
        </div>

        <div
          className="min-w-0 truncate whitespace-nowrap text-[10px] font-mono text-slate-300"
          title={last ? `${last.address} · #${last.offset}` : 'Waiting for public address sample'}
        >
          {last ? (
            <>
              <span className="text-slate-200">{last.address.slice(0, 12)}…{last.address.slice(-4)}</span>
              <span className="text-slate-500"> · </span>
              <span className="text-sky-300">#{last.offset}</span>
            </>
          ) : (
            <span className="text-slate-500">Waiting for public sample…</span>
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="border-t border-slate-800/80 bg-slate-950 px-2.5 py-2 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400 pb-1">
            <span>Last {worker.events.length} / 20 samples ({worker.label} · {worker.rangeLabel})</span>
            <span>Public Address · Offset · Time</span>
          </div>
          {worker.events.length === 0 ? (
            <p className="text-[11px] font-mono text-slate-500 py-2 text-center">No public samples recorded yet for {worker.label}.</p>
          ) : (
            <div className="max-h-52 overflow-y-auto overflow-x-hidden divide-y divide-slate-900 font-mono text-[11px]">
              {worker.events.map((ev) => (
                <div key={ev.id} className="py-1 flex items-center justify-between gap-2 min-w-0 tabular-nums">
                  <span className="truncate min-w-0 text-slate-200" title={ev.address}>{ev.address}</span>
                  <div className="flex items-center gap-2 shrink-0 text-[10px]">
                    <span className="text-sky-300">#{ev.offset}</span>
                    <span className="text-slate-500">{ev.timeText}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export const PartialKeyRecoveryWorkerCard = React.memo(PartialKeyRecoveryWorkerCardInner, arePropsEqual)
PartialKeyRecoveryWorkerCard.displayName = 'PartialKeyRecoveryWorkerCard'

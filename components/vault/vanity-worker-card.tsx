// components/vault/vanity-worker-card.tsx — Memoized per-worker card showing state dot, speed, tries, quality bar, truncated last event, and inline 20-event drawer
'use client'

import React from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { VanityWorkerState, WorkerCardSnapshot } from '@/lib/vanity-worker-log'

export interface VanityWorkerCardProps {
  worker: WorkerCardSnapshot
  isExpanded: boolean
  onToggleExpand: (workerId: number) => void
  onRender?: (workerId: number) => void
}

const DOT_CLASS_BY_STATE: Record<VanityWorkerState, string> = {
  idle: 'bg-slate-600',
  warming: 'bg-amber-400 motion-safe:animate-pulse',
  running: 'bg-emerald-400',
  paused: 'bg-sky-400',
  stopped: 'bg-slate-500',
}

const QUALITY_BAR_CLASS = (pct: number): string => {
  if (pct >= 80) return 'bg-emerald-400'
  if (pct >= 50) return 'bg-sky-400'
  if (pct > 0) return 'bg-amber-400'
  return 'bg-slate-700'
}

const areWorkerCardPropsEqual = (prev: VanityWorkerCardProps, next: VanityWorkerCardProps): boolean => {
  if (prev.isExpanded !== next.isExpanded || prev.onToggleExpand !== next.onToggleExpand || prev.onRender !== next.onRender) return false
  const a = prev.worker
  const b = next.worker
  if (a === b) return true
  if (
    a.workerId !== b.workerId ||
    a.state !== b.state ||
    a.speed !== b.speed ||
    a.tries !== b.tries ||
    a.bestQualityPct !== b.bestQualityPct ||
    a.bestMatchedLen !== b.bestMatchedLen
  ) {
    return false
  }
  if ((a.lastEvent?.id ?? null) !== (b.lastEvent?.id ?? null)) return false
  if (next.isExpanded && (a.events.length !== b.events.length || a.events[0]?.id !== b.events[0]?.id)) return false
  return true
}

const VanityWorkerCardInner = ({ worker, isExpanded, onToggleExpand, onRender }: VanityWorkerCardProps): React.ReactElement => {
  onRender?.(worker.workerId)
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
            <span className={`w-2 h-2 rounded-full shrink-0 ${DOT_CLASS_BY_STATE[worker.state]}`} />
            <span>{worker.label}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-sky-300 truncate">
            <span>{speedText}</span>
            {isExpanded ? <ChevronUp className="w-3 h-3 text-slate-400 shrink-0" /> : <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-slate-400">
          <span className="truncate">{worker.tries.toLocaleString()} tries</span>
          <span className="shrink-0 text-slate-300">{worker.bestQualityPct}% best</span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full motion-safe:transition-[width] motion-safe:duration-150 motion-reduce:transition-none ${QUALITY_BAR_CLASS(worker.bestQualityPct)}`}
            style={{ width: `${Math.max(0, Math.min(100, worker.bestQualityPct))}%` }}
          />
        </div>

        <div className="min-w-0 truncate whitespace-nowrap text-[10px] font-mono text-slate-300" title={last ? `${last.address} · ${last.patternLabel} (${last.matchedLen}/${last.targetLen})` : 'Waiting for sample'}>
          {last ? (
            <>
              <span className="text-slate-200">{last.address.slice(0, 12)}…{last.address.slice(-4)}</span>
              <span className="text-slate-500"> · </span>
              <span className="text-emerald-300">{last.matchedLen}/{last.targetLen}</span>
              <span className="text-slate-400"> [{last.patternLabel}]</span>
            </>
          ) : (
            <span className="text-slate-500">Waiting for sample…</span>
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="border-t border-slate-800/80 bg-slate-950 px-2.5 py-2 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pb-1">
            <span>Last {worker.events.length} / 20 events ({worker.label})</span>
            <span>Attempts · Quality · Time</span>
          </div>
          {worker.events.length === 0 ? (
            <p className="text-[11px] font-mono text-slate-500 py-2 text-center">No events recorded yet for {worker.label}.</p>
          ) : (
            <div className="max-h-52 overflow-y-auto overflow-x-hidden divide-y divide-slate-900 font-mono text-[11px]">
              {worker.events.map((ev) => (
                <div key={ev.id} className="py-1 flex items-center justify-between gap-2 min-w-0 tabular-nums">
                  <span className="truncate min-w-0 text-slate-200" title={ev.address}>{ev.address}</span>
                  <div className="flex items-center gap-2 shrink-0 text-[10px]">
                    <span className="px-1 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-300">{ev.matchedLen}/{ev.targetLen} ({ev.qualityPct}%)</span>
                    <span className="text-sky-300 max-w-20 truncate">{ev.patternLabel}</span>
                    <span className="text-slate-400">#{ev.attempts.toLocaleString()}</span>
                    <span className="text-slate-500 hidden sm:inline">{ev.timeText}</span>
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

export const VanityWorkerCard = React.memo(VanityWorkerCardInner, areWorkerCardPropsEqual)
VanityWorkerCard.displayName = 'VanityWorkerCard'

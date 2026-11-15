// components/vault/bulk-save-progress-bar.tsx — Single-elevation progress bar with adaptive chunk count and Pause/Resume/Cancel controls
'use client'

import React from 'react'
import { AlertTriangle, CheckCircle2, Loader2, Pause, Play, X } from 'lucide-react'
import { BULK_CHUNK_SIZE, type BulkSaveProgress } from '@/lib/bulk-sync-client'

interface BulkSaveProgressBarProps {
  progress: BulkSaveProgress | null
  label?: string
  chunkSize?: number
  queuedCount?: number
  isPaused?: boolean
  isCancelled?: boolean
  onPause?: () => void
  onResume?: () => void
  onCancel?: () => void
}

export function BulkSaveProgressBar({
  progress,
  label = 'Chunked Bulk Sync (200/req)',
  chunkSize = BULK_CHUNK_SIZE,
  queuedCount,
  isPaused = false,
  isCancelled = false,
  onPause,
  onResume,
  onCancel,
}: BulkSaveProgressBarProps): React.ReactElement | null {
  if (!progress || progress.total === 0) return null

  const effectiveChunk = Math.max(1, progress.chunkSize ?? chunkSize)
  const pct = Math.min(100, Math.round((progress.processed / progress.total) * 100))
  const pausedNow = isPaused || Boolean(progress.paused)
  const cancelledNow = isCancelled || Boolean(progress.cancelled)
  const isDone = progress.processed >= progress.total || cancelledNow
  const totalChunks = Math.max(1, Math.ceil(progress.total / effectiveChunk))
  const chunkIndex = Math.min(totalChunks, Math.max(1, Math.ceil(progress.processed / effectiveChunk)))
  const effectiveQueued = queuedCount ?? progress.queued ?? 0

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs text-slate-300 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium text-slate-200">
          {!isDone && !pausedNow ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          ) : pausedNow && !cancelledNow ? (
            <Pause className="w-3.5 h-3.5 text-amber-400" />
          ) : progress.failed > 0 || cancelledNow ? (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          )}
          <span>{label}</span>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            (chunk {chunkIndex}/{totalChunks} · {effectiveChunk}/req)
          </span>
          {pausedNow && !cancelledNow && <span className="text-[11px] font-mono text-amber-300">· Paused</span>}
          {cancelledNow && <span className="text-[11px] font-mono text-amber-300">· Cancelled</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
          {effectiveQueued > 0 && <span className="text-sky-300">queued:{effectiveQueued}</span>}
          <span className="text-slate-300">
            {progress.processed}/{progress.total} ({pct}%)
          </span>
          <span className="text-emerald-400">ok:{progress.succeeded}</span>
          {progress.failed > 0 && <span className="text-amber-400">err:{progress.failed}</span>}

          {!isDone && (onPause || onResume || onCancel) && (
            <span className="inline-flex items-center gap-1 ml-1">
              {pausedNow ? (
                onResume && (
                  <button
                    type="button"
                    onClick={onResume}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-600/60 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70 font-sans font-medium cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>Resume</span>
                  </button>
                )
              ) : (
                onPause && (
                  <button
                    type="button"
                    onClick={onPause}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-600/60 bg-amber-950/50 text-amber-200 hover:bg-amber-900/60 font-sans font-medium cursor-pointer"
                  >
                    <Pause className="w-3 h-3" />
                    <span>Pause</span>
                  </button>
                )
              )}
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-600/60 bg-rose-950/50 text-rose-200 hover:bg-rose-900/60 font-sans font-medium cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>Cancel</span>
                </button>
              )}
            </span>
          )}
        </div>
      </div>

      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-200 ${
            cancelledNow || pausedNow || (isDone && progress.failed > 0)
              ? 'bg-amber-500'
              : isDone
                ? 'bg-emerald-500'
                : 'bg-sky-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

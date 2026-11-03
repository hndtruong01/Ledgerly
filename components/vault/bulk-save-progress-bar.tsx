// components/vault/bulk-save-progress-bar.tsx — Single progress indicator for chunked bulk saves (200/req or 500/req)
'use client'

import React from 'react'
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import { BULK_CHUNK_SIZE, type BulkSaveProgress } from '@/lib/bulk-sync-client'

interface BulkSaveProgressBarProps {
  progress: BulkSaveProgress | null
  label?: string
  chunkSize?: number
}

export function BulkSaveProgressBar({
  progress,
  label = 'Chunked Bulk Sync (200/req)',
  chunkSize = BULK_CHUNK_SIZE,
}: BulkSaveProgressBarProps): React.ReactElement | null {
  if (!progress || progress.total === 0) return null

  const effectiveChunk = Math.max(1, chunkSize)
  const pct = Math.min(100, Math.round((progress.processed / progress.total) * 100))
  const isDone = progress.processed >= progress.total
  const totalChunks = Math.max(1, Math.ceil(progress.total / effectiveChunk))
  const chunkIndex = Math.min(totalChunks, Math.max(1, Math.ceil(progress.processed / effectiveChunk)))

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs text-slate-300 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium text-slate-200">
          {!isDone ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          ) : progress.failed > 0 ? (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          )}
          <span>{label}</span>
          <span className="text-[11px] font-mono text-slate-400">
            (chunk {chunkIndex}/{totalChunks})
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
          <span className="text-slate-300">
            {progress.processed}/{progress.total} ({pct}%)
          </span>
          <span className="text-emerald-400">ok:{progress.succeeded}</span>
          {progress.failed > 0 && (
            <span className="text-amber-400">err:{progress.failed}</span>
          )}
        </div>
      </div>
      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-200 ${
            isDone
              ? progress.failed > 0
                ? 'bg-amber-500'
                : 'bg-emerald-500'
              : 'bg-sky-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

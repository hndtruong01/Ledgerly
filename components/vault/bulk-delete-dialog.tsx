// components/vault/bulk-delete-dialog.tsx — Confirmation modal with 500-chunk progress bar, Resume Delete button, and 10-second Undo toast
'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Play, RotateCcw, Trash2, X } from 'lucide-react'
import { useDesktopOnlyAutoFocus } from '@/hooks/use-mobile-layer'
import type { BulkDeleteProgress } from '@/lib/bulk-delete-client'

export interface BulkDeleteDialogProps {
  open: boolean
  totalCount: number
  seedCount: number
  keyCount: number
  fundedCount: number
  progress?: BulkDeleteProgress | null
  isDeleting?: boolean
  onCancel: () => void
  onConfirm: () => void
  onResume?: () => void
}

export const BulkDeleteDialog = ({
  open,
  totalCount,
  seedCount,
  keyCount,
  fundedCount,
  progress = null,
  isDeleting = false,
  onCancel,
  onConfirm,
  onResume,
}: BulkDeleteDialogProps): React.ReactElement | null => {
  const [confirmText, setConfirmText] = useState<string>('')
  const confirmInputRef = useDesktopOnlyAutoFocus<HTMLInputElement>(open)

  useEffect(() => {
    if (open) setConfirmText('')
  }, [open])

  if (!open || (totalCount === 0 && !progress)) return null

  const secretCount = seedCount + keyCount
  const requiresTypingDelete = totalCount > 20 || secretCount > 0 || fundedCount > 0
  const canConfirm = !requiresTypingDelete || confirmText.trim().toUpperCase() === 'DELETE'
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.deleted / progress.total) * 100)) : 0
  const canResume = Boolean(progress?.failed && progress.remainingRowKeys.length > 0 && onResume && !isDeleting)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-delete-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-rose-500/40 bg-slate-950 p-4 sm:p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-md bg-rose-950/60 border border-rose-500/40 text-rose-400 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="bulk-delete-dialog-title" className="text-sm font-semibold text-slate-100">
                Delete {totalCount.toLocaleString()} Selected Wallet{totalCount === 1 ? '' : 's'}?
              </h3>
              <p className="text-xs text-slate-400">
                Sequential 500-record chunks committed locally and to MongoDB
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            aria-label="Close delete confirmation"
            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 disabled:opacity-40 rounded cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3 space-y-2 text-xs font-mono tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Selected wallets / addresses:</span>
            <strong className="text-slate-100">{totalCount.toLocaleString()}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Hold a seed or private key:</span>
            <strong className={secretCount > 0 ? 'text-amber-300' : 'text-slate-300'}>
              {secretCount.toLocaleString()} ({seedCount} Seed, {keyCount} Key)
            </strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Funded (positive balance):</span>
            <strong className={fundedCount > 0 ? 'text-emerald-300' : 'text-slate-300'}>
              {fundedCount.toLocaleString()}
            </strong>
          </div>
        </div>

        {progress && (
          <div className="rounded-md border border-slate-800 bg-slate-900/90 p-3 space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between">
              <span className="text-slate-200 font-semibold">
                Deleted {progress.deleted.toLocaleString()} / {progress.total.toLocaleString()}
              </span>
              <span className="text-slate-400">
                Chunk {progress.chunkIndex}/{progress.totalChunks} ({pct}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${progress.failed ? 'bg-amber-400' : 'bg-rose-500'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            {progress.failed && (
              <p className="text-[11px] text-amber-300 font-sans">
                {progress.error ?? 'Deletion paused on chunk error.'} Already-deleted chunks are committed. Click Resume delete to continue remaining {progress.remainingRowKeys.length.toLocaleString()} record(s).
              </p>
            )}
          </div>
        )}

        {requiresTypingDelete && !progress && (
          <div className="space-y-1.5">
            <label htmlFor="bulk-delete-confirm-input" className="block text-xs text-rose-300">
              {totalCount > 20
                ? 'Deleting more than 20 rows'
                : fundedCount > 0
                  ? 'Selection includes Funded wallet(s)'
                  : 'Selection includes wallet(s) holding a seed or key'}
              . Type <span className="font-mono font-bold text-rose-200">DELETE</span> to confirm:
            </label>
            <input
              ref={confirmInputRef}
              id="bulk-delete-confirm-input"
              type="text"
              disabled={isDeleting}
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canConfirm && !isDeleting) {
                  e.preventDefault()
                  onConfirm()
                }
              }}
              placeholder="Type DELETE"
              className="w-full min-h-[44px] sm:h-9 px-3 text-base sm:text-xs font-mono bg-slate-900 border border-rose-500/50 rounded-md text-slate-100 focus:outline-none focus:border-rose-400"
            />
          </div>
        )}

        <p className="text-[11px] text-slate-400">
          A 10-second <strong className="text-slate-200">Undo</strong> toast will appear after deletion to restore only the records deleted in this run.
        </p>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            Cancel
          </button>
          {canResume ? (
            <button
              type="button"
              onClick={onResume}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Resume delete ({progress?.remainingRowKeys.length.toLocaleString()} left)</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canConfirm || isDeleting}
              onClick={onConfirm}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isDeleting ? 'Deleting chunks…' : `Delete ${totalCount.toLocaleString()} selected`}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export const BulkDeleteUndoToast = ({
  deletedCount,
  secondsLeft,
  onUndo,
  onDismiss,
}: {
  deletedCount: number
  secondsLeft: number
  onUndo: () => void
  onDismiss: () => void
}): React.ReactElement => (
  <div
    role="status"
    aria-live="polite"
    className="fixed left-3 right-3 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-50 flex flex-wrap items-center justify-between gap-2 sm:gap-3 rounded-lg border border-amber-500/50 bg-slate-950 px-3.5 sm:px-4 py-2.5 sm:py-3 text-xs text-slate-100 shadow-2xl"
  >
    <span className="font-mono tabular-nums">
      Deleted <strong className="text-rose-300">{deletedCount.toLocaleString()}</strong> wallet{deletedCount === 1 ? '' : 's'} ({secondsLeft}s)
    </span>
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={onUndo}
        className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-3 sm:px-2.5 py-1 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span>Undo</span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss undo notification"
        className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
)

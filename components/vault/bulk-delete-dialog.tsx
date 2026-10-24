// components/vault/bulk-delete-dialog.tsx — Confirmation modal and 10-second Undo toast for bulk wallet deletion
'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, RotateCcw, Trash2, X } from 'lucide-react'

export interface BulkDeleteDialogProps {
  open: boolean
  totalCount: number
  seedCount: number
  keyCount: number
  fundedCount: number
  onCancel: () => void
  onConfirm: () => void
}

export const BulkDeleteDialog = ({
  open,
  totalCount,
  seedCount,
  keyCount,
  fundedCount,
  onCancel,
  onConfirm,
}: BulkDeleteDialogProps): React.ReactElement | null => {
  const [confirmText, setConfirmText] = useState<string>('')

  useEffect(() => {
    if (open) setConfirmText('')
  }, [open])

  if (!open || totalCount === 0) return null

  const secretCount = seedCount + keyCount
  const requiresTypingDelete = totalCount > 20 || secretCount > 0 || fundedCount > 0
  const canConfirm = !requiresTypingDelete || confirmText.trim() === 'DELETE'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-delete-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md rounded-lg border border-rose-500/40 bg-slate-950 p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-md bg-rose-950/60 border border-rose-500/40 text-rose-400">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h3 id="bulk-delete-dialog-title" className="text-sm font-semibold text-slate-100">
                Delete {totalCount} Selected Wallet{totalCount === 1 ? '' : 's'}?
              </h3>
              <p className="text-xs text-slate-400">
                Removes records locally and from MongoDB via /api/addresses
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close delete confirmation"
            className="p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3 space-y-2 text-xs font-mono tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Selected wallets / addresses:</span>
            <strong className="text-slate-100">{totalCount}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Hold a seed or private key:</span>
            <strong className={secretCount > 0 ? 'text-amber-300' : 'text-slate-300'}>
              {secretCount} ({seedCount} Seed, {keyCount} Key)
            </strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Funded (positive balance):</span>
            <strong className={fundedCount > 0 ? 'text-emerald-300' : 'text-slate-300'}>
              {fundedCount}
            </strong>
          </div>
        </div>

        {requiresTypingDelete && (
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
              id="bulk-delete-confirm-input"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Type DELETE"
              autoFocus
              className="w-full h-9 px-3 text-xs font-mono bg-slate-900 border border-rose-500/50 rounded-md text-slate-100 focus:outline-none focus:border-rose-400"
            />
          </div>
        )}

        <p className="text-[11px] text-slate-400">
          A 10-second <strong className="text-slate-200">Undo</strong> toast will appear after deletion to restore removed records if needed.
        </p>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete {totalCount} selected</span>
          </button>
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
    className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg border border-amber-500/50 bg-slate-950 px-4 py-3 text-xs text-slate-100 shadow-2xl"
  >
    <span className="font-mono tabular-nums">
      Deleted <strong className="text-rose-300">{deletedCount}</strong> wallet{deletedCount === 1 ? '' : 's'} ({secondsLeft}s)
    </span>
    <button
      type="button"
      onClick={onUndo}
      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer"
    >
      <RotateCcw className="w-3.5 h-3.5" />
      <span>Undo</span>
    </button>
    <button
      type="button"
      onClick={onDismiss}
      aria-label="Dismiss undo notification"
      className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
    >
      <X className="w-3.5 h-3.5" />
    </button>
  </div>
)

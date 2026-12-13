// components/vault/plain-bulk-delete-confirm.tsx — Plain count-only confirmation dialog for >=10 item deletes (no typed text)
'use client'

import { AlertTriangle, Trash2, X } from 'lucide-react'

export interface PlainBulkDeleteConfirmProps {
  open: boolean
  count: number
  itemLabel: string
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}

export const PlainBulkDeleteConfirm = ({
  open,
  count,
  itemLabel,
  busy = false,
  onCancel,
  onConfirm,
}: PlainBulkDeleteConfirmProps): React.ReactElement | null => {
  if (!open || count <= 0) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="plain-bulk-delete-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-sm rounded-lg border border-rose-500/40 bg-slate-950 p-4 sm:p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-md bg-rose-950/60 border border-rose-500/40 text-rose-400 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="plain-bulk-delete-title" className="text-sm font-semibold text-slate-100">
                Delete {count.toLocaleString()} {itemLabel}?
              </h3>
              <p className="text-xs text-slate-400">
                Confirm deletion of {count.toLocaleString()} selected {itemLabel}.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close delete confirmation"
            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 disabled:opacity-40 rounded cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 rounded-md cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{busy ? 'Deleting…' : `Delete ${count.toLocaleString()}`}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

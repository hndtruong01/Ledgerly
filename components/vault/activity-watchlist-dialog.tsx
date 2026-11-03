// components/vault/activity-watchlist-dialog.tsx — Bulk Add-to-Watchlist modal dialog for Activity selection with upfront 500-item cap validation and single chunked progress indicator
'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
import {
  MAX_WATCHLIST_WALLETS,
  validateWatchlistBulkCap,
  WATCHLIST_BULK_CHUNK_SIZE,
} from '@/lib/watchlist-bulk'
import { selectTrackedAddresses, useWalletStore } from '@/store/wallets'
import type { SeenInEntry, WatchlistBulkItemInput } from '@/types/wallet'

export interface GroupedActivityWatchAddress {
  address: string
  seenIn: SeenInEntry[]
  roles: Set<'from' | 'to'>
}

export interface ActivityWatchlistDialogProps {
  chain: string
  fromSelectedCount: number
  toSelectedCount: number
  groupedAddresses: GroupedActivityWatchAddress[]
  onClose: () => void
  onCompleted: (summaryMessage: string) => void
}

export const ActivityWatchlistDialog = ({
  chain,
  fromSelectedCount,
  toSelectedCount,
  groupedAddresses,
  onClose,
  onCompleted,
}: ActivityWatchlistDialogProps): React.ReactElement => {
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const addWatchAddressesBulk = useWalletStore((s) => s.addWatchAddressesBulk)

  const [labelPrefix, setLabelPrefix] = useState<string>('Activity')
  const [batchTag, setBatchTag] = useState<string>('Activity')
  const [noteInput, setNoteInput] = useState<string>('')
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)

  const capValidation = useMemo(
    () =>
      validateWatchlistBulkCap(
        groupedAddresses.map((g) => ({ address: g.address, chain, track: true })),
        trackedAddresses,
        MAX_WATCHLIST_WALLETS,
      ),
    [groupedAddresses, chain, trackedAddresses],
  )

  const handleConfirmAddWatchlist = async (): Promise<void> => {
    if (groupedAddresses.length === 0 || isSaving) return
    if (capValidation.allowedItems.length === 0) {
      onCompleted(capValidation.warningMessage ?? `Watchlist cap (${MAX_WATCHLIST_WALLETS}) reached`)
      onClose()
      return
    }
    setIsSaving(true)
    setBulkProgress(null)
    try {
      const cleanPrefix = labelPrefix.trim() || 'Activity'
      const cleanBatch = batchTag.trim() || 'Activity'
      const bulkInputs: WatchlistBulkItemInput[] = groupedAddresses.map((item, idx) => ({
        label: `${cleanPrefix}-${idx + 1}-${item.address.slice(0, 6)}`,
        chain,
        address: item.address,
        batchTag: cleanBatch,
        track: true,
        seenIn: item.seenIn,
        note: noteInput.trim() || `Seen in ${item.seenIn.length} tx(s) on ${chain}`,
      }))

      const result = await addWatchAddressesBulk(bulkInputs, {
        chunkSize: WATCHLIST_BULK_CHUNK_SIZE,
        enforceCap: true,
        maxCap: MAX_WATCHLIST_WALLETS,
        onProgress: setBulkProgress,
      })

      const summary = result.warningMessage
        ? `Added ${result.allowedCount} address(es) to Watchlist (${result.warningMessage})`
        : `Added ${result.allowedCount} address(es) to Watchlist`
      onCompleted(summary)
      onClose()
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add selected addresses to Watchlist"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl space-y-3 text-xs">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Add {groupedAddresses.length} Address(es) to Watchlist
          </h3>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-slate-400">
          Saves {groupedAddresses.length} unique address(es) ({fromSelectedCount} From, {toSelectedCount} To) with
          transaction provenance (<code className="text-sky-300">seenIn</code> hash, role, block, and timestamp) in
          batches of {WATCHLIST_BULK_CHUNK_SIZE}.
        </p>

        {capValidation.warningMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-amber-200"
          >
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-300">{capValidation.warningMessage}</p>
              <p className="text-[11px] text-amber-200/80">
                Watchlist capacity is {MAX_WATCHLIST_WALLETS} addresses ({capValidation.currentTrackedCount}/
                {MAX_WATCHLIST_WALLETS} currently tracked, {capValidation.availableSlots} slot(s) available).
              </p>
            </div>
          </div>
        )}

        {bulkProgress && (
          <BulkSaveProgressBar
            progress={bulkProgress}
            label={`Watchlist Bulk Save (${WATCHLIST_BULK_CHUNK_SIZE}/req)`}
            chunkSize={WATCHLIST_BULK_CHUNK_SIZE}
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span className="text-slate-300">Label Prefix</span>
            <input
              type="text"
              value={labelPrefix}
              onChange={(e) => setLabelPrefix(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-300">Group / Batch Tag</span>
            <input
              type="text"
              value={batchTag}
              onChange={(e) => setBatchTag(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100 font-mono"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-slate-300">Optional Note</span>
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="e.g. Counterparties from block scan"
            className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
          />
        </label>

        <div className="max-h-32 overflow-y-auto rounded border border-slate-800 bg-slate-950 p-2 space-y-1 font-mono text-[11px]">
          {groupedAddresses.slice(0, 100).map((g) => (
            <div key={g.address} className="flex items-center justify-between gap-2 text-slate-300">
              <span className="truncate">{g.address}</span>
              <span className="text-sky-400 shrink-0">
                {Array.from(g.roles).join('/').toUpperCase()} · {g.seenIn.length} tx
              </span>
            </div>
          ))}
          {groupedAddresses.length > 100 && (
            <div className="text-slate-500 text-center pt-1">
              …and {groupedAddresses.length - 100} more address(es)
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving || capValidation.allowedItems.length === 0}
            onClick={() => void handleConfirmAddWatchlist()}
            className="px-3.5 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
          >
            {isSaving
              ? 'Saving…'
              : `Add ${capValidation.allowedItems.length} to Watchlist`}
          </button>
        </div>
      </div>
    </div>
  )
}

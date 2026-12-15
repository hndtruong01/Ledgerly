// components/vault/activity-watchlist-dialog.tsx — Non-blocking Add-to-List dialog: saves 500-item chunks with type "pending", closes immediately, and enqueues background type check
'use client'

import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { useNamedListsState } from '@/components/vault/named-lists-selector'
import { isActionableChainAddress } from '@/lib/address-type'
import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
import { WATCHLIST_LIST_ID } from '@/lib/named-lists'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import { getSharedWatchlistTrackedCount, WATCHLIST_BULK_CHUNK_SIZE } from '@/lib/watchlist-bulk'
import { useBackgroundTaskStore } from '@/store/background-tasks'
import { selectRpcUrls, selectTrackedAddresses, useWalletStore } from '@/store/wallets'
import type { SeenInEntry, StoredContractType, WatchlistBulkItemInput } from '@/types/wallet'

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
  chain, fromSelectedCount, toSelectedCount, groupedAddresses, onClose, onCompleted,
}: ActivityWatchlistDialogProps): React.ReactElement => {
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const rpcUrls = useWalletStore(selectRpcUrls)
  const addWatchAddressesBulk = useWalletStore((s) => s.addWatchAddressesBulk)
  const namedLists = useNamedListsState()

  const [labelPrefix, setLabelPrefix] = useState<string>('Activity')
  const [batchTag, setBatchTag] = useState<string>('Activity')
  const [selectedListId, setSelectedListId] = useState<string>(WATCHLIST_LIST_ID)
  const [checkTypeOnAdd, setCheckTypeOnAdd] = useState<boolean>(true)
  const [noteInput, setNoteInput] = useState<string>('')
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)

  const validAddresses = useMemo(
    () => groupedAddresses.filter((g) => isActionableChainAddress(g.address, chain)),
    [groupedAddresses, chain],
  )
  const currentTrackedCount = useMemo(() => getSharedWatchlistTrackedCount(trackedAddresses), [trackedAddresses])

  const handleConfirmAddWatchlist = async (): Promise<void> => {
    if (validAddresses.length === 0 || isSaving) return
    setIsSaving(true)
    setBulkProgress(null)
    try {
      const cleanPrefix = labelPrefix.trim() || 'Activity'
      const cleanBatch = batchTag.trim() || 'Activity'
      const shouldTrack = selectedListId === WATCHLIST_LIST_ID
      const listIds = selectedListId ? [selectedListId] : [WATCHLIST_LIST_ID]
      const initialType: StoredContractType = checkTypeOnAdd ? 'pending' : 'Unchecked'
      const chainKey = chain.toLowerCase()

      const bulkInputs: WatchlistBulkItemInput[] = validAddresses.map((item, idx) => ({
        label: `${cleanPrefix}-${idx + 1}-${item.address.slice(0, 6)}`,
        chain,
        address: item.address,
        batchTag: cleanBatch,
        track: shouldTrack,
        listIds,
        contractType: initialType,
        chainTypes: { [chainKey]: initialType },
        isInternalBatch: false,
        seenIn: item.seenIn,
        note: noteInput.trim() || `Seen in ${item.seenIn.length} tx(s) on ${chain}`,
      }))

      const result = await addWatchAddressesBulk(bulkInputs, { chunkSize: WATCHLIST_BULK_CHUNK_SIZE, onProgress: setBulkProgress })
      const destList = namedLists.find((l) => l.id === selectedListId)?.name ?? 'Watchlist'

      if (checkTypeOnAdd && validAddresses.length > 0) {
        const idByAddr = new Map<string, string>()
        for (const saved of result.addedItems) idByAddr.set(saved.address.trim().toLowerCase(), saved.id)
        void useBackgroundTaskStore.getState().enqueueAddressTypeCheck({
          label: `Type check (${destList})`,
          addresses: validAddresses.map((g) => ({
            address: g.address,
            chain,
            id: idByAddr.get(g.address.trim().toLowerCase()),
            chainFamily: inferChainFamily({ chain, address: g.address }),
          })),
          userRpcMap: rpcUrls,
        })
      }

      onCompleted(
        checkTypeOnAdd
          ? `Added ${result.allowedCount} address(es) to ${destList} · type check running in background`
          : `Added ${result.allowedCount} address(es) to ${destList}`,
      )
      onClose()
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Add selected addresses to Watchlist" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <h3 className="text-sm font-semibold text-slate-100">Add {validAddresses.length} Address(es) to List</h3>
          <button type="button" disabled={isSaving} onClick={onClose} aria-label="Close watchlist dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-white cursor-pointer disabled:opacity-50 shrink-0"><X className="w-4 h-4" /></button>
        </div>
        <p className="text-slate-400">
          Saves {validAddresses.length} unique address(es) ({fromSelectedCount} From, {toSelectedCount} To) in chunks of {WATCHLIST_BULK_CHUNK_SIZE}. Watchlist currently tracks {currentTrackedCount} address(es).
        </p>
        {bulkProgress && <BulkSaveProgressBar progress={bulkProgress} label={`Bulk Save (${WATCHLIST_BULK_CHUNK_SIZE}/req)`} chunkSize={WATCHLIST_BULK_CHUNK_SIZE} />}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="space-y-1">
            <span className="text-slate-300">Add to list</span>
            <select value={selectedListId} onChange={(e) => setSelectedListId(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-base sm:text-xs text-slate-100">
              {namedLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <label className="space-y-1"><span className="text-slate-300">Label Prefix</span><input type="text" value={labelPrefix} onChange={(e) => setLabelPrefix(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-base sm:text-xs text-slate-100 font-mono" /></label>
          <label className="space-y-1"><span className="text-slate-300">Group / Batch Tag</span><input type="text" value={batchTag} onChange={(e) => setBatchTag(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-base sm:text-xs text-slate-100 font-mono" /></label>
        </div>
        <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer">
          <input type="checkbox" checked={checkTypeOnAdd} onChange={(e) => setCheckTypeOnAdd(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-emerald-400" />
          <span>Check address type while adding</span>
        </label>
        <label className="block space-y-1"><span className="text-slate-300">Optional Note</span><input type="text" value={noteInput} onChange={(e) => setNoteInput(e.target.value)} placeholder="e.g. Counterparties from block scan" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-base sm:text-xs text-slate-100" /></label>
        <div className="max-h-32 overflow-y-auto rounded border border-slate-800 bg-slate-950 p-2 space-y-1 font-mono text-[11px]">
          {validAddresses.slice(0, 100).map((g) => (
            <div key={g.address} className="flex items-center justify-between gap-2 text-slate-300"><span className="truncate">{g.address}</span><span className="text-sky-400 shrink-0">{Array.from(g.roles).join('/').toUpperCase()} · {g.seenIn.length} tx</span></div>
          ))}
          {validAddresses.length > 100 && <div className="text-slate-500 text-center pt-1">…and {validAddresses.length - 100} more address(es)</div>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button type="button" disabled={isSaving} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">Cancel</button>
          <button type="button" disabled={isSaving || validAddresses.length === 0} onClick={() => void handleConfirmAddWatchlist()} className="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 disabled:opacity-50 cursor-pointer">
            {isSaving ? 'Saving…' : `Add ${validAddresses.length} to List`}
          </button>
        </div>
      </div>
    </div>
  )
}

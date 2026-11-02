// components/vault/activity-address-selection-bar.tsx — Address-centric selection bar (From/To breakdown, Copy, Add all to Watchlist dialog with seenIn context, Add all to Address Book) and separate Tx Hash row selection bar
'use client'

import { useMemo, useState } from 'react'
import { BookMarked, CheckCircle2, Copy, Eye, X } from 'lucide-react'
import { upsertAddressBookEntryClient } from '@/lib/address-book'
import { useWalletStore } from '@/store/wallets'
import type { SeenInEntry } from '@/types/wallet'

export interface SelectedActivityAddressContext {
  address: string
  role: 'from' | 'to'
  seenIn: SeenInEntry
}

export interface ActivityAddressSelectionBarProps {
  chain: string
  fromSelectedCount: number
  toSelectedCount: number
  totalFromAvailable: number
  totalToAvailable: number
  selectedAddressContexts: SelectedActivityAddressContext[]
  onSelectAllFrom: () => void
  onSelectAllTo: () => void
  onClearAddresses: () => void
  selectedTxHashes: string[]
  totalTxAvailable: number
  onSelectAllTxHashes: () => void
  onClearTxHashes: () => void
}

export const ActivityAddressSelectionBar = ({
  chain,
  fromSelectedCount,
  toSelectedCount,
  totalFromAvailable,
  totalToAvailable,
  selectedAddressContexts,
  onSelectAllFrom,
  onSelectAllTo,
  onClearAddresses,
  selectedTxHashes,
  totalTxAvailable,
  onSelectAllTxHashes,
  onClearTxHashes,
}: ActivityAddressSelectionBarProps): React.ReactElement => {
  const addWatchAddress = useWalletStore((s) => s.addWatchAddress)
  const [notice, setNotice] = useState<string | null>(null)
  const [watchlistDialogOpen, setWatchlistDialogOpen] = useState<boolean>(false)
  const [labelPrefix, setLabelPrefix] = useState<string>('Activity')
  const [batchTag, setBatchTag] = useState<string>('Activity')
  const [noteInput, setNoteInput] = useState<string>('')
  const [isSaving, setIsSaving] = useState<boolean>(false)

  const totalSelectedOccurrences = fromSelectedCount + toSelectedCount
  const allFromSelected = totalFromAvailable > 0 && fromSelectedCount === totalFromAvailable
  const allToSelected = totalToAvailable > 0 && toSelectedCount === totalToAvailable
  const allTxSelected = totalTxAvailable > 0 && selectedTxHashes.length === totalTxAvailable

  const groupedAddresses = useMemo(() => {
    const map = new Map<string, { address: string; seenIn: SeenInEntry[]; roles: Set<'from' | 'to'> }>()
    for (const ctx of selectedAddressContexts) {
      const clean = ctx.address.trim()
      if (!clean) continue
      const key = clean.toLowerCase()
      const existing = map.get(key)
      if (existing) {
        existing.roles.add(ctx.role)
        if (!existing.seenIn.some((s) => s.hash === ctx.seenIn.hash && s.direction === ctx.seenIn.direction)) {
          existing.seenIn.push(ctx.seenIn)
        }
      } else {
        map.set(key, { address: clean, seenIn: [ctx.seenIn], roles: new Set([ctx.role]) })
      }
    }
    return Array.from(map.values())
  }, [selectedAddressContexts])

  const flashNotice = (msg: string): void => {
    setNotice(msg)
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 2800)
  }

  const handleCopyAddresses = async (): Promise<void> => {
    if (groupedAddresses.length === 0) return
    await navigator.clipboard.writeText(groupedAddresses.map((g) => g.address).join('\n'))
    flashNotice(`Copied ${groupedAddresses.length} unique address(es)`)
  }

  const handleCopyTxHashes = async (): Promise<void> => {
    if (selectedTxHashes.length === 0) return
    await navigator.clipboard.writeText(selectedTxHashes.join('\n'))
    flashNotice(`Copied ${selectedTxHashes.length} tx hash(es)`)
  }

  const handleConfirmAddWatchlist = async (): Promise<void> => {
    if (groupedAddresses.length === 0 || isSaving) return
    setIsSaving(true)
    try {
      const cleanPrefix = labelPrefix.trim() || 'Activity'
      const cleanBatch = batchTag.trim() || 'Activity'
      await Promise.all(
        groupedAddresses.map((item, idx) =>
          addWatchAddress({
            label: `${cleanPrefix}-${idx + 1}-${item.address.slice(0, 6)}`,
            chain,
            address: item.address,
            batchTag: cleanBatch,
            track: true,
            seenIn: item.seenIn,
            note: noteInput.trim() || `Seen in ${item.seenIn.length} tx(s) on ${chain}`,
          })
        )
      )
      setWatchlistDialogOpen(false)
      flashNotice(`Added ${groupedAddresses.length} address(es) to Watchlist`)
    } finally {
      setIsSaving(false)
    }
  }

  const handleAddAllToAddressBook = async (): Promise<void> => {
    if (groupedAddresses.length === 0 || isSaving) return
    setIsSaving(true)
    try {
      for (const item of groupedAddresses) {
        const firstTx = item.seenIn[0]
        await upsertAddressBookEntryClient({
          address: item.address,
          label: `Activity ${item.address.slice(0, 6)}…${item.address.slice(-4)}`,
          group: 'Activity',
          note: firstTx ? `Seen (${firstTx.direction}) in tx ${firstTx.hash.slice(0, 10)}… (Block #${firstTx.block})` : `Selected from ${chain} activity`,
          source: 'activity',
        })
      }
      flashNotice(`Added ${groupedAddresses.length} address(es) to Address Book`)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-slate-200 tabular-nums font-medium">
            {totalSelectedOccurrences} addresses selected ({fromSelectedCount} from From, {toSelectedCount} from To)
          </span>
          {groupedAddresses.length > 0 && groupedAddresses.length !== totalSelectedOccurrences && (
            <span className="text-[11px] font-mono text-slate-400">({groupedAddresses.length} unique)</span>
          )}
          <button type="button" onClick={onSelectAllFrom} className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-sky-400 hover:text-sky-300 font-medium cursor-pointer">
            {allFromSelected ? 'Deselect all From' : `Select all From (${totalFromAvailable})`}
          </button>
          <button type="button" onClick={onSelectAllTo} className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer">
            {allToSelected ? 'Deselect all To' : `Select all To (${totalToAvailable})`}
          </button>
          {totalSelectedOccurrences > 0 && (
            <button type="button" onClick={onClearAddresses} className="text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer">
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {notice && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-mono text-[11px]">
              <CheckCircle2 className="w-3 h-3" /><span>{notice}</span>
            </span>
          )}
          {totalSelectedOccurrences > 0 && (
            <>
              <button type="button" onClick={() => void handleCopyAddresses()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">
                <Copy className="w-3 h-3 text-sky-400" /><span>Copy addresses</span>
              </button>
              <button type="button" onClick={() => setWatchlistDialogOpen(true)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 hover:bg-amber-500/25 font-medium cursor-pointer">
                <Eye className="w-3 h-3 text-amber-400" /><span>Add all to Watchlist</span>
              </button>
              <button type="button" disabled={isSaving} onClick={() => void handleAddAllToAddressBook()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-violet-500/15 border border-violet-500/40 text-violet-200 hover:bg-violet-500/25 font-medium cursor-pointer disabled:opacity-50">
                <BookMarked className="w-3 h-3 text-violet-400" /><span>Add all to Address Book</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-slate-800/80 bg-slate-950/60 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-slate-400 tabular-nums">Transaction rows: {selectedTxHashes.length} selected</span>
          <button type="button" onClick={onSelectAllTxHashes} className="text-sky-400 hover:text-sky-300 underline underline-offset-2 font-medium cursor-pointer">
            {allTxSelected ? `Deselect all rows (${selectedTxHashes.length})` : `Select all tx rows (${totalTxAvailable})`}
          </button>
          {selectedTxHashes.length > 0 && (
            <button type="button" onClick={onClearTxHashes} className="text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer">
              Clear rows
            </button>
          )}
        </div>
        {selectedTxHashes.length > 0 && (
          <button type="button" onClick={() => void handleCopyTxHashes()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500/15 border border-sky-500/40 text-sky-200 hover:bg-sky-500/25 font-medium cursor-pointer">
            <Copy className="w-3 h-3 text-sky-400" /><span>Copy selected hashes ({selectedTxHashes.length})</span>
          </button>
        )}
      </div>

      {watchlistDialogOpen && (
        <div role="dialog" aria-modal="true" aria-label="Add selected addresses to Watchlist" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-semibold text-slate-100">Add {groupedAddresses.length} Address(es) to Watchlist</h3>
              <button type="button" onClick={() => setWatchlistDialogOpen(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-slate-400">
              Saves {groupedAddresses.length} unique address(es) ({fromSelectedCount} From, {toSelectedCount} To) with transaction provenance (<code className="text-sky-300">seenIn</code> hash, role, block, and timestamp).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-slate-300">Label Prefix</span>
                <input type="text" value={labelPrefix} onChange={(e) => setLabelPrefix(e.target.value)} className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-300">Group / Batch Tag</span>
                <input type="text" value={batchTag} onChange={(e) => setBatchTag(e.target.value)} className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100 font-mono" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-slate-300">Optional Note</span>
              <input type="text" value={noteInput} onChange={(e) => setNoteInput(e.target.value)} placeholder="e.g. Counterparties from block scan" className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100" />
            </label>
            <div className="max-h-32 overflow-y-auto rounded border border-slate-800 bg-slate-950 p-2 space-y-1 font-mono text-[11px]">
              {groupedAddresses.map((g) => (
                <div key={g.address} className="flex items-center justify-between gap-2 text-slate-300">
                  <span className="truncate">{g.address}</span>
                  <span className="text-sky-400 shrink-0">{Array.from(g.roles).join('/').toUpperCase()} · {g.seenIn.length} tx</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setWatchlistDialogOpen(false)} className="px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer">Cancel</button>
              <button type="button" disabled={isSaving} onClick={() => void handleConfirmAddWatchlist()} className="px-3.5 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 disabled:opacity-50 cursor-pointer">
                {isSaving ? 'Saving…' : `Add ${groupedAddresses.length} to Watchlist`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

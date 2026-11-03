// components/vault/activity-address-selection-bar.tsx — Address-centric selection bar (From/To breakdown, Copy, Add all to Watchlist dialog with chunked bulk save & 500-item cap validation, Add all to Address Book) and separate Tx Hash row selection bar
'use client'

import { useMemo, useState } from 'react'
import { BookMarked, CheckCircle2, Copy, Eye } from 'lucide-react'
import {
  ActivityWatchlistDialog,
  type GroupedActivityWatchAddress,
} from '@/components/vault/activity-watchlist-dialog'
import { upsertAddressBookEntryClient } from '@/lib/address-book'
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
  const [notice, setNotice] = useState<string | null>(null)
  const [watchlistDialogOpen, setWatchlistDialogOpen] = useState<boolean>(false)
  const [isSavingAddressBook, setIsSavingAddressBook] = useState<boolean>(false)

  const totalSelectedOccurrences = fromSelectedCount + toSelectedCount
  const allFromSelected = totalFromAvailable > 0 && fromSelectedCount === totalFromAvailable
  const allToSelected = totalToAvailable > 0 && toSelectedCount === totalToAvailable
  const allTxSelected = totalTxAvailable > 0 && selectedTxHashes.length === totalTxAvailable

  const groupedAddresses = useMemo((): GroupedActivityWatchAddress[] => {
    const map = new Map<string, GroupedActivityWatchAddress>()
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
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3800)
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

  const handleAddAllToAddressBook = async (): Promise<void> => {
    if (groupedAddresses.length === 0 || isSavingAddressBook) return
    setIsSavingAddressBook(true)
    try {
      await Promise.all(
        groupedAddresses.map((item) => {
          const firstTx = item.seenIn[0]
          return upsertAddressBookEntryClient({
            address: item.address,
            label: `Activity ${item.address.slice(0, 6)}…${item.address.slice(-4)}`,
            group: 'Activity',
            note: firstTx
              ? `Seen (${firstTx.direction}) in tx ${firstTx.hash.slice(0, 10)}… (Block #${firstTx.block})`
              : `Selected from ${chain} activity`,
            source: 'activity',
          })
        }),
      )
      flashNotice(`Added ${groupedAddresses.length} address(es) to Address Book`)
    } finally {
      setIsSavingAddressBook(false)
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
          <button
            type="button"
            onClick={onSelectAllFrom}
            className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
          >
            {allFromSelected ? 'Deselect all From' : `Select all From (${totalFromAvailable})`}
          </button>
          <button
            type="button"
            onClick={onSelectAllTo}
            className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
          >
            {allToSelected ? 'Deselect all To' : `Select all To (${totalToAvailable})`}
          </button>
          {totalSelectedOccurrences > 0 && (
            <button
              type="button"
              onClick={onClearAddresses}
              className="text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {notice && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-mono text-[11px]">
              <CheckCircle2 className="w-3 h-3" />
              <span>{notice}</span>
            </span>
          )}
          {totalSelectedOccurrences > 0 && (
            <>
              <button
                type="button"
                onClick={() => void handleCopyAddresses()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <Copy className="w-3 h-3 text-sky-400" />
                <span>Copy addresses</span>
              </button>
              <button
                type="button"
                onClick={() => setWatchlistDialogOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 hover:bg-amber-500/25 font-medium cursor-pointer"
              >
                <Eye className="w-3 h-3 text-amber-400" />
                <span>Add all to Watchlist</span>
              </button>
              <button
                type="button"
                disabled={isSavingAddressBook}
                onClick={() => void handleAddAllToAddressBook()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-violet-500/15 border border-violet-500/40 text-violet-200 hover:bg-violet-500/25 font-medium cursor-pointer disabled:opacity-50"
              >
                <BookMarked className="w-3 h-3 text-violet-400" />
                <span>Add all to Address Book</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-slate-800/80 bg-slate-950/60 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-slate-400 tabular-nums">
            Transaction rows: {selectedTxHashes.length} selected
          </span>
          <button
            type="button"
            onClick={onSelectAllTxHashes}
            className="text-sky-400 hover:text-sky-300 underline underline-offset-2 font-medium cursor-pointer"
          >
            {allTxSelected
              ? `Deselect all rows (${selectedTxHashes.length})`
              : `Select all tx rows (${totalTxAvailable})`}
          </button>
          {selectedTxHashes.length > 0 && (
            <button
              type="button"
              onClick={onClearTxHashes}
              className="text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer"
            >
              Clear rows
            </button>
          )}
        </div>
        {selectedTxHashes.length > 0 && (
          <button
            type="button"
            onClick={() => void handleCopyTxHashes()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500/15 border border-sky-500/40 text-sky-200 hover:bg-sky-500/25 font-medium cursor-pointer"
          >
            <Copy className="w-3 h-3 text-sky-400" />
            <span>Copy selected hashes ({selectedTxHashes.length})</span>
          </button>
        )}
      </div>

      {watchlistDialogOpen && (
        <ActivityWatchlistDialog
          chain={chain}
          fromSelectedCount={fromSelectedCount}
          toSelectedCount={toSelectedCount}
          groupedAddresses={groupedAddresses}
          onClose={() => setWatchlistDialogOpen(false)}
          onCompleted={(msg) => flashNotice(msg)}
        />
      )}
    </div>
  )
}

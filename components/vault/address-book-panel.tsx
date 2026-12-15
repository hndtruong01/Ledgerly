// components/vault/address-book-panel.tsx — Address Book management with Select All, 50/page pagination, ERC-8117 toggle, Lookalike Poisoning Guard, and QR dialog
'use client'

import { useEffect, useMemo, useState } from 'react'
import { BookOpen, CheckCircle2, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { useSortableTable } from '@/components/ui/sortable-table'
import { AddressBookTable, resolveEntryChain, type AddressBookSortColumn } from '@/components/vault/address-book-table'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { PickFromWallets } from '@/components/vault/pick-from-wallets'
import { PlainBulkDeleteConfirm } from '@/components/vault/plain-bulk-delete-confirm'
import { QrCodeDialog } from '@/components/vault/qr-code-dialog'
import {
  deleteAddressBookEntryClient, fetchAddressBookClient, getCachedAddressBook, subscribeAddressBook,
  syncWalletsToAddressBookClient, upsertAddressBookEntryClient, type AddressBookEntry,
} from '@/lib/address-book'
import { classifyBatch, matchesAddressTypeFilter, subscribeAddressTypes, type AddressTypeFilterOption } from '@/lib/address-type'
import { needsDeleteConfirmation } from '@/lib/delete-confirmation'
import {
  compareAddressesHex, compareDates, compareStrings, parseSortParam, serializeSortParam,
  type SortColumnComparatorMap, type TableSortState,
} from '@/lib/sortable-table'
import { parseUrlStateForPage } from '@/lib/url-state'
import { selectRpcUrls, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

const PAGE_SIZE = 50
const parseAddressTypeFilterOption = (raw: string): AddressTypeFilterOption =>
  raw === 'eoa' || raw === 'contract' || raw === 'btc-address' || raw === 'unknown' || raw === 'not-checked' ? raw : 'all'

const ADDRESS_BOOK_SORT_COLUMNS: readonly AddressBookSortColumn[] = ['label', 'group', 'source', 'address', 'createdAt']
const DEFAULT_ADDRESS_BOOK_SORT: TableSortState<AddressBookSortColumn> = { column: 'createdAt', direction: 'desc' }

const ADDRESS_BOOK_COMPARATORS: SortColumnComparatorMap<AddressBookEntry, AddressBookSortColumn> = {
  label: (a, b) => compareStrings(a.label, b.label),
  group: (a, b) => compareStrings(a.group, b.group),
  source: (a, b) => compareStrings(a.source, b.source),
  address: (a, b) => compareAddressesHex(a.address, b.address),
  createdAt: (a, b) => compareDates(a.updatedAt, b.updatedAt),
}

export interface AddressBookPanelProps {
  initialAddress?: string
  initialLabel?: string
  initialChain?: string
  sortParam?: string
  onSortParamChange?: (next: string) => void
}

export const AddressBookPanel = ({
  initialAddress, initialLabel, initialChain, sortParam, onSortParamChange,
}: AddressBookPanelProps = {}): React.ReactElement => {
  const wallets = useWalletStore(selectWallets), tracked = useWalletStore(selectTrackedAddresses), rpcUrls = useWalletStore(selectRpcUrls)
  const [initUrl] = useState(() => parseUrlStateForPage('home', '').state)
  const [entries, setEntries] = useState<AddressBookEntry[]>(() => getCachedAddressBook())
  const [address, setAddress] = useState<string>(() => initialAddress || initUrl.addr || '')
  const [label, setLabel] = useState<string>(() => initialLabel || initUrl.label || '')
  const [group, setGroup] = useState<string>('Contacts')
  const [note, setNote] = useState<string>(() => {
    const ch = initialChain || (initUrl.addr ? initUrl.chain : '')
    return ch ? `Chain: ${ch}` : ''
  })
  const [typeFilter, setTypeFilter] = useState<AddressTypeFilterOption>('all'), [typeTick, setTypeTick] = useState<number>(0)
  const [busy, setBusy] = useState<boolean>(false), [checkingTypes, setCheckingTypes] = useState<boolean>(false)
  const [qrTarget, setQrTarget] = useState<{ address: string; label?: string } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set()), [page, setPage] = useState<number>(1)
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState<boolean>(false)

  useEffect(() => {
    if (initialAddress) setAddress(initialAddress)
    if (initialLabel) setLabel(initialLabel)
    if (initialChain) setNote(`Chain: ${initialChain}`)
  }, [initialAddress, initialLabel, initialChain])

  useEffect(() => {
    const unsub = subscribeAddressBook(setEntries)
    const unsubTypes = subscribeAddressTypes(() => setTypeTick((t) => t + 1))
    void fetchAddressBookClient()
    return () => { unsub(); unsubTypes() }
  }, [])

  const visibleEntries = useMemo(() => {
    void typeTick
    if (typeFilter === 'all') return entries
    return entries.filter((e) => matchesAddressTypeFilter(e.address, resolveEntryChain(e), typeFilter))
  }, [entries, typeFilter, typeTick])

  const parsedSort = useMemo(() => (sortParam ? parseSortParam(sortParam, ADDRESS_BOOK_SORT_COLUMNS, DEFAULT_ADDRESS_BOOK_SORT) : undefined), [sortParam])
  const { sortedRows, sortState, toggleSort } = useSortableTable<AddressBookEntry, AddressBookSortColumn>({
    rows: visibleEntries, comparators: ADDRESS_BOOK_COMPARATORS, defaultSort: DEFAULT_ADDRESS_BOOK_SORT,
    sortState: parsedSort, onSortChange: onSortParamChange ? (next) => onSortParamChange(serializeSortParam(next)) : undefined,
  })

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE)), safePage = Math.min(page, totalPages)
  const pageRows = useMemo(() => sortedRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [sortedRows, safePage])
  const allPageSelected = pageRows.length > 0 && pageRows.every((e) => selectedIds.has(e.id))
  const allVisibleSelected = sortedRows.length > 0 && sortedRows.every((e) => selectedIds.has(e.id))

  const handleCheckVisibleTypes = async (): Promise<void> => {
    if (checkingTypes || visibleEntries.length === 0) return
    setCheckingTypes(true)
    try {
      const byChain = new Map<string, string[]>()
      for (const e of pageRows.slice(0, 50)) {
        const c = resolveEntryChain(e)
        byChain.set(c, [...(byChain.get(c) ?? []), e.address])
      }
      for (const [c, addrs] of byChain.entries()) await classifyBatch(addrs, c, { max: 50, userRpcMap: rpcUrls })
    } finally { setCheckingTypes(false) }
  }

  const handleSyncFromWallets = async (): Promise<void> => {
    setBusy(true)
    try {
      const items = [
        ...wallets.map((w) => ({ address: w.address, label: w.label, group: w.batchTag || 'Wallets', note: `Chain: ${w.chain}` })),
        ...tracked.map((t) => ({ address: t.address, label: t.label, group: 'Watchlist', note: `Chain: ${t.chain}` })),
      ]
      await syncWalletsToAddressBookClient(items)
    } finally { setBusy(false) }
  }

  const handleAdd = async (): Promise<void> => {
    if (!address.trim() || !label.trim()) return
    setBusy(true)
    try {
      await upsertAddressBookEntryClient({ address: address.trim(), label: label.trim(), group: group.trim() || 'General', note: note.trim(), source: 'manual' })
      setAddress(''); setLabel(''); setNote('')
    } finally { setBusy(false) }
  }

  const handleDeleteSelected = async (): Promise<void> => {
    if (selectedIds.size === 0 || busy) return
    setBusy(true)
    try {
      await Promise.all(Array.from(selectedIds).map((id) => deleteAddressBookEntryClient(id)))
      setSelectedIds(new Set()); setConfirmBulkDeleteOpen(false)
    } finally { setBusy(false) }
  }

  return (
    <section className="space-y-6">
      <QrCodeDialog address={qrTarget?.address ?? null} label={qrTarget?.label} onClose={() => setQrTarget(null)} />
      <PlainBulkDeleteConfirm open={confirmBulkDeleteOpen} count={selectedIds.size} itemLabel="Address Book entries" busy={busy} onCancel={() => setConfirmBulkDeleteOpen(false)} onConfirm={() => void handleDeleteSelected()} />
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-sky-400" />
              <span>Address Book &amp; Lookalike Poisoning Guard</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Compares leading-zero nibble counts (EIP-8117) or 4-char prefixes and last 4–6 hex characters against saved entries to flag lookalike/poisoned addresses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Eip8117ToggleButton compact />
            {sortedRows.length > 0 && (
              <button type="button" onClick={() => setSelectedIds(allVisibleSelected ? new Set() : new Set(sortedRows.map((r) => r.id)))} className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-md cursor-pointer">
                {allVisibleSelected ? `Deselect all (${selectedIds.size})` : `Select all (${sortedRows.length})`}
              </button>
            )}
            {selectedIds.size > 0 && (
              <button type="button" disabled={busy} onClick={() => { if (needsDeleteConfirmation(selectedIds.size)) setConfirmBulkDeleteOpen(true); else void handleDeleteSelected() }} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/50 hover:bg-rose-900/60 border border-rose-800/70 rounded-md disabled:opacity-40 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" /><span>Delete selected ({selectedIds.size})</span>
              </button>
            )}
            <select value={typeFilter} onChange={(e) => { setTypeFilter(parseAddressTypeFilterOption(e.target.value)); setPage(1) }} aria-label="Filter Address Book by type" className="min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
              <option value="all">Type: All ({entries.length})</option>
              <option value="eoa">EOA only</option><option value="contract">Contract only</option><option value="btc-address">Address (BTC)</option><option value="not-checked">Type not checked</option><option value="unknown">Unknown</option>
            </select>
            <button type="button" disabled={checkingTypes || visibleEntries.length === 0} onClick={() => void handleCheckVisibleTypes()} title="Batch classify visible addresses (max 50 per click)" className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-slate-950 hover:bg-slate-900 border border-sky-500/40 rounded-md disabled:opacity-40 cursor-pointer">
              {checkingTypes ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" /> : <CheckCircle2 className="w-3.5 h-3.5 text-sky-400" />}
              <span>Check types (max 50)</span>
            </button>
            <button type="button" disabled={busy} onClick={() => void handleSyncFromWallets()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/70 hover:bg-sky-900 border border-sky-500/40 rounded-md cursor-pointer">
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Sync from Wallets ({wallets.length + tracked.length})</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 pt-2 border-t border-slate-800">
          <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="0x… or chain address" className="sm:col-span-2 min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
          <PickFromWallets inline value={address} disabled={busy} onSelect={(w) => { setAddress(w.address); if (!label.trim()) setLabel(w.label); setNote(`Chain: ${w.chain}`) }} />
          <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (e.g. Treasury Vault)" className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
          <input type="text" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="Group (e.g. DeFi, CEX)" className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
          <button type="button" disabled={busy || !address.trim() || !label.trim()} onClick={() => void handleAdd()} className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer">
            <Plus className="w-3.5 h-3.5" /><span>Save Entry</span>
          </button>
        </div>
        {address.trim().length >= 10 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">Lookalike check on typed address:</span>
            <LookalikeBadge address={address.trim()} />
          </div>
        )}

        {sortedRows.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 font-mono">No Address Book entries match your current filter.</p>
        ) : (
          <AddressBookTable
            pageRows={pageRows}
            allPageSelected={allPageSelected}
            selectedIds={selectedIds}
            sortState={sortState}
            safePage={safePage}
            totalPages={totalPages}
            pageSize={PAGE_SIZE}
            onToggleSelectAll={() => setSelectedIds((prev) => { const n = new Set(prev); for (const e of pageRows) { if (allPageSelected) n.delete(e.id); else n.add(e.id) }; return n })}
            onToggleSelectRow={(id) => setSelectedIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })}
            onToggleSort={toggleSort}
            onShowQr={(target) => setQrTarget(target)}
            onDeleteEntry={(id) => void deleteAddressBookEntryClient(id)}
            onPrevPage={() => setPage((p) => Math.max(1, p - 1))}
            onNextPage={() => setPage((p) => Math.min(totalPages, p + 1))}
          />
        )}
      </div>
    </section>
  )
}

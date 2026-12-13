// components/vault/address-book-table.tsx — Paginated, sortable address book table with Quick Use → Vanity action
'use client'

import React from 'react'
import { ChevronLeft, ChevronRight, QrCode, Trash2 } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import { SortableColumnHeader } from '@/components/ui/sortable-table'
import { ActivityTypeBadge } from '@/components/vault/activity-type-badge'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { QuickUseVanityButton } from '@/components/vault/quick-use-vanity-button'
import type { AddressBookEntry } from '@/lib/address-book'
import { isValidBitcoinAddress } from '@/lib/btc'
import type { TableSortState } from '@/lib/sortable-table'

export type AddressBookSortColumn = 'label' | 'group' | 'source' | 'address' | 'createdAt'

export const resolveEntryChain = (entry: AddressBookEntry): string => {
  if (isValidBitcoinAddress(entry.address)) return 'bitcoin'
  const m = entry.note?.match(/Chain:\s*([a-z0-9_-]+)/i)
  return m?.[1]?.toLowerCase() ?? 'ethereum'
}

interface AddressBookTableProps {
  pageRows: AddressBookEntry[]
  allPageSelected: boolean
  selectedIds: Set<string>
  sortState: TableSortState<AddressBookSortColumn>
  safePage: number
  totalPages: number
  pageSize: number
  onToggleSelectAll: () => void
  onToggleSelectRow: (id: string) => void
  onToggleSort: (column: AddressBookSortColumn) => void
  onShowQr: (target: { address: string; label?: string }) => void
  onDeleteEntry: (id: string) => void
  onPrevPage: () => void
  onNextPage: () => void
}

export const AddressBookTable = ({
  pageRows,
  allPageSelected,
  selectedIds,
  sortState,
  safePage,
  totalPages,
  pageSize,
  onToggleSelectAll,
  onToggleSelectRow,
  onToggleSort,
  onShowQr,
  onDeleteEntry,
  onPrevPage,
  onNextPage,
}: AddressBookTableProps): React.ReactElement => {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/50">
      <table className="w-full min-w-[600px] md:min-w-0 text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/90">
            <th className="py-2.5 px-2.5 w-8">
              <input
                type="checkbox"
                aria-label="Select all entries on page"
                checked={allPageSelected}
                onChange={onToggleSelectAll}
                title="Select all rows on this page"
                className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
              />
            </th>
            <SortableColumnHeader column="label" label="Label" sortState={sortState} onToggle={onToggleSort} className="py-2.5 px-3" />
            <SortableColumnHeader column="group" label="Group" sortState={sortState} onToggle={onToggleSort} className="py-2.5 px-3" />
            <SortableColumnHeader column="source" label="Source" sortState={sortState} onToggle={onToggleSort} className="py-2.5 px-3" />
            <SortableColumnHeader column="address" label="Address (Hex / ERC-8117)" sortState={sortState} onToggle={onToggleSort} className="py-2.5 px-3" />
            <SortableColumnHeader column="createdAt" label="Created" defaultDirection="desc" sortState={sortState} onToggle={onToggleSort} className="py-2.5 px-3" />
            <th className="py-2.5 px-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/80">
          {pageRows.map((e) => {
            const entryChain = resolveEntryChain(e)
            const isSel = selectedIds.has(e.id)
            return (
              <tr key={e.id} className={`hover:bg-slate-900/50 ${isSel ? 'bg-sky-950/20' : ''}`}>
                <td className="py-2.5 px-2.5 w-8">
                  <input
                    type="checkbox"
                    aria-label={`Select ${e.label}`}
                    checked={isSel}
                    onChange={() => onToggleSelectRow(e.id)}
                    className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
                  />
                </td>
                <td className="py-2.5 px-3 font-semibold text-slate-100">{e.label}</td>
                <td className="py-2.5 px-3"><span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-800 text-slate-300 font-mono">{e.group}</span></td>
                <td className="py-2.5 px-3"><span className="px-1.5 py-0.5 text-[10px] rounded bg-sky-950/60 text-sky-300 font-mono">{e.source}</span></td>
                <td className="py-2.5 px-3">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-slate-300 break-all">
                    <Eip8117Address address={e.address} />
                    <ActivityTypeBadge chain={entryChain} address={e.address} compact />
                    <LookalikeBadge address={e.address} />
                  </div>
                </td>
                <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">{new Date(e.updatedAt).toLocaleDateString()}</td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <QuickUseVanityButton address={e.address} chain={entryChain} label={e.label} compact />
                    <button type="button" onClick={() => onShowQr({ address: e.address, label: e.label })} className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-slate-300 hover:text-sky-300 hover:bg-slate-800 rounded cursor-pointer" title="Show QR Code"><QrCode className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => onDeleteEntry(e.id)} className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-rose-400 hover:bg-rose-950/50 rounded cursor-pointer" title="Delete entry"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-slate-800 bg-slate-950/80 text-xs text-slate-400">
        <span>Page <span className="font-mono text-slate-200">{safePage}</span> of <span className="font-mono text-slate-200">{totalPages}</span> ({pageSize}/page)</span>
        <div className="flex items-center gap-1.5">
          <button type="button" disabled={safePage <= 1} onClick={onPrevPage} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span></button>
          <button type="button" disabled={safePage >= totalPages} onClick={onNextPage} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><span>Next</span><ChevronRight className="w-3.5 h-3.5" /></button>
        </div>
      </div>
    </div>
  )
}

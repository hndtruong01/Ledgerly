// components/vault/activity-counterparties-panel.tsx — Counterparties panel in Activity History: unique addresses ranked by total value and count, In/Out totals, first/last time, Mine badge, click-to-filter, and Add to watchlist
'use client'

import { useMemo, useState } from 'react'
import { CheckCircle2, Copy, Eye, Filter, Users, X } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import type { CounterpartySummary } from '@/lib/activity-history'

type CpSortCol = 'address' | 'count' | 'inTotal' | 'outTotal' | 'lastTime'

interface ActivityCounterpartiesPanelProps {
  counterparties: CounterpartySummary[]
  nativeSymbol: string
  selectedCounterparty: string | null
  myAddressLabels: Map<string, string>
  trackedAddressSet: Set<string>
  onSelectCounterparty: (address: string | null) => void
  onAddToWatchlist: (address: string) => void
  onCopyAddress: (address: string) => void
}

const formatTimeShort = (sec: number): string =>
  sec > 0 ? new Date(sec * 1000).toISOString().slice(0, 10) : '—'

export const ActivityCounterpartiesPanel = ({
  counterparties,
  nativeSymbol,
  selectedCounterparty,
  myAddressLabels,
  trackedAddressSet,
  onSelectCounterparty,
  onAddToWatchlist,
  onCopyAddress,
}: ActivityCounterpartiesPanelProps): React.ReactElement => {
  const [selectedAddrs, setSelectedAddrs] = useState<Set<string>>(() => new Set())

  const columns = useMemo<ReadonlyArray<SortableColumnDef<CounterpartySummary, CpSortCol>>>(() => [
    { key: 'address', kind: 'address', defaultDirection: 'asc', getValue: (cp) => cp.address },
    { key: 'count', kind: 'number', defaultDirection: 'desc', getValue: (cp) => cp.txCount },
    { key: 'inTotal', kind: 'number', defaultDirection: 'desc', getValue: (cp) => cp.inTotal },
    { key: 'outTotal', kind: 'number', defaultDirection: 'desc', getValue: (cp) => cp.outTotal },
    { key: 'lastTime', kind: 'number', defaultDirection: 'desc', getValue: (cp) => cp.lastTimeSec },
  ], [])
  const { sortedRows, sort: activeSort, toggleSort } = useSortableTable({
    rows: counterparties,
    columns,
    defaultSort: { column: 'count', direction: 'desc' },
  })

  const allSelected = sortedRows.length > 0 && sortedRows.every((cp) => selectedAddrs.has(cp.address))
  const toggleSelectAll = (): void => {
    setSelectedAddrs(allSelected ? new Set() : new Set(sortedRows.map((cp) => cp.address)))
  }
  const toggleRow = (addr: string): void => {
    setSelectedAddrs((prev) => {
      const next = new Set(prev)
      if (next.has(addr)) next.delete(addr)
      else next.add(addr)
      return next
    })
  }
  const handleWatchSelected = (): void => {
    for (const addr of selectedAddrs) {
      if (!trackedAddressSet.has(addr.toLowerCase())) onAddToWatchlist(addr)
    }
    setSelectedAddrs(new Set())
  }

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-slate-900/70">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
          <Users className="w-4 h-4 text-sky-400" />
          <span>Counterparties ({counterparties.length} unique · Ranked by Total Value &amp; Count)</span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {sortedRows.length > 0 && (
            <button type="button" onClick={toggleSelectAll} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded text-[11px] font-mono bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">
              {allSelected ? 'Deselect all' : `Select all (${sortedRows.length})`}
            </button>
          )}
          {selectedAddrs.size > 0 && (
            <button type="button" onClick={handleWatchSelected} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded text-[11px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 cursor-pointer">
              <Eye className="w-3 h-3" /><span>Watch selected ({selectedAddrs.size})</span>
            </button>
          )}
          {selectedCounterparty && (
            <button type="button" onClick={() => onSelectCounterparty(null)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30 cursor-pointer">
              <Filter className="w-3 h-3" /><span>Filtered: {selectedCounterparty.slice(0, 10)}…</span><X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {counterparties.length === 0 ? (
        <div className="p-6 text-center text-xs font-mono text-slate-500">No counterparties found in loaded history.</div>
      ) : (
        <div className="max-h-72 overflow-auto">
          <table className="w-full min-w-[640px] md:min-w-0 text-left text-xs font-mono border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950 sticky top-0">
                <th className="py-2 px-3 w-8 bg-slate-950 sticky top-0">
                  <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} aria-label="Select all counterparties" className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" />
                </th>
                <SortableColumnHeader column="address" label="Counterparty Address (Click to filter)" activeSort={activeSort} onToggleSort={toggleSort} className="py-2 px-3 bg-slate-950 sticky top-0" />
                <SortableColumnHeader column="count" label="Count" align="right" activeSort={activeSort} onToggleSort={toggleSort} className="py-2 px-2 bg-slate-950 sticky top-0" />
                <SortableColumnHeader column="inTotal" label="In Total" align="right" activeSort={activeSort} onToggleSort={toggleSort} className="py-2 px-2 bg-slate-950 sticky top-0" />
                <SortableColumnHeader column="outTotal" label="Out Total" align="right" activeSort={activeSort} onToggleSort={toggleSort} className="py-2 px-2 bg-slate-950 sticky top-0" />
                <SortableColumnHeader column="lastTime" label="First / Last" activeSort={activeSort} onToggleSort={toggleSort} className="py-2 px-2 bg-slate-950 sticky top-0" />
                <th className="py-2 px-3 text-right bg-slate-950 sticky top-0">Watchlist</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {sortedRows.map((cp) => {
                const lower = cp.address.toLowerCase()
                const mineLabel = myAddressLabels.get(lower)
                const isTracked = trackedAddressSet.has(lower)
                const isSelected = selectedCounterparty?.toLowerCase() === lower
                const isChecked = selectedAddrs.has(cp.address)

                return (
                  <tr
                    key={cp.address}
                    className={`transition-colors ${isSelected ? 'bg-sky-950/50 hover:bg-sky-950/70' : isChecked ? 'bg-sky-950/25 hover:bg-sky-950/40' : mineLabel ? 'bg-emerald-950/20 hover:bg-emerald-950/35' : 'hover:bg-slate-900/60'}`}
                  >
                    <td className="py-2 px-3 w-8">
                      <input type="checkbox" checked={isChecked} onChange={() => toggleRow(cp.address)} aria-label={`Select counterparty ${cp.address}`} className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" />
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex items-start gap-1.5 flex-wrap">
                        <button type="button" onClick={() => onSelectCounterparty(isSelected ? null : cp.address)} className="text-left font-mono text-[11px] text-sky-300 hover:underline cursor-pointer leading-tight" title="Click to filter History table to this counterparty">
                          <span className="block">{cp.address.slice(0, 21)}</span><span className="block">{cp.address.slice(21)}</span>
                        </button>
                        <button type="button" onClick={() => onCopyAddress(cp.address)} title="Copy address" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer">
                          <Copy className="w-3 h-3" />
                        </button>
                        {mineLabel && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40">Mine · {mineLabel}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right text-slate-200 tabular-nums">{cp.txCount}</td>
                    <td className="py-2 px-2 text-right text-emerald-300 tabular-nums">+{cp.inTotal.toFixed(4)} {nativeSymbol}</td>
                    <td className="py-2 px-2 text-right text-rose-300 tabular-nums">-{cp.outTotal.toFixed(4)} {nativeSymbol}</td>
                    <td className="py-2 px-2 text-[11px] text-slate-400 whitespace-nowrap">{formatTimeShort(cp.firstTimeSec)} → {formatTimeShort(cp.lastTimeSec)}</td>
                    <td className="py-2 px-3 text-right">
                      <button type="button" disabled={isTracked} onClick={() => onAddToWatchlist(cp.address)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded text-[10px] font-sans font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 disabled:opacity-45 cursor-pointer whitespace-nowrap">
                        {isTracked ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : <Eye className="w-3 h-3 text-amber-400" />}
                        <span>{isTracked ? 'Watching' : 'Add to watchlist'}</span>
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

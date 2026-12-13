// components/vault/vanity-address-plan-toolbar.tsx — Search input, status filter tabs, and bulk row controls for Address Plan
'use client'

import React, { useState } from 'react'
import { ChevronsDownUp, ChevronsUpDown, Search, Trash2, X } from 'lucide-react'
import type { AddressPlanFilterCounts, AddressPlanRowStatusFilter } from '@/lib/vanity-plan'

export interface VanityAddressPlanToolbarProps {
  searchQuery: string
  onChangeSearchQuery: (q: string) => void
  statusFilter: AddressPlanRowStatusFilter
  onChangeStatusFilter: (next: AddressPlanRowStatusFilter) => void
  counts: AddressPlanFilterCounts
  expandedCount: number
  visibleCount: number
  disabled?: boolean
  onExpandVisible: () => void
  onCollapseAllRows: () => void
  onClearAllAddresses: () => void
}

export const VanityAddressPlanToolbar = ({
  searchQuery,
  onChangeSearchQuery,
  statusFilter,
  onChangeStatusFilter,
  counts,
  expandedCount,
  visibleCount,
  disabled = false,
  onExpandVisible,
  onCollapseAllRows,
  onClearAllAddresses,
}: VanityAddressPlanToolbarProps): React.ReactElement => {
  const [confirmClear, setConfirmClear] = useState<boolean>(false)

  const handleClearClick = (): void => {
    if (disabled) return
    if (counts.total >= 5 && !confirmClear) {
      setConfirmClear(true)
      return
    }
    setConfirmClear(false)
    onClearAllAddresses()
  }

  const filters: Array<{ id: AddressPlanRowStatusFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.total },
    { id: 'configured', label: 'Configured', count: counts.configured },
    { id: 'unassigned', label: 'Unassigned', count: counts.unassigned },
  ]

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
        <div className="relative w-full min-w-0 sm:flex-1 sm:max-w-[280px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Filter label or 0x..."
            aria-label="Filter picked addresses by label or hex"
            className="w-full min-h-[44px] sm:min-h-0 pl-8 pr-8 py-1 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearchQuery('')}
              aria-label="Clear address filter"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            </button>
          )}
        </div>

        <div role="group" aria-label="Filter picked addresses by status" className="inline-flex flex-wrap max-w-full items-center rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
          {filters.map((f) => {
            const active = statusFilter === f.id
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeStatusFilter(f.id)}
                className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {f.label} ({f.count})
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
        {expandedCount > 0 ? (
          <button
            type="button"
            onClick={onCollapseAllRows}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ChevronsDownUp className="w-3 h-3 text-sky-400" />
            <span>Collapse rows ({expandedCount})</span>
          </button>
        ) : (
          visibleCount > 0 && (
            <button
              type="button"
              onClick={onExpandVisible}
              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ChevronsUpDown className="w-3 h-3 text-slate-400" />
              <span>Expand page</span>
            </button>
          )
        )}

        {confirmClear ? (
          <span className="inline-flex flex-wrap items-center gap-1">
            <button
              type="button"
              disabled={disabled}
              onClick={handleClearClick}
              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900/60 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              Confirm clear ({counts.total})
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-1 rounded border border-slate-800 bg-slate-900 text-slate-400 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          </span>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={handleClearClick}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-rose-300 hover:border-rose-500/40 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear all</span>
          </button>
        )}
      </div>
    </div>
  )
}

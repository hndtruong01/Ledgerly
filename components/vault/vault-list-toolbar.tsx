// components/vault/vault-list-toolbar.tsx — Search, batch filter, sort, hide-zero toggle, refresh button, and pagination bar
'use client'

import { ChevronLeft, ChevronRight, Filter, RefreshCw } from 'lucide-react'
import type { BalanceSortField } from '@/components/vault/wallet-balance-types'

interface VaultListToolbarProps {
  visibleCount: number
  totalCount: number
  pageCount: number
  selectedCount: number
  maxRefreshBatch: number
  isRefreshingBatch: boolean
  searchQuery: string
  onSearchChange: (q: string) => void
  batchFilter: string
  batchTags: string[]
  onBatchFilterChange: (b: string) => void
  sortBy: BalanceSortField
  onSortChange: (s: BalanceSortField) => void
  hideZero: boolean
  onHideZeroChange: (h: boolean) => void
  onRefreshSelected: () => void
}

export const VaultListToolbar = ({
  visibleCount,
  totalCount,
  pageCount,
  selectedCount,
  maxRefreshBatch,
  isRefreshingBatch,
  searchQuery,
  onSearchChange,
  batchFilter,
  batchTags,
  onBatchFilterChange,
  sortBy,
  onSortChange,
  hideZero,
  onHideZeroChange,
  onRefreshSelected,
}: VaultListToolbarProps): React.ReactElement => {
  return (
    <div className="p-5 border-b border-slate-800 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Wallets & Multi-Asset Balances</h2>
          <p className="text-xs text-slate-400">
            Showing <span className="font-mono text-sky-400 tabular-nums">{visibleCount}</span> of{' '}
            <span className="font-mono tabular-nums">{totalCount}</span> saved & tracked addresses · Queue: 2 concurrent, 300ms spacing, 60s cache
          </p>
        </div>
        <button
          type="button"
          disabled={pageCount === 0 || isRefreshingBatch}
          onClick={onRefreshSelected}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingBatch ? 'animate-spin' : ''}`} />
          <span>
            {isRefreshingBatch
              ? 'Refreshing Queue...'
              : selectedCount > 0
                ? `Refresh Selected (${selectedCount}/${maxRefreshBatch})`
                : `Refresh Selected (Top ${Math.min(maxRefreshBatch, pageCount)})`}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search label, batch, or 0x..."
          className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
        />
        <select
          value={batchFilter}
          onChange={(e) => onBatchFilterChange(e.target.value)}
          className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200"
        >
          <option value="all">All Batches ({batchTags.length})</option>
          {batchTags.map((tag) => (<option key={tag} value={tag}>Batch: {tag}</option>))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as BalanceSortField)}
          className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200"
        >
          <option value="default">Sort: Default Order</option>
          <option value="eth_desc">Sort: ETH High → Low</option>
          <option value="eth_asc">Sort: ETH Low → High</option>
          <option value="usdt_desc">Sort: USDT High → Low</option>
          <option value="usdc_desc">Sort: USDC High → Low</option>
        </select>
        <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs text-slate-300 bg-slate-950 border border-slate-800 rounded-md cursor-pointer select-none">
          <input type="checkbox" checked={hideZero} onChange={(e) => onHideZeroChange(e.target.checked)} className="rounded border-slate-700 bg-slate-900 text-sky-400" />
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <span>Hide zero balances</span>
        </label>
      </div>
    </div>
  )
}

export const VaultListPagination = ({
  page,
  totalPages,
  pageSize,
  onPrev,
  onNext,
}: {
  page: number
  totalPages: number
  pageSize: number
  onPrev: () => void
  onNext: () => void
}): React.ReactElement => (
  <div className="flex items-center justify-between px-5 py-3 border-t border-slate-800 bg-slate-950/60 text-xs text-slate-400">
    <span>
      Page <span className="font-mono text-slate-200">{page}</span> of <span className="font-mono text-slate-200">{totalPages}</span> ({pageSize} rows/page)
    </span>
    <div className="flex items-center gap-2">
      <button type="button" disabled={page <= 1} onClick={onPrev} className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer">
        <ChevronLeft className="w-3.5 h-3.5" />
        <span>Prev</span>
      </button>
      <button type="button" disabled={page >= totalPages} onClick={onNext} className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer">
        <span>Next</span>
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
)

// components/vault/vault-list-filters-popover.tsx — Wallets table Filters popover (list, source, batch/run, chain, type, balance state, key location, date range, sort)
'use client'

import { RotateCcw } from 'lucide-react'
import type { ChainFilterOption } from '@/components/vault/vault-list-toolbar'
import type { BalanceFilterStatus, BalanceSortField, SecretStateFilter, WalletTypeFilter } from '@/components/vault/wallet-balance-types'
import { ALL_WALLETS_LIST_ID, getNamedLists } from '@/lib/named-lists'
import {
  DEFAULT_WALLET_TABLE_EXTRA_FILTERS, parseKeyLocationFilter, parseWalletSourceFilter,
  type WalletTableExtraFiltersState,
} from '@/lib/wallet-table-filters'

const parseWalletTypeFilter = (val: string): WalletTypeFilter => {
  if (val === 'seed' || val === 'key' || val === 'watch' || val === 'eoa' || val === 'contract' || val === 'btc-address' || val === 'unknown' || val === 'not-checked') return val
  return 'all'
}

const parseSecretStateFilter = (val: string): SecretStateFilter => {
  if (val === 'stored' || val === 'missing' || val === 'watch-only') return val
  return 'all'
}

const parseBalanceFilterStatus = (val: string): BalanceFilterStatus => {
  if (val === 'funded' || val === 'dust' || val === 'zero' || val === 'empty' || val === 'fresh' || val === 'stale' || val === 'active' || val === 'not-checked' || val === 'unchecked' || val === 'errors' || val === 'tracked') return val
  return 'all'
}

const parseBalanceSortField = (val: string): BalanceSortField => {
  switch (val) {
    case 'createdAt:desc': case 'createdAt:asc': case 'newest': case 'oldest': case 'default':
    case 'label:asc': case 'label:desc': case 'label': case 'address:asc': case 'address:desc':
    case 'balance:desc': case 'balance:asc': case 'balance': case 'eth_desc': case 'eth_asc':
    case 'chain:asc': case 'chain:desc': case 'batch:asc': case 'batch:desc':
    case 'secret:asc': case 'secret:desc': case 'usdt_desc': case 'usdc_desc':
      return val
    default:
      return 'createdAt:desc'
  }
}

export interface VaultListFiltersPopoverProps {
  activeFilterCount: number
  onResetFilters: () => void
  activeListId?: string
  onSelectList?: (listId: string) => void
  chainFilter: string
  chainOptions: ChainFilterOption[]
  onChainFilterChange: (chainId: string) => void
  typeFilter: WalletTypeFilter
  onTypeFilterChange: (t: WalletTypeFilter) => void
  secretStateFilter: SecretStateFilter
  onSecretStateFilterChange: (s: SecretStateFilter) => void
  batchFilter: string
  batchTags: string[]
  onBatchFilterChange: (b: string) => void
  runIdFilter?: string
  onRunIdFilterChange?: (r: string) => void
  statusFilter: BalanceFilterStatus
  onStatusFilterChange: (f: BalanceFilterStatus) => void
  sortBy: BalanceSortField
  onSortChange: (s: BalanceSortField) => void
  extraFilters?: WalletTableExtraFiltersState
  onExtraFiltersChange?: (next: WalletTableExtraFiltersState) => void
}

export const VaultListFiltersPopover = ({
  activeFilterCount, onResetFilters, activeListId = ALL_WALLETS_LIST_ID, onSelectList,
  chainFilter, chainOptions, onChainFilterChange, typeFilter, onTypeFilterChange,
  secretStateFilter, onSecretStateFilterChange, batchFilter, batchTags, onBatchFilterChange,
  runIdFilter = '', onRunIdFilterChange, statusFilter, onStatusFilterChange,
  sortBy, onSortChange, extraFilters = DEFAULT_WALLET_TABLE_EXTRA_FILTERS, onExtraFiltersChange,
}: VaultListFiltersPopoverProps): React.ReactElement => {
  const namedLists = getNamedLists()

  return (
    <div className="wallets-popover-enter fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:left-0 sm:top-auto sm:mt-2 w-auto sm:w-[440px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px))] sm:max-h-[82vh] overflow-y-auto z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3.5 sm:p-4 space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <span className="text-xs font-semibold text-slate-100">Filter &amp; Sort Wallets</span>
        {activeFilterCount > 0 && (
          <button type="button" onClick={onResetFilters} className="wallets-btn-press inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2 sm:px-0 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer">
            <RotateCcw className="w-3 h-3" /><span>Reset ({activeFilterCount})</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">List</span>
          <select value={activeListId} onChange={(e) => onSelectList?.(e.target.value)} aria-label="Filter by list" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value={ALL_WALLETS_LIST_ID}>All Wallets</option>
            {namedLists.map((l) => (<option key={l.id} value={l.id}>{l.name}</option>))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Source</span>
          <select value={extraFilters.sourceFilter} onChange={(e) => onExtraFiltersChange?.({ ...extraFilters, sourceFilter: parseWalletSourceFilter(e.target.value) })} aria-label="Filter by source" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="all">All Sources</option>
            <option value="vanity">Vanity</option><option value="wordlist">Wordlist</option>
            <option value="import">Import</option><option value="recover">Recover</option>
            <option value="migration">Migration</option><option value="derive">Derive</option>
            <option value="manual">Manual</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Group / Batch</span>
          <select value={batchFilter} onChange={(e) => onBatchFilterChange(e.target.value)} aria-label="Filter by group or batch" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="all">All groups ({batchTags.length})</option>
            {batchTags.map((tag) => (<option key={tag} value={tag}>{tag}</option>))}
            <option value="ungrouped">Ungrouped</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Run or Batch ID</span>
          <input type="text" value={runIdFilter} onChange={(e) => onRunIdFilterChange?.(e.target.value)} placeholder="e.g. wl-run-... or batch-..." aria-label="Filter by run or batch ID" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Chain</span>
          <select value={chainFilter} onChange={(e) => onChainFilterChange(e.target.value)} aria-label="Filter by chain" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="all">All Chains</option>
            {chainOptions.map((c) => (<option key={c.id} value={c.id}>{c.label}</option>))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Type</span>
          <select value={typeFilter} onChange={(e) => onTypeFilterChange(parseWalletTypeFilter(e.target.value))} aria-label="Filter by wallet or address type" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="all">All Types</option>
            <option value="eoa">EOA only</option><option value="contract">Contract only</option>
            <option value="btc-address">Address (BTC)</option><option value="not-checked">Type not checked</option><option value="unknown">Unknown</option>
            <option value="seed">Wallet: Seed</option><option value="key">Wallet: Key / WIF</option><option value="watch">Wallet: Watch</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Balance State</span>
          <select value={statusFilter} onChange={(e) => onStatusFilterChange(parseBalanceFilterStatus(e.target.value))} aria-label="Filter by balance or activity status" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="all">All Wallets</option>
            <option value="not-checked">State: Not checked</option><option value="fresh">State: Fresh</option><option value="stale">State: Stale</option><option value="errors">State: Error</option>
            <option value="empty">Value: Empty</option><option value="dust">Value: Dust</option><option value="funded">Value: Funded</option>
            <option value="active">Activity: Active</option><option value="tracked">Tracked (Watchlist)</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Key Location</span>
          <select value={extraFilters.keyLocationFilter !== 'all' ? extraFilters.keyLocationFilter : secretStateFilter === 'watch-only' || secretStateFilter === 'missing' ? secretStateFilter : 'all'} onChange={(e) => { const v = e.target.value; onExtraFiltersChange?.({ ...extraFilters, keyLocationFilter: parseKeyLocationFilter(v) }); onSecretStateFilterChange(parseSecretStateFilter(v === 'watch-only' || v === 'missing' ? v : 'all')) }} aria-label="Filter by key location" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="all">All Key Locations</option>
            <option value="sheet">Google Sheet</option><option value="mongodb">MongoDB Vault</option>
            <option value="local">Local Device Only</option><option value="watch-only">Watch-only</option><option value="missing">Missing Key</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Created From</span>
          <input type="date" value={extraFilters.dateFrom} onChange={(e) => onExtraFiltersChange?.({ ...extraFilters, dateFrom: e.target.value })} aria-label="Created from date" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Created To</span>
          <input type="date" value={extraFilters.dateTo} onChange={(e) => onExtraFiltersChange?.({ ...extraFilters, dateTo: e.target.value })} aria-label="Created to date" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
        </label>

        <label className="space-y-1 sm:col-span-2">
          <span className="text-[11px] text-slate-400 block">Sort</span>
          <select value={sortBy} onChange={(e) => onSortChange(parseBalanceSortField(e.target.value))} aria-label="Sort wallets" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="createdAt:desc">Created (Newest First)</option><option value="createdAt:asc">Created (Oldest First)</option>
            <option value="newest">Newest (Legacy)</option><option value="oldest">Oldest (Legacy)</option>
            <option value="label:asc">Label (A → Z)</option><option value="label:desc">Label (Z → A)</option>
            <option value="address:asc">Address (Hex Asc)</option><option value="address:desc">Address (Hex Desc)</option>
            <option value="balance:desc">Balance High → Low</option><option value="balance:asc">Balance Low → High</option>
            <option value="chain:asc">Chain (A → Z)</option><option value="batch:asc">Batch (A → Z)</option>
            <option value="secret:asc">Secret State</option><option value="usdt_desc">USDT High → Low</option><option value="usdc_desc">USDC High → Low</option>
          </select>
        </label>
      </div>
    </div>
  )
}

// components/vault/vault-list-toolbar.tsx — Consolidated My Wallets toolbar: search, Filters popover, Add/Actions menus, Add to list bulk action, Select all matching, and Check selected
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckSquare, ChevronDown, ChevronLeft, ChevronRight, CloudUpload, Eye, FileSpreadsheet, KeyRound, Layers, MoreHorizontal, Plus, RefreshCw, RotateCcw, SlidersHorizontal, Sparkles, Trash2, XCircle } from 'lucide-react'
import { Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { CopyLinkButton } from '@/components/ui/url-state-bar'
import { AddToListDropdown } from '@/components/vault/named-lists-selector'
import type { BalanceFilterStatus, BalanceSortField, SecretStateFilter, WalletTypeFilter } from '@/components/vault/wallet-balance-types'
import type { ManagedCheckProgress } from '@/lib/addresses/paged-check-runner'

export interface ChainFilterOption { id: string; label: string }

interface VaultListToolbarProps {
  visibleCount: number; totalCount: number; selectedCount: number; allMatchingSelected?: boolean
  includeTokens: boolean; onToggleIncludeTokens: (checked: boolean) => void
  searchQuery: string; onSearchChange: (q: string) => void
  chainFilter: string; chainOptions: ChainFilterOption[]; onChainFilterChange: (chainId: string) => void
  typeFilter: WalletTypeFilter; onTypeFilterChange: (t: WalletTypeFilter) => void
  secretStateFilter: SecretStateFilter; onSecretStateFilterChange: (s: SecretStateFilter) => void
  batchFilter: string; batchTags: string[]; onBatchFilterChange: (b: string) => void
  statusFilter: BalanceFilterStatus; onStatusFilterChange: (f: BalanceFilterStatus) => void
  sortBy: BalanceSortField; onSortChange: (s: BalanceSortField) => void
  shareUrl?: string; isCheckingPageTypes?: boolean; onCheckPageTypes?: () => void
  onSelectAllMatching: () => void; onSelectBatch: () => void; onClearSelection: () => void
  onCheckSelected?: () => void; onCancelCheckSelected?: () => void
  isCheckingSelected?: boolean; checkSelectedProgress?: ManagedCheckProgress | null; hourlyQuotaLeft?: number
  onAddSelectedToList?: (listId: string) => void
  onExportScope?: () => void
  onOpenDeleteSelected: () => void; onOpenAddAddress: () => void
  onOpenImportKey: () => void; onOpenImportWif: () => void; onOpenUploadSecrets?: () => void
  onOpenGenerateNew?: () => void; onOpenImportSeed?: () => void; onOpenBulkImport?: () => void
}

const parseWalletTypeFilter = (val: string): WalletTypeFilter => {
  if (val === 'seed' || val === 'key' || val === 'watch' || val === 'eoa' || val === 'contract' || val === 'btc-address' || val === 'unknown') return val
  return 'all'
}

const parseSecretStateFilter = (val: string): SecretStateFilter => {
  if (val === 'stored' || val === 'missing' || val === 'watch-only') return val
  return 'all'
}

const parseBalanceFilterStatus = (val: string): BalanceFilterStatus => {
  if (val === 'funded' || val === 'zero' || val === 'empty' || val === 'fresh' || val === 'active' || val === 'not-checked' || val === 'unchecked' || val === 'errors' || val === 'tracked') return val
  return 'all'
}

const parseBalanceSortField = (val: string): BalanceSortField => {
  switch (val) {
    case 'createdAt:desc': case 'createdAt:asc': case 'newest': case 'oldest': case 'default':
    case 'label:asc': case 'label:desc': case 'label':
    case 'address:asc': case 'address:desc':
    case 'balance:desc': case 'balance:asc': case 'balance': case 'eth_desc': case 'eth_asc':
    case 'chain:asc': case 'chain:desc': case 'batch:asc': case 'batch:desc':
    case 'secret:asc': case 'secret:desc': case 'usdt_desc': case 'usdc_desc':
      return val
    default:
      return 'createdAt:desc'
  }
}

export const VaultListToolbar = ({
  visibleCount, totalCount, selectedCount, allMatchingSelected = false, includeTokens, onToggleIncludeTokens, searchQuery, onSearchChange,
  chainFilter, chainOptions, onChainFilterChange, typeFilter, onTypeFilterChange,
  secretStateFilter, onSecretStateFilterChange, batchFilter, batchTags, onBatchFilterChange,
  statusFilter, onStatusFilterChange, sortBy, onSortChange, shareUrl, isCheckingPageTypes = false, onCheckPageTypes,
  onSelectAllMatching, onSelectBatch, onClearSelection, onCheckSelected, onCancelCheckSelected,
  isCheckingSelected = false, checkSelectedProgress = null, hourlyQuotaLeft, onAddSelectedToList, onExportScope, onOpenDeleteSelected,
  onOpenAddAddress, onOpenImportKey, onOpenImportWif, onOpenUploadSecrets,
  onOpenGenerateNew, onOpenImportSeed, onOpenBulkImport,
}: VaultListToolbarProps): React.ReactElement => {
  const [openMenu, setOpenMenu] = useState<'add' | 'overflow' | 'filters' | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const targetBatchLabel = batchFilter !== 'all' ? batchFilter : batchTags[0] ?? null
  const isBitcoinOnlyFilter = chainFilter === 'bitcoin'

  useEffect(() => {
    if (!openMenu) return
    const handleOutside = (e: MouseEvent): void => {
      if (containerRef.current && e.target instanceof Node && !containerRef.current.contains(e.target)) setOpenMenu(null)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [openMenu])

  const activeFilterCount = useMemo(() => {
    let count = 0
    if (chainFilter !== 'all') count += 1
    if (typeFilter !== 'all') count += 1
    if (secretStateFilter !== 'all') count += 1
    if (batchFilter !== 'all') count += 1
    if (statusFilter !== 'all') count += 1
    if (sortBy !== 'newest' && sortBy !== 'default' && sortBy !== 'createdAt:desc') count += 1
    return count
  }, [chainFilter, typeFilter, secretStateFilter, batchFilter, statusFilter, sortBy])

  const handleResetFilters = (): void => {
    onChainFilterChange('all'); onTypeFilterChange('all'); onSecretStateFilterChange('all')
    onBatchFilterChange('all'); onStatusFilterChange('all'); onSortChange('createdAt:desc')
  }

  return (
    <div ref={containerRef} className="p-3.5 sm:p-5 border-b border-slate-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-100">Wallets &amp; Multi-Asset Balances</h2>
          <p className="text-xs text-slate-400">
            Showing <span className="font-mono text-sky-400 tabular-nums">{visibleCount}</span> of{' '}
            <span className="font-mono tabular-nums">{totalCount}</span> addresses · Metadata syncs to MongoDB; Secret on this device only
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            type="search" value={searchQuery} onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search label, batch, 0x or bc1..."
            className="w-full sm:w-64 px-3 py-2 sm:py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
          />

          <div className="relative">
            <button
              type="button" onClick={() => setOpenMenu((m) => (m === 'filters' ? null : 'filters'))}
              className={`wallets-btn-press inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                activeFilterCount > 0 ? 'bg-sky-950/70 text-sky-200 border-sky-500/50' : 'bg-slate-950 text-slate-200 border-slate-800 hover:bg-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              <span>Filters</span>
              {activeFilterCount > 0 && <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold rounded bg-sky-400 text-slate-950 tabular-nums">{activeFilterCount}</span>}
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {openMenu === 'filters' && (
              <div className="wallets-popover-enter fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 w-auto sm:w-96 max-h-[80vh] overflow-y-auto z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-4 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <span className="text-xs font-semibold text-slate-100">Filter &amp; Sort Wallets</span>
                  {activeFilterCount > 0 && (
                    <button type="button" onClick={handleResetFilters} className="wallets-btn-press inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer">
                      <RotateCcw className="w-3 h-3" /><span>Reset ({activeFilterCount})</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Chain</span>
                    <select value={chainFilter} onChange={(e) => onChainFilterChange(e.target.value)} aria-label="Filter by chain" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
                      <option value="all">All Chains</option>
                      {chainOptions.map((c) => (<option key={c.id} value={c.id}>{c.label}</option>))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Type</span>
                    <select value={typeFilter} onChange={(e) => onTypeFilterChange(parseWalletTypeFilter(e.target.value))} aria-label="Filter by wallet or address type" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
                      <option value="all">All Types</option>
                      <option value="eoa">EOA only</option><option value="contract">Contract only</option>
                      <option value="btc-address">Address (BTC)</option><option value="unknown">Unknown</option>
                      <option value="seed">Wallet: Seed</option><option value="key">Wallet: Key / WIF</option><option value="watch">Wallet: Watch</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Secret state</span>
                    <select value={secretStateFilter} onChange={(e) => onSecretStateFilterChange(parseSecretStateFilter(e.target.value))} aria-label="Filter by secret state" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
                      <option value="all">All States</option>
                      <option value="stored">Stored on this device</option><option value="missing">Missing</option><option value="watch-only">Watch-only</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Group / Batch</span>
                    <select value={batchFilter} onChange={(e) => onBatchFilterChange(e.target.value)} aria-label="Filter by group or batch" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
                      <option value="all">All groups ({batchTags.length})</option>
                      {batchTags.map((tag) => (<option key={tag} value={tag}>{tag}</option>))}
                      <option value="ungrouped">Ungrouped</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Balance &amp; Activity</span>
                    <select value={statusFilter} onChange={(e) => onStatusFilterChange(parseBalanceFilterStatus(e.target.value))} aria-label="Filter by balance or activity status" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
                      <option value="all">All Balances</option>
                      <option value="funded">Funded</option><option value="zero">Zero</option><option value="empty">Empty</option>
                      <option value="fresh">Fresh (0 bal, 0 nonce)</option><option value="active">Active (has history/funds)</option>
                      <option value="not-checked">Not checked</option><option value="unchecked">Unchecked</option><option value="errors">Errors</option><option value="tracked">Tracked (Watchlist)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Sort</span>
                    <select value={sortBy} onChange={(e) => onSortChange(parseBalanceSortField(e.target.value))} aria-label="Sort wallets" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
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
            )}
          </div>

          <Eip8117ToggleButton compact />
          {shareUrl && <CopyLinkButton shareUrl={shareUrl} label="Copy link" />}

          <div className="relative">
            <button type="button" onClick={() => setOpenMenu((m) => (m === 'add' ? null : 'add'))} className="wallets-btn-press inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer">
              <Plus className="w-3.5 h-3.5" /><span>Add</span><ChevronDown className="w-3 h-3" />
            </button>
            {openMenu === 'add' && (
              <div className="wallets-popover-enter absolute right-0 mt-2 w-56 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl py-1.5 text-xs">
                <button type="button" onClick={() => { setOpenMenu(null); onOpenGenerateNew?.() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"><Sparkles className="w-3.5 h-3.5 text-sky-400" /><span>Generate new</span></button>
                <button type="button" onClick={() => { setOpenMenu(null); onOpenImportSeed?.() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"><KeyRound className="w-3.5 h-3.5 text-emerald-400" /><span>Import seed</span></button>
                <button type="button" onClick={() => { setOpenMenu(null); onOpenImportWif() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"><KeyRound className="w-3.5 h-3.5 text-amber-400" /><span>Import WIF</span></button>
                <button type="button" onClick={() => { setOpenMenu(null); onOpenImportKey() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"><KeyRound className="w-3.5 h-3.5 text-violet-400" /><span>Import private key</span></button>
                <button type="button" onClick={() => { setOpenMenu(null); onOpenAddAddress() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"><Eye className="w-3.5 h-3.5 text-sky-400" /><span>Add watch address</span></button>
                <button type="button" onClick={() => { setOpenMenu(null); (onOpenBulkImport ?? onOpenAddAddress)() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5 text-indigo-400" /><span>Bulk import</span></button>
              </div>
            )}
          </div>

          <div className="relative">
            <button type="button" onClick={() => setOpenMenu((m) => (m === 'overflow' ? null : 'overflow'))} aria-label="More actions" className="wallets-btn-press inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-md cursor-pointer">
              <MoreHorizontal className="w-4 h-4 text-slate-300" /><span className="hidden sm:inline">Actions</span>
            </button>
            {openMenu === 'overflow' && (
              <div className="wallets-popover-enter absolute right-0 mt-2 w-64 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl py-1.5 text-xs divide-y divide-slate-800">
                <div className="py-1">
                  {!isBitcoinOnlyFilter && (
                    <label className="px-3.5 py-2 flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer select-none">
                      <input type="checkbox" checked={includeTokens} onChange={(e) => onToggleIncludeTokens(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
                      <span>Include tokens (EVM Multicall3)</span>
                    </label>
                  )}
                  <button type="button" disabled={visibleCount === 0} onClick={() => { setOpenMenu(null); onSelectAllMatching() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><CheckSquare className="w-3.5 h-3.5 text-sky-400" /><span>Select all ({visibleCount} matching current filters)</span></button>
                  {onCheckSelected && <button type="button" disabled={selectedCount === 0 || isCheckingSelected} onClick={() => { setOpenMenu(null); onCheckSelected() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-sky-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isCheckingSelected ? 'animate-spin' : ''}`} /><span>Check selected ({selectedCount} · batches of 50)</span></button>}
                  <button type="button" disabled={!targetBatchLabel && visibleCount === 0} onClick={() => { setOpenMenu(null); onSelectBatch() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Layers className="w-3.5 h-3.5 text-sky-400" /><span>Select group{batchFilter !== 'all' ? ` (${batchFilter})` : ''}</span></button>
                  {onExportScope && <button type="button" disabled={visibleCount === 0} onClick={() => { setOpenMenu(null); onExportScope() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" /><span>Export {selectedCount > 0 ? `selected (${selectedCount})` : batchFilter !== 'all' ? `group (${batchFilter})` : 'all'}</span></button>}
                  {onCheckPageTypes && <button type="button" disabled={isCheckingPageTypes || visibleCount === 0} onClick={() => { setOpenMenu(null); onCheckPageTypes() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isCheckingPageTypes ? 'animate-spin' : ''}`} /><span>{isCheckingPageTypes ? 'Checking types…' : 'Check page types (max 50)'}</span></button>}
                </div>
                <div className="py-1">
                  {onOpenUploadSecrets && <button type="button" onClick={() => { setOpenMenu(null); onOpenUploadSecrets() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-emerald-300 hover:bg-slate-800 cursor-pointer"><CloudUpload className="w-3.5 h-3.5 text-emerald-400" /><span>Upload local secrets</span></button>}
                  <button type="button" disabled={selectedCount === 0} onClick={() => { setOpenMenu(null); onOpenDeleteSelected() }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-rose-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Trash2 className="w-3.5 h-3.5 text-rose-400" /><span>Delete selected ({selectedCount})</span></button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {visibleCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-800 bg-slate-950/80 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-300 font-mono tabular-nums"><CheckSquare className="w-3.5 h-3.5 text-sky-400" /><span>{selectedCount} selected</span></span>
            <label className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allMatchingSelected}
                onChange={() => (allMatchingSelected ? onClearSelection() : onSelectAllMatching())}
                aria-label={`Select all (${visibleCount} matching current filters)`}
                className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
              />
              <button type="button" onClick={() => (allMatchingSelected ? onClearSelection() : onSelectAllMatching())} className="underline underline-offset-2 cursor-pointer">
                Select all ({visibleCount} matching current filters)
              </button>
            </label>
            {selectedCount > 0 && <button type="button" onClick={onClearSelection} className="text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer">Clear selection</button>}
            {hourlyQuotaLeft !== undefined && (
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                Quota remaining: <strong className={hourlyQuotaLeft > 0 ? 'text-sky-300' : 'text-rose-400'}>{hourlyQuotaLeft}/60</strong>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onAddSelectedToList && (
              <AddToListDropdown disabled={selectedCount === 0} onAddToList={onAddSelectedToList} />
            )}
            {isCheckingSelected && checkSelectedProgress && (
              <span className="px-2 py-0.5 rounded bg-slate-900 border border-sky-500/40 font-mono text-[11px] text-sky-200 tabular-nums">
                {checkSelectedProgress.progressLine} (Batch {checkSelectedProgress.currentBatch}/{checkSelectedProgress.totalBatches})
              </span>
            )}
            {onCheckSelected && (
              <button type="button" disabled={selectedCount === 0 || isCheckingSelected} onClick={onCheckSelected} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-950/80 border border-sky-500/40 text-sky-200 hover:bg-sky-900/70 disabled:opacity-40 font-medium cursor-pointer">
                <RefreshCw className={`w-3 h-3 ${isCheckingSelected ? 'animate-spin' : ''}`} />
                <span>{isCheckingSelected && checkSelectedProgress ? checkSelectedProgress.progressLine : `Check selected (${selectedCount})`}</span>
              </button>
            )}
            {isCheckingSelected && onCancelCheckSelected && (
              <button type="button" onClick={onCancelCheckSelected} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-950/80 border border-rose-500/50 text-rose-200 hover:bg-rose-900/70 font-medium cursor-pointer">
                <XCircle className="w-3 h-3" /><span>Cancel</span>
              </button>
            )}
            {onExportScope && <button type="button" onClick={onExportScope} className="px-2.5 py-1 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/70 font-medium cursor-pointer">Export ({selectedCount > 0 ? selectedCount : visibleCount})</button>}
            <button type="button" disabled={selectedCount === 0} onClick={onOpenDeleteSelected} className="px-2.5 py-1 rounded bg-rose-950/80 border border-rose-500/40 text-rose-200 hover:bg-rose-900/70 disabled:opacity-40 font-medium cursor-pointer">Delete ({selectedCount})</button>
          </div>
        </div>
      )}
    </div>
  )
}

export const VaultListPagination = ({ page, totalPages, pageSize, onPrev, onNext }: { page: number; totalPages: number; pageSize: number; onPrev: () => void; onNext: () => void }): React.ReactElement => (
  <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-800 bg-slate-950/60 text-xs text-slate-400">
    <span>Page <span className="font-mono text-slate-200">{page}</span> of <span className="font-mono text-slate-200">{totalPages}</span> ({pageSize}/page)</span>
    <div className="flex items-center gap-2">
      <button type="button" disabled={page <= 1} onClick={onPrev} className="wallets-btn-press inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span></button>
      <button type="button" disabled={page >= totalPages} onClick={onNext} className="wallets-btn-press inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><span>Next</span><ChevronRight className="w-3.5 h-3.5" /></button>
    </div>
  </div>
)

// components/vault/vault-list-toolbar.tsx — Consolidated My Wallets toolbar: search, Filters popover, Add/Actions menus, Add/Move to list bulk actions, Select all matching, and Check selected
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckSquare, ChevronDown, ChevronLeft, ChevronRight, CloudUpload, Eye, FileSpreadsheet, KeyRound, Layers, MoreHorizontal, Plus, RefreshCw, SlidersHorizontal, Sparkles, Trash2, XCircle } from 'lucide-react'
import { Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { CopyLinkButton } from '@/components/ui/url-state-bar'
import { AddToListDropdown, MoveToListDropdown } from '@/components/vault/named-lists-selector'
import { VaultListFiltersPopover } from '@/components/vault/vault-list-filters-popover'
import type { BalanceFilterStatus, BalanceSortField, SecretStateFilter, WalletTypeFilter } from '@/components/vault/wallet-balance-types'
import type { ManagedCheckProgress } from '@/lib/addresses/paged-check-runner'
import { ALL_WALLETS_LIST_ID } from '@/lib/named-lists'
import { DEFAULT_WALLET_TABLE_EXTRA_FILTERS, type WalletTableExtraFiltersState } from '@/lib/wallet-table-filters'

export interface ChainFilterOption { id: string; label: string }

interface VaultListToolbarProps {
  visibleCount: number; totalCount: number; selectedCount: number; allMatchingSelected?: boolean
  includeTokens: boolean; onToggleIncludeTokens: (checked: boolean) => void
  searchQuery: string; onSearchChange: (q: string) => void
  activeListId?: string; onSelectList?: (listId: string) => void
  chainFilter: string; chainOptions: ChainFilterOption[]; onChainFilterChange: (chainId: string) => void
  typeFilter: WalletTypeFilter; onTypeFilterChange: (t: WalletTypeFilter) => void
  secretStateFilter: SecretStateFilter; onSecretStateFilterChange: (s: SecretStateFilter) => void
  batchFilter: string; batchTags: string[]; onBatchFilterChange: (b: string) => void
  runIdFilter?: string; onRunIdFilterChange?: (r: string) => void
  statusFilter: BalanceFilterStatus; onStatusFilterChange: (f: BalanceFilterStatus) => void
  extraFilters?: WalletTableExtraFiltersState; onExtraFiltersChange?: (next: WalletTableExtraFiltersState) => void
  sortBy: BalanceSortField; onSortChange: (s: BalanceSortField) => void
  shareUrl?: string; isCheckingPageTypes?: boolean; onCheckPageTypes?: () => void
  onSelectAllMatching: () => void; onSelectBatch: () => void; onClearSelection: () => void
  onCheckSelected?: () => void; onCancelCheckSelected?: () => void
  isCheckingSelected?: boolean; checkSelectedProgress?: ManagedCheckProgress | null; hourlyQuotaLeft?: number
  onAddSelectedToList?: (listId: string) => void
  onMoveSelectedToList?: (listId: string) => void
  onExportScope?: () => void
  onOpenDeleteSelected: () => void; onOpenAddAddress: () => void
  onOpenImportKey: () => void; onOpenImportWif: () => void; onOpenUploadSecrets?: () => void
  onOpenGenerateNew?: () => void; onOpenImportSeed?: () => void; onOpenBulkImport?: () => void
}

export const VaultListToolbar = ({
  visibleCount, totalCount, selectedCount, allMatchingSelected = false, includeTokens, onToggleIncludeTokens, searchQuery, onSearchChange,
  activeListId = ALL_WALLETS_LIST_ID, onSelectList, chainFilter, chainOptions, onChainFilterChange, typeFilter, onTypeFilterChange,
  secretStateFilter, onSecretStateFilterChange, batchFilter, batchTags, onBatchFilterChange,
  runIdFilter = '', onRunIdFilterChange, statusFilter, onStatusFilterChange,
  extraFilters = DEFAULT_WALLET_TABLE_EXTRA_FILTERS, onExtraFiltersChange,
  sortBy, onSortChange, shareUrl, isCheckingPageTypes = false, onCheckPageTypes,
  onSelectAllMatching, onSelectBatch, onClearSelection, onCheckSelected, onCancelCheckSelected,
  isCheckingSelected = false, checkSelectedProgress = null, onAddSelectedToList, onMoveSelectedToList, onExportScope, onOpenDeleteSelected,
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
    if (activeListId !== ALL_WALLETS_LIST_ID) count += 1
    if (chainFilter !== 'all') count += 1
    if (typeFilter !== 'all') count += 1
    if (secretStateFilter !== 'all' || extraFilters.keyLocationFilter !== 'all') count += 1
    if (batchFilter !== 'all') count += 1
    if (runIdFilter.trim().length > 0) count += 1
    if (statusFilter !== 'all') count += 1
    if (extraFilters.sourceFilter !== 'all') count += 1
    if (extraFilters.dateFrom.trim() || extraFilters.dateTo.trim()) count += 1
    if (sortBy !== 'newest' && sortBy !== 'default' && sortBy !== 'createdAt:desc') count += 1
    return count
  }, [activeListId, chainFilter, typeFilter, secretStateFilter, batchFilter, runIdFilter, statusFilter, extraFilters, sortBy])

  const handleResetFilters = (): void => {
    onSelectList?.(ALL_WALLETS_LIST_ID); onChainFilterChange('all'); onTypeFilterChange('all'); onSecretStateFilterChange('all')
    onBatchFilterChange('all'); onRunIdFilterChange?.(''); onStatusFilterChange('all')
    onExtraFiltersChange?.(DEFAULT_WALLET_TABLE_EXTRA_FILTERS); onSortChange('createdAt:desc')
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
              <VaultListFiltersPopover
                activeFilterCount={activeFilterCount} onResetFilters={handleResetFilters}
                activeListId={activeListId} onSelectList={onSelectList}
                chainFilter={chainFilter} chainOptions={chainOptions} onChainFilterChange={onChainFilterChange}
                typeFilter={typeFilter} onTypeFilterChange={onTypeFilterChange}
                secretStateFilter={secretStateFilter} onSecretStateFilterChange={onSecretStateFilterChange}
                batchFilter={batchFilter} batchTags={batchTags} onBatchFilterChange={onBatchFilterChange}
                runIdFilter={runIdFilter} onRunIdFilterChange={onRunIdFilterChange}
                statusFilter={statusFilter} onStatusFilterChange={onStatusFilterChange}
                sortBy={sortBy} onSortChange={onSortChange}
                extraFilters={extraFilters} onExtraFiltersChange={onExtraFiltersChange}
              />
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
              <input type="checkbox" checked={allMatchingSelected} onChange={() => (allMatchingSelected ? onClearSelection() : onSelectAllMatching())} aria-label={`Select all (${visibleCount} matching current filters)`} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
              <button type="button" onClick={() => (allMatchingSelected ? onClearSelection() : onSelectAllMatching())} className="underline underline-offset-2 cursor-pointer">Select all ({visibleCount} matching current filters)</button>
            </label>
            {selectedCount > 0 && <button type="button" onClick={onClearSelection} className="text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer">Clear selection</button>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onAddSelectedToList && <AddToListDropdown disabled={selectedCount === 0} onAddToList={onAddSelectedToList} />}
            {onMoveSelectedToList && <MoveToListDropdown disabled={selectedCount === 0} onMoveToList={onMoveSelectedToList} />}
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

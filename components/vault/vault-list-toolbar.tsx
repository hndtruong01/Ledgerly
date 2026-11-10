// components/vault/vault-list-toolbar.tsx — Consolidated My Wallets toolbar: search, Filters popover, Add/Actions menus, and toolbar controls
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { CopyLinkButton } from '@/components/ui/url-state-bar'
import { VaultListActionsMenu } from '@/components/vault/vault-list-actions-menu'
import { VaultListAddMenu } from '@/components/vault/vault-list-add-menu'
import { VaultListFiltersPopover } from '@/components/vault/vault-list-filters-popover'
import { VaultListPagination, type VaultListPaginationProps } from '@/components/vault/vault-list-pagination'
import { VaultListSelectionBar } from '@/components/vault/vault-list-selection-bar'
import type { BalanceFilterStatus, BalanceSortField, SecretStateFilter, WalletTypeFilter } from '@/components/vault/wallet-balance-types'
import type { ManagedCheckProgress } from '@/lib/addresses/paged-check-runner'
import { ALL_WALLETS_LIST_ID } from '@/lib/named-lists'
import { DEFAULT_WALLET_TABLE_EXTRA_FILTERS, type WalletTableExtraFiltersState } from '@/lib/wallet-table-filters'

export { VaultListPagination, type VaultListPaginationProps }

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

          <VaultListAddMenu
            isOpen={openMenu === 'add'}
            onToggle={() => setOpenMenu((m) => (m === 'add' ? null : 'add'))}
            onClose={() => setOpenMenu(null)}
            onOpenGenerateNew={onOpenGenerateNew}
            onOpenImportSeed={onOpenImportSeed}
            onOpenImportWif={onOpenImportWif}
            onOpenImportKey={onOpenImportKey}
            onOpenAddAddress={onOpenAddAddress}
            onOpenBulkImport={onOpenBulkImport}
          />

          <VaultListActionsMenu
            isOpen={openMenu === 'overflow'}
            onToggle={() => setOpenMenu((m) => (m === 'overflow' ? null : 'overflow'))}
            onClose={() => setOpenMenu(null)}
            isBitcoinOnlyFilter={isBitcoinOnlyFilter}
            includeTokens={includeTokens}
            onToggleIncludeTokens={onToggleIncludeTokens}
            visibleCount={visibleCount}
            selectedCount={selectedCount}
            isCheckingSelected={isCheckingSelected}
            targetBatchLabel={targetBatchLabel}
            batchFilter={batchFilter}
            isCheckingPageTypes={isCheckingPageTypes}
            onSelectAllMatching={onSelectAllMatching}
            onCheckSelected={onCheckSelected}
            onSelectBatch={onSelectBatch}
            onExportScope={onExportScope}
            onCheckPageTypes={onCheckPageTypes}
            onOpenUploadSecrets={onOpenUploadSecrets}
            onOpenDeleteSelected={onOpenDeleteSelected}
          />
        </div>
      </div>

      {visibleCount > 0 && (
        <VaultListSelectionBar
          visibleCount={visibleCount}
          selectedCount={selectedCount}
          allMatchingSelected={allMatchingSelected}
          onSelectAllMatching={onSelectAllMatching}
          onClearSelection={onClearSelection}
          isCheckingSelected={isCheckingSelected}
          checkSelectedProgress={checkSelectedProgress}
          onCheckSelected={onCheckSelected}
          onCancelCheckSelected={onCancelCheckSelected}
          onAddSelectedToList={onAddSelectedToList}
          onMoveSelectedToList={onMoveSelectedToList}
          onExportScope={onExportScope}
          onOpenDeleteSelected={onOpenDeleteSelected}
        />
      )}
    </div>
  )
}

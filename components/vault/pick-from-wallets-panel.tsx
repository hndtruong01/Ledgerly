// components/vault/pick-from-wallets-panel.tsx — Shared searchable wallet-picker list body for PickFromWallets portal and inline modes
'use client'

import React from 'react'
import { Check, ListFilter, RefreshCw, Search, X } from 'lucide-react'
import { PickFromWalletsQuickSelect } from '@/components/vault/pick-from-wallets-quick-select'
import { PickFromWalletsOptionRow } from '@/components/vault/pick-from-wallets-row'
import { PickFromWalletsSourceBar } from '@/components/vault/pick-from-wallets-source-bar'
import { ALL_WALLETS_LIST_ID, type NamedListDefinition } from '@/lib/named-lists-definitions'
import type { PickableWalletOption } from '@/lib/pickable-wallets'
import type { AddressPlanSourceCounts, AddressPlanSourceFilter } from '@/lib/vanity-plan/address-input'

export interface PickFromWalletsPanelProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>
  query: string
  onQueryChange: (next: string) => void
  placeholder: string
  placeholderDefault?: string
  listFilter: string
  onListFilterChange: (next: string) => void
  ownWalletsOnly: boolean
  totalBeforeListCount: number
  namedLists: readonly NamedListDefinition[]
  listCounts: Record<string, number>
  mongoOnly: boolean
  showSourceFilter: boolean
  sourceFilter: AddressPlanSourceFilter
  sourceCounts: AddressPlanSourceCounts
  onSourceFilterChange: (next: AddressPlanSourceFilter) => void
  isLoading: boolean
  onRefresh: () => void
  multiSelect: boolean
  showQuickSelect: boolean
  selectedAddresses: readonly string[]
  selectedSet: ReadonlySet<string>
  value: string
  maxSelect?: number
  disabled: boolean
  filteredOptions: readonly PickableWalletOption[]
  visibleOptions: readonly PickableWalletOption[]
  maxRenderedItems: number
  onSelect: (wallet: PickableWalletOption) => void
  onBulkSelect?: (wallets: readonly PickableWalletOption[]) => void
  onClearSelection?: () => void
  onClose?: () => void
}

export const PickFromWalletsPanel = ({
  searchInputRef, query, onQueryChange, placeholder, listFilter, onListFilterChange,
  ownWalletsOnly, totalBeforeListCount, namedLists, listCounts, mongoOnly, showSourceFilter,
  sourceFilter, sourceCounts, onSourceFilterChange, isLoading, onRefresh, multiSelect,
  showQuickSelect, selectedAddresses, selectedSet, value, maxSelect, disabled,
  filteredOptions, visibleOptions, maxRenderedItems, onSelect, onBulkSelect, onClearSelection, onClose,
}: PickFromWalletsPanelProps): React.ReactElement => {
  const hasMaxSelect = typeof maxSelect === 'number' && Number.isFinite(maxSelect) && maxSelect > 0
  return (
    <>
      <div className="p-2 border-b border-slate-800 bg-slate-900/80 space-y-1.5">
        <div className="flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
          <input
            ref={searchInputRef} type="text" value={query} onChange={(e) => onQueryChange(e.target.value)}
            placeholder={placeholder}
            className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 bg-transparent text-base sm:text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none font-mono"
          />
          {query && (
            <button type="button" onClick={() => onQueryChange('')} aria-label="Clear wallet search" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button" onClick={onRefresh} disabled={isLoading} aria-label="Refresh wallets and lists from database"
            title={mongoOnly ? 'Sync MongoDB & Lists' : 'Sync MongoDB, Sheet & Lists'}
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-sky-300 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`} />
          </button>
          {onClose && (
            <button
              type="button" onClick={onClose} aria-label="Done picking wallet"
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 font-semibold text-[11px] cursor-pointer shrink-0"
            >
              <Check className="w-3 h-3" /><span>Done</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 px-1">
          <ListFilter className="w-3 h-3 text-sky-400 shrink-0" />
          <select
            aria-label="Filter wallets by list" value={listFilter} onChange={(e) => onListFilterChange(e.target.value)}
            className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-base sm:text-[11px] font-mono text-slate-200 focus:outline-none focus:border-sky-500"
          >
            <option value={ALL_WALLETS_LIST_ID}>{ownWalletsOnly ? 'All Own Wallets' : 'All Wallets'} ({totalBeforeListCount})</option>
            {namedLists.map((l) => <option key={l.id} value={l.id}>{l.name} ({listCounts[l.id] ?? 0})</option>)}
          </select>
        </div>
        {!mongoOnly && showSourceFilter && <PickFromWalletsSourceBar sourceFilter={sourceFilter} counts={sourceCounts} onChange={onSourceFilterChange} />}
      </div>

      {multiSelect && showQuickSelect && onBulkSelect && (
        <PickFromWalletsQuickSelect
          visibleOptions={filteredOptions} selectedAddresses={selectedAddresses} maxSelect={maxSelect}
          disabled={disabled} onBulkAdd={onBulkSelect} onClear={onClearSelection}
        />
      )}

      <div role="listbox" aria-multiselectable={multiSelect} className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/70 max-h-[260px]">
        {visibleOptions.length === 0 ? (
          <div className="p-4 text-center text-slate-400 font-mono text-[11px] space-y-2">
            {isLoading && (mongoOnly ? totalBeforeListCount === 0 : sourceCounts.total === 0) ? (
              <p>{mongoOnly ? 'Fetching wallets & lists from MongoDB…' : 'Fetching wallets & lists from database & Sheet…'}</p>
            ) : listFilter !== ALL_WALLETS_LIST_ID && totalBeforeListCount > 0 ? (
              <>
                <p>No {ownWalletsOnly ? 'own (seed/key) ' : ''}wallets in this list.</p>
                <button type="button" onClick={() => onListFilterChange(ALL_WALLETS_LIST_ID)} className="px-2 py-1 rounded bg-slate-800 text-sky-300 hover:bg-slate-700 cursor-pointer">
                  Show all ({totalBeforeListCount})
                </button>
              </>
            ) : !mongoOnly && sourceFilter !== 'all' && sourceCounts.total > 0 ? (
              <button type="button" onClick={() => onSourceFilterChange('all')} className="px-2 py-1 rounded bg-slate-800 text-sky-300 hover:bg-slate-700 cursor-pointer">
                No wallets in {sourceFilter === 'sheet' ? 'Sheet' : 'MongoDB'} — show All ({sourceCounts.total})
              </button>
            ) : (mongoOnly ? totalBeforeListCount === 0 : sourceCounts.total === 0) ? (
              <p>{mongoOnly ? 'No saved wallets found in MongoDB.' : 'No saved wallets found in MongoDB or Sheet.'}</p>
            ) : (
              <p>No saved wallets match your search.</p>
            )}
          </div>
        ) : (
          visibleOptions.map((item) => {
            const lower = item.address.toLowerCase()
            const isSelected = multiSelect ? selectedSet.has(lower) : value.trim().toLowerCase() === lower
            const capReached = hasMaxSelect && multiSelect && !isSelected && selectedSet.size >= (maxSelect ?? 0)
            return <PickFromWalletsOptionRow key={item.rowKey} item={item} isSelected={isSelected} capReached={capReached} onSelect={() => { if (!capReached) onSelect(item) }} />
          })
        )}
        {filteredOptions.length > maxRenderedItems && (
          <div className="px-3 py-2 text-center text-[10px] font-mono text-slate-500 bg-slate-900/50">
            Showing {maxRenderedItems} of {filteredOptions.length} — type or pick a list to narrow
          </div>
        )}
      </div>
    </>
  )
}

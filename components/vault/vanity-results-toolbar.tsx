// components/vault/vanity-results-toolbar.tsx — Two-row header & filter/bulk-action toolbar for Vanity Discovered Matches with source address & kind filters
'use client'

import React, { useState } from 'react'
import { BookmarkPlus, CheckCircle2, PlusCircle, RefreshCw, Trash2 } from 'lucide-react'
import { AddToListDropdown } from '@/components/vault/named-lists-selector'
import { PickFromWallets } from '@/components/vault/pick-from-wallets'
import type { AddressTypeFilterOption } from '@/lib/address-type'
import { ALL_VANITY_PLAN_KINDS, formatShortPlanAddress } from '@/lib/vanity-plan'
import type { ChainConfig } from '@/types/wallet'

export interface VanityResultsToolbarProps {
  sortedCount: number
  totalCount: number
  remainingChecks: number
  statusNote: string | null
  labelPrefix: string
  onLabelPrefixChange: (v: string) => void
  chain: string
  onChainChange: (v: string) => void
  evmChains: ChainConfig[]
  typeFilter: AddressTypeFilterOption
  onTypeFilterChange: (v: AddressTypeFilterOption) => void
  sourceFilter?: string
  onSourceFilterChange?: (v: string) => void
  sourceOptions?: readonly string[]
  kindFilter?: string
  onKindFilterChange?: (v: string) => void
  kindOptions?: readonly string[]
  allSelected: boolean
  selectedCount: number
  onToggleSelectAll: () => void
  isCheckingTypes: boolean
  virtualizedRowsCount: number
  onCheckPageTypes: () => void
  includeTokens: boolean
  onIncludeTokensChange: (v: boolean) => void
  isGeneratorRunning: boolean
  isCheckingBatch: boolean
  isBulkSaving?: boolean
  maxCheckPerClick: number
  onCheckSelected: () => void
  onSaveSelected: (addToWatchlist: boolean, listId?: string) => void
  onClear: () => void
}

const parseAddressTypeFilter = (val: string): AddressTypeFilterOption => {
  if (val === 'eoa' || val === 'contract' || val === 'btc-address' || val === 'unknown' || val === 'not-checked') return val
  return 'all'
}

export const VanityResultsToolbar = ({
  sortedCount, totalCount, statusNote, labelPrefix, onLabelPrefixChange,
  chain, onChainChange, evmChains, typeFilter, onTypeFilterChange,
  sourceFilter = 'all', onSourceFilterChange, sourceOptions = [],
  kindFilter = 'all', onKindFilterChange, kindOptions = [],
  allSelected, selectedCount, onToggleSelectAll, isCheckingTypes, virtualizedRowsCount, onCheckPageTypes,
  includeTokens, onIncludeTokensChange, isGeneratorRunning, isCheckingBatch, isBulkSaving = false, maxCheckPerClick,
  onCheckSelected, onSaveSelected, onClear,
}: VanityResultsToolbarProps): React.ReactElement => {
  const [confirmingClear, setConfirmingClear] = useState<boolean>(false)
  const checkSelectedDisabled = isGeneratorRunning || isCheckingBatch || selectedCount === 0
  const checkSelectedTooltip = isGeneratorRunning
    ? 'Disabled: Stop the vanity generator before checking balances'
    : isCheckingBatch
      ? 'Disabled: Batch balance check is already in progress'
      : selectedCount === 0
        ? 'Disabled: Select at least one discovered match row first'
        : `Check balances for ${Math.min(selectedCount, maxCheckPerClick)} selected match(es)`

  const saveVaultTooltip = selectedCount === 0
    ? 'Disabled: Select at least one discovered match row to save to Vault'
    : `Save ${selectedCount} selected match(es) to Vault`

  const watchlistTooltip = selectedCount === 0
    ? 'Disabled: Select at least one discovered match row to add to Watchlist'
    : `Save and track ${selectedCount} selected match(es) in Watchlist`

  const checkTypesTooltip = isCheckingTypes
    ? 'Disabled: Address type check is already in progress'
    : virtualizedRowsCount === 0
      ? 'Disabled: No visible rows to classify'
      : 'Batch classify visible addresses (max 50 per click)'

  const mergedKinds = Array.from(new Set([...ALL_VANITY_PLAN_KINDS, ...kindOptions]))

  return (
    <div className="p-3 sm:p-4 bg-slate-950 border-b border-slate-800 rounded-t-lg space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-100">
            Discovered Matches ({sortedCount.toLocaleString()}/{totalCount.toLocaleString()})
          </h3>
          {statusNote && <span className="text-xs text-emerald-300 font-mono">· {statusNote}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button" onClick={onToggleSelectAll}
            title={allSelected ? 'Deselect all filtered matches' : 'Select all filtered matches'}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
          >
            <span>{allSelected ? `Deselect all (${selectedCount})` : `Select all (${sortedCount})`}</span>
          </button>
          <button
            type="button" disabled={isCheckingTypes || virtualizedRowsCount === 0} onClick={onCheckPageTypes} title={checkTypesTooltip}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium text-sky-200 bg-slate-900 border border-sky-500/40 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3 h-3 text-sky-400 ${isCheckingTypes ? 'animate-spin' : ''}`} />
            <span>Check types (max 50)</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto min-w-0">
          <input
            type="text" aria-label="Label prefix for saved matches" value={labelPrefix}
            onChange={(e) => onLabelPrefixChange(e.target.value)} placeholder="Vanity-" title="Label prefix when saving selected matches"
            className="w-full sm:w-28 min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
          />
          <select aria-label="Default balance check chain" value={chain} onChange={(e) => onChainChange(e.target.value)} className="max-w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
            {evmChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
          </select>
          <select value={typeFilter} onChange={(e) => onTypeFilterChange(parseAddressTypeFilter(e.target.value))} aria-label="Filter vanity matches by address type" className="max-w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
            <option value="all">Type: All</option>
            <option value="eoa">EOA only</option>
            <option value="contract">Contract only</option>
            <option value="btc-address">Address (BTC)</option>
            <option value="not-checked">Type not checked</option>
            <option value="unknown">Unknown</option>
          </select>
          {onSourceFilterChange && (
            <select value={sourceFilter} onChange={(e) => onSourceFilterChange(e.target.value)} aria-label="Filter matches by source address" className="max-w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100">
              <option value="all">Source: All</option>
              {sourceOptions.map((addr) => <option key={addr} value={addr}>{formatShortPlanAddress(addr)}</option>)}
            </select>
          )}
          {onKindFilterChange && (
            <select value={kindFilter} onChange={(e) => onKindFilterChange(e.target.value)} aria-label="Filter matches by pattern kind" className="max-w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100">
              <option value="all">Kind: All</option>
              {mergedKinds.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          )}
          <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded cursor-pointer select-none whitespace-nowrap">
            <input type="checkbox" checked={includeTokens} onChange={(e) => onIncludeTokensChange(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
            <span>Include tokens</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:justify-end">
          <span title={checkSelectedTooltip} className="inline-flex">
            <button type="button" disabled={checkSelectedDisabled} onClick={onCheckSelected} title={checkSelectedTooltip} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingBatch ? 'animate-spin' : ''}`} />
              <span>Check selected ({Math.min(selectedCount, maxCheckPerClick)}/{maxCheckPerClick})</span>
            </button>
          </span>
          <span title={saveVaultTooltip} className="inline-flex">
            <button type="button" disabled={selectedCount === 0 || isBulkSaving} onClick={() => onSaveSelected(false)} title={saveVaultTooltip} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
              <PlusCircle className="w-3.5 h-3.5" /><span>Save to Vault ({selectedCount})</span>
            </button>
          </span>
          <span title={watchlistTooltip} className="inline-flex">
            <button type="button" disabled={selectedCount === 0 || isBulkSaving} onClick={() => onSaveSelected(true)} title={watchlistTooltip} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/80 border border-sky-500/50 hover:bg-sky-900/70 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
              <BookmarkPlus className="w-3.5 h-3.5 text-sky-400" /><span>Add to watchlist</span>
            </button>
          </span>
          <AddToListDropdown disabled={selectedCount === 0 || isBulkSaving} onAddToList={(listId) => onSaveSelected(listId === 'watchlist', listId)} />
          <PickFromWallets
            inline
            evmOnly buttonLabel="Pick from Wallets"
            onSelect={(w) => {
              onLabelPrefixChange(`${w.label.slice(0, 18)}-`)
              if (evmChains.some((c) => c.id === w.chain)) onChainChange(w.chain)
            }}
          />
          {confirmingClear ? (
            <div className="inline-flex flex-wrap items-center gap-1.5 bg-rose-950/60 border border-rose-500/60 rounded px-2 py-1">
              <span className="text-[11px] font-mono text-rose-200 whitespace-nowrap">Clear all {totalCount}?</span>
              <button type="button" onClick={() => { setConfirmingClear(false); onClear() }} className="min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-xs font-semibold bg-rose-500 text-slate-950 hover:bg-rose-400 rounded cursor-pointer whitespace-nowrap">Confirm</button>
              <button type="button" onClick={() => setConfirmingClear(false)} className="min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-xs font-medium bg-slate-900 text-slate-300 hover:text-white border border-slate-700 rounded cursor-pointer whitespace-nowrap">Cancel</button>
            </div>
          ) : (
            <button type="button" disabled={totalCount === 0} onClick={() => setConfirmingClear(true)} title={totalCount === 0 ? 'Disabled: No discovered matches to clear' : 'Clear all discovered matches (asks for confirmation)'} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-slate-900 border border-slate-800 hover:bg-rose-950/40 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
              <Trash2 className="w-3.5 h-3.5" /><span>Clear</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

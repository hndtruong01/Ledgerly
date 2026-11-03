// components/vault/vanity-results-toolbar.tsx — Sticky header controls for Vanity Discovered Matches table
'use client'

import React from 'react'
import { BookmarkPlus, CheckCircle2, PlusCircle, RefreshCw, Trash2 } from 'lucide-react'
import { PickFromWallets } from '@/components/vault/pick-from-wallets'
import type { AddressTypeFilterOption } from '@/lib/address-type'
import type { ChainConfig } from '@/types/wallet'

export interface VanityResultsToolbarProps {
  toolbarRef: React.RefObject<HTMLDivElement | null>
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
  maxCheckPerClick: number
  onCheckSelected: () => void
  onSaveSelected: (addToWatchlist: boolean) => void
  onClear: () => void
}

export const VanityResultsToolbar = ({
  toolbarRef,
  sortedCount,
  totalCount,
  remainingChecks,
  statusNote,
  labelPrefix,
  onLabelPrefixChange,
  chain,
  onChainChange,
  evmChains,
  typeFilter,
  onTypeFilterChange,
  allSelected,
  selectedCount,
  onToggleSelectAll,
  isCheckingTypes,
  virtualizedRowsCount,
  onCheckPageTypes,
  includeTokens,
  onIncludeTokensChange,
  isGeneratorRunning,
  isCheckingBatch,
  maxCheckPerClick,
  onCheckSelected,
  onSaveSelected,
  onClear,
}: VanityResultsToolbarProps): React.ReactElement => (
  <div ref={toolbarRef} className="sm:sticky sm:top-14 z-20 flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4 bg-slate-950 border-b border-slate-700 rounded-t-lg">
    <div className="flex flex-wrap items-center gap-2.5">
      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
      <h3 className="text-sm font-semibold text-slate-100">Discovered Matches ({sortedCount.toLocaleString()}/{totalCount.toLocaleString()})</h3>
      <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-900 border border-slate-800 text-slate-300 tabular-nums">
        Hourly checks left: <strong className={remainingChecks > 0 ? 'text-sky-300' : 'text-rose-400'}>{remainingChecks}/60</strong>
      </span>
      {statusNote && <span className="text-xs text-emerald-300 font-mono">{statusNote}</span>}
    </div>
    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
      <input type="text" value={labelPrefix} onChange={(e) => onLabelPrefixChange(e.target.value)} placeholder="Vanity-" className="w-28 sm:w-24 min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100" />
      <select value={chain} onChange={(e) => onChainChange(e.target.value)} className="min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
        {evmChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
      </select>
      <select value={typeFilter} onChange={(e) => onTypeFilterChange(e.target.value as AddressTypeFilterOption)} aria-label="Filter vanity matches by address type" className="min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
        <option value="all">Type: All</option><option value="eoa">EOA only</option><option value="contract">Contract only</option><option value="btc-address">Address (BTC)</option><option value="unknown">Unknown</option>
      </select>
      <button type="button" onClick={onToggleSelectAll} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
        <span>{allSelected ? `Deselect all (${selectedCount})` : `Select all (${sortedCount})`}</span>
      </button>
      <button type="button" disabled={isCheckingTypes || virtualizedRowsCount === 0} onClick={onCheckPageTypes} title="Batch classify visible addresses (max 50 per click)" className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-slate-900 border border-sky-500/40 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer">
        <RefreshCw className={`w-3 h-3 text-sky-400 ${isCheckingTypes ? 'animate-spin' : ''}`} /><span>Check types (max 50)</span>
      </button>
      <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded cursor-pointer select-none">
        <input type="checkbox" checked={includeTokens} onChange={(e) => onIncludeTokensChange(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /><span>Include tokens</span>
      </label>
      <button type="button" disabled={isGeneratorRunning || isCheckingBatch || selectedCount === 0 || remainingChecks <= 0} onClick={onCheckSelected} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
        <RefreshCw className={`w-3.5 h-3.5 ${isCheckingBatch ? 'animate-spin' : ''}`} /><span>Check selected ({Math.min(selectedCount, maxCheckPerClick)}/{maxCheckPerClick})</span>
      </button>
      <button type="button" disabled={selectedCount === 0} onClick={() => onSaveSelected(false)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded cursor-pointer"><PlusCircle className="w-3.5 h-3.5" /><span>Save to Vault ({selectedCount})</span></button>
      <button type="button" disabled={selectedCount === 0} onClick={() => onSaveSelected(true)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/80 border border-sky-500/50 hover:bg-sky-900/70 disabled:opacity-40 rounded cursor-pointer"><BookmarkPlus className="w-3.5 h-3.5 text-sky-400" /><span>Add to watchlist</span></button>
      <PickFromWallets evmOnly buttonLabel="Pick from Wallets" onSelect={(w) => { onLabelPrefixChange(`${w.label.slice(0, 18)}-`); if (evmChains.some((c) => c.id === w.chain)) onChainChange(w.chain) }} />
      <button type="button" onClick={onClear} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-slate-900 border border-slate-800 hover:bg-rose-950/40 rounded cursor-pointer"><Trash2 className="w-3.5 h-3.5" /><span>Clear</span></button>
    </div>
  </div>
)

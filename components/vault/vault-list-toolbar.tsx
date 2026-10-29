// components/vault/vault-list-toolbar.tsx — Search, Chain/Type/Secret-state/Batch/Balance filters, Copy link button, Import WIF & Key buttons, and bulk actions
'use client'

import { CheckSquare, ChevronLeft, ChevronRight, Clock, CloudUpload, KeyRound, Layers, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { CopyLinkButton } from '@/components/ui/url-state-bar'
import type { BalanceFilterStatus, BalanceSortField, SecretStateFilter, WalletTypeFilter } from '@/components/vault/wallet-balance-types'

export interface ChainFilterOption { id: string; label: string }

interface VaultListToolbarProps {
  visibleCount: number; totalCount: number; selectedCount: number; maxRefreshBatch: number
  isRefreshingBatch: boolean; cooldownSec: number; includeTokens: boolean
  onToggleIncludeTokens: (checked: boolean) => void
  searchQuery: string; onSearchChange: (q: string) => void
  chainFilter: string; chainOptions: ChainFilterOption[]; onChainFilterChange: (chainId: string) => void
  typeFilter: WalletTypeFilter; onTypeFilterChange: (t: WalletTypeFilter) => void
  secretStateFilter: SecretStateFilter; onSecretStateFilterChange: (s: SecretStateFilter) => void
  batchFilter: string; batchTags: string[]; onBatchFilterChange: (b: string) => void
  statusFilter: BalanceFilterStatus; onStatusFilterChange: (f: BalanceFilterStatus) => void
  sortBy: BalanceSortField; onSortChange: (s: BalanceSortField) => void
  shareUrl?: string; isCheckingPageTypes?: boolean; onCheckPageTypes?: () => void
  onSelectAllMatching: () => void; onSelectBatch: () => void; onClearSelection: () => void
  onOpenDeleteSelected: () => void; onCheckSelected: () => void; onOpenAddAddress: () => void
  onOpenImportKey: () => void; onOpenImportWif: () => void; onOpenUploadSecrets?: () => void
}

const formatCooldown = (sec: number): string => {
  const m = Math.floor(sec / 60), s = sec % 60
  return m > 0 ? `${m}m ${s.toString().padStart(2, '0')}s` : `${s}s`
}

export const VaultListToolbar = ({
  visibleCount, totalCount, selectedCount, maxRefreshBatch, isRefreshingBatch, cooldownSec,
  includeTokens, onToggleIncludeTokens, searchQuery, onSearchChange,
  chainFilter, chainOptions, onChainFilterChange, typeFilter, onTypeFilterChange,
  secretStateFilter, onSecretStateFilterChange, batchFilter, batchTags, onBatchFilterChange,
  statusFilter, onStatusFilterChange, sortBy, onSortChange, shareUrl, isCheckingPageTypes = false, onCheckPageTypes,
  onSelectAllMatching, onSelectBatch, onClearSelection, onOpenDeleteSelected,
  onCheckSelected, onOpenAddAddress, onOpenImportKey, onOpenImportWif, onOpenUploadSecrets,
}: VaultListToolbarProps): React.ReactElement => {
  const targetBatchLabel = batchFilter !== 'all' ? batchFilter : batchTags[0] ?? null
  const isBitcoinOnlyFilter = chainFilter === 'bitcoin'

  return (
    <div className="p-4 sm:p-5 border-b border-slate-800 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-100">Wallets &amp; Multi-Asset Balances</h2>
          <p className="text-xs text-slate-400">
            Showing <span className="font-mono text-sky-400 tabular-nums">{visibleCount}</span> of{' '}
            <span className="font-mono tabular-nums">{totalCount}</span> addresses · Metadata syncs to MongoDB; Secret on this device only
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {shareUrl && <CopyLinkButton shareUrl={shareUrl} label="Copy link" />}
          {onCheckPageTypes && (
            <button
              type="button" disabled={isCheckingPageTypes || visibleCount === 0} onClick={onCheckPageTypes}
              title="Batch classify address types (EOA / Contract / Multisig) for visible page rows (max 25 per click)"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-sky-200 bg-slate-950 hover:bg-slate-900 border border-sky-500/40 rounded-md disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isCheckingPageTypes ? 'animate-spin' : ''}`} />
              <span>{isCheckingPageTypes ? 'Checking types…' : 'Check page types (max 25)'}</span>
            </button>
          )}
          {cooldownSec > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded tabular-nums">
              <Clock className="w-3 h-3 text-amber-400" />
              <span>Group cooldown: {formatCooldown(cooldownSec)}</span>
            </span>
          )}
          {!isBitcoinOnlyFilter && (
            <label
              title="Default is native only (1 JSON-RPC batch POST). Tick to also query all ERC-20 tokens via 1 Multicall3 aggregate3 eth_call (EVM chains only)."
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-md cursor-pointer select-none"
            >
              <input type="checkbox" checked={includeTokens} onChange={(e) => onToggleIncludeTokens(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
              <span>Include tokens</span>
            </label>
          )}
          <button
            type="button" disabled={!targetBatchLabel} onClick={onSelectBatch}
            title={targetBatchLabel ? `Select all wallets in batch "${targetBatchLabel}"` : 'No batch available'}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-md disabled:opacity-40 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-sky-400" />
            <span>Select batch{batchFilter !== 'all' ? ` (${batchFilter})` : ''}</span>
          </button>
          {onOpenUploadSecrets && (
            <button type="button" onClick={onOpenUploadSecrets} title="Upload locally stored secrets to MongoDB with server-side address verification" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-200 bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-500/40 rounded-md cursor-pointer">
              <CloudUpload className="w-3.5 h-3.5 text-emerald-400" /><span>Upload local secrets</span>
            </button>
          )}
          <button type="button" onClick={onOpenImportWif} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-200 bg-amber-950/70 hover:bg-amber-900/70 border border-amber-500/40 rounded-md cursor-pointer">
            <KeyRound className="w-3.5 h-3.5 text-amber-400" /><span>Import WIF</span>
          </button>
          <button type="button" onClick={onOpenImportKey} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-violet-200 bg-violet-950/70 hover:bg-violet-900/70 border border-violet-500/40 rounded-md cursor-pointer">
            <KeyRound className="w-3.5 h-3.5 text-violet-400" /><span>Import private key</span>
          </button>
          <button type="button" onClick={onOpenAddAddress} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-200 bg-sky-950/70 hover:bg-sky-900/70 border border-sky-500/40 rounded-md cursor-pointer">
            <Plus className="w-3.5 h-3.5 text-sky-400" /><span>Add address</span>
          </button>
          <button
            type="button" disabled={selectedCount === 0} onClick={onOpenDeleteSelected}
            title={selectedCount === 0 ? 'Tick rows to delete' : `Delete ${selectedCount} selected row(s)`}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-200 bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" /><span>Delete selected ({selectedCount})</span>
          </button>
          <button
            type="button" disabled={selectedCount === 0 || isRefreshingBatch || cooldownSec > 0} onClick={onCheckSelected}
            title="Check native balance (and tokens for EVM if Include tokens is ticked) for ticked rows (max 20 per click)"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingBatch ? 'animate-spin' : ''}`} />
            <span>
              {isRefreshingBatch ? 'Checking Selected...' : cooldownSec > 0 ? `Check selected (${formatCooldown(cooldownSec)})` : `Check selected (${Math.min(selectedCount, maxRefreshBatch)}/${maxRefreshBatch})`}
            </span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
        <input
          type="search" value={searchQuery} onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search label, batch, 0x or bc1..."
          className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
        />
        <select value={chainFilter} onChange={(e) => onChainFilterChange(e.target.value)} aria-label="Filter by chain" className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
          <option value="all">Chain: All</option>
          {chainOptions.map((c) => (<option key={c.id} value={c.id}>Chain: {c.label}</option>))}
        </select>
        <select value={typeFilter} onChange={(e) => onTypeFilterChange(e.target.value as WalletTypeFilter)} aria-label="Filter by wallet or address type" className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
          <option value="all">Type: All</option>
          <option value="eoa">Type: EOA only</option>
          <option value="contract">Type: Contract only</option>
          <option value="btc-address">Type: Address (BTC)</option>
          <option value="unknown">Type: Unknown</option>
          <option value="seed">Wallet: Seed</option>
          <option value="key">Wallet: Key / WIF</option>
          <option value="watch">Wallet: Watch</option>
        </select>
        <select value={secretStateFilter} onChange={(e) => onSecretStateFilterChange(e.target.value as SecretStateFilter)} aria-label="Filter by secret state" className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
          <option value="all">Secret: All States</option>
          <option value="stored">Secret: Stored on this device</option>
          <option value="missing">Secret: Missing</option>
          <option value="watch-only">Secret: Watch-only</option>
        </select>
        <select value={batchFilter} onChange={(e) => onBatchFilterChange(e.target.value)} aria-label="Filter by batch" className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
          <option value="all">All Batches ({batchTags.length})</option>
          {batchTags.map((tag) => (<option key={tag} value={tag}>Batch: {tag}</option>))}
        </select>
        <select value={statusFilter} onChange={(e) => onStatusFilterChange(e.target.value as BalanceFilterStatus)} aria-label="Filter by balance status" className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
          <option value="all">Balance: All</option>
          <option value="funded">Balance: Funded</option>
          <option value="zero">Balance: Zero</option>
          <option value="empty">Balance: Empty</option>
          <option value="not-checked">Balance: Not checked</option>
          <option value="unchecked">Balance: Unchecked</option>
          <option value="errors">Balance: Errors</option>
          <option value="tracked">Filter: Tracked (Watchlist)</option>
        </select>
        <select value={sortBy} onChange={(e) => onSortChange(e.target.value as BalanceSortField)} aria-label="Sort wallets" className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
          <option value="newest">Sort: Newest (Default)</option>
          <option value="default">Sort: Default Order</option>
          <option value="oldest">Sort: Oldest First</option>
          <option value="label">Sort: Label (A → Z)</option>
          <option value="balance">Sort: Balance High → Low</option>
          <option value="eth_desc">Sort: Native High → Low</option>
          <option value="eth_asc">Sort: Native Low → High</option>
          <option value="usdt_desc">Sort: USDT High → Low</option>
          <option value="usdc_desc">Sort: USDC High → Low</option>
        </select>
      </div>

      {visibleCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-800 bg-slate-950/80 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-300 font-mono tabular-nums">
              <CheckSquare className="w-3.5 h-3.5 text-sky-400" /><span>{selectedCount} selected</span>
            </span>
            <button type="button" onClick={onSelectAllMatching} className="text-sky-400 hover:text-sky-300 underline underline-offset-2 font-medium cursor-pointer">
              Select all {visibleCount} matching filters
            </button>
          </div>
          {selectedCount > 0 && (
            <button type="button" onClick={onClearSelection} className="text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer">Clear selection</button>
          )}
        </div>
      )}
    </div>
  )
}

export const VaultListPagination = ({
  page, totalPages, pageSize, onPrev, onNext,
}: {
  page: number; totalPages: number; pageSize: number; onPrev: () => void; onNext: () => void
}): React.ReactElement => (
  <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-800 bg-slate-950/60 text-xs text-slate-400">
    <span>Page <span className="font-mono text-slate-200">{page}</span> of <span className="font-mono text-slate-200">{totalPages}</span> ({pageSize}/page)</span>
    <div className="flex items-center gap-2">
      <button type="button" disabled={page <= 1} onClick={onPrev} className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span></button>
      <button type="button" disabled={page >= totalPages} onClick={onNext} className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><span>Next</span><ChevronRight className="w-3.5 h-3.5" /></button>
    </div>
  </div>
)

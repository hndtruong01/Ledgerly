// components/vault/batch-generator-toolbar.tsx — Sticky opaque action bar for Wordlist results (header text, address search, Select first N / visible / Invert, Show balance toggle, Check types, Check selected max 20, Save, Export, Clear)
'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Check, CheckCircle2, Copy, Download, EyeOff, PlusCircle, RefreshCw, Search, Trash2, X } from 'lucide-react'
import type { AddressTypeFilterOption } from '@/lib/address-type'
import type { BitcoinAddressType, ChainConfig, ChainFamily } from '@/types/wallet'

export const MAX_GENERATE_CHECK_PER_CLICK = 20
export type BatchExportAction = 'csv' | 'txt' | 'copy'

export interface BatchGeneratorToolbarProps {
  toolbarRef?: React.RefObject<HTMLDivElement | null>
  chainFamily?: ChainFamily; chainSlug?: string; addressType?: BitcoinAddressType
  totalCount: number; totalGeneratedCount: number; filteredCount: number; selectedCount: number
  unsavedSelectedCount: number; savedRowCount: number; showBalance: boolean; searchQuery: string
  selectedChain: string; chains: ChainConfig[]; includeTokens: boolean; hasActiveReveal: boolean
  copiedId: number | 'all' | null; isUnlocked: boolean; isGeneratorRunning: boolean
  isCheckingBalances: boolean; hourlyRemaining: number; pendingExportAction: BatchExportAction | null
  typeFilter?: AddressTypeFilterOption; isCheckingTypes?: boolean
  onChangeTypeFilter?: (filter: AddressTypeFilterOption) => void; onCheckPageTypes?: () => void
  onToggleShowBalance: (checked: boolean) => void; onChangeSearchQuery: (query: string) => void
  onSelectFirstN: (n: number) => void; onSelectVisible: () => void; onClearSelection?: () => void; onInvertSelection: () => void
  onSelectChain: (chainId: string) => void; onToggleIncludeTokens: (checked: boolean) => void
  onCheckSelectedBalances: () => void; onHideActiveReveal: () => void
  onRequestExport: (action: BatchExportAction) => void; onConfirmExportAll: () => void; onCancelExportAll: () => void
  onSaveSelected: () => void; onClear: () => void
}

const BTN_FOCUS = 'transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70'

export const BatchGeneratorToolbar = ({
  toolbarRef, chainFamily = 'evm', chainSlug, addressType = 'p2wpkh',
  totalCount, totalGeneratedCount, filteredCount, selectedCount, unsavedSelectedCount, savedRowCount,
  showBalance, searchQuery, selectedChain, chains, includeTokens, hasActiveReveal, copiedId, isUnlocked,
  isGeneratorRunning, isCheckingBalances, pendingExportAction,
  typeFilter = 'all', isCheckingTypes = false, onChangeTypeFilter, onCheckPageTypes,
  onToggleShowBalance, onChangeSearchQuery, onSelectFirstN, onSelectVisible, onClearSelection, onInvertSelection,
  onSelectChain, onToggleIncludeTokens, onCheckSelectedBalances, onHideActiveReveal,
  onRequestExport, onConfirmExportAll, onCancelExportAll, onSaveSelected, onClear,
}: BatchGeneratorToolbarProps): React.ReactElement => {
  const [firstNInput, setFirstNInput] = useState<string>('50')
  const totalGenerated = Math.max(totalCount, totalGeneratedCount)
  const checkBatchCount = Math.min(selectedCount, MAX_GENERATE_CHECK_PER_CLICK)
  const checkDisabled = selectedCount === 0 || isGeneratorRunning || isCheckingBalances
  const isEvm = chainFamily === 'evm'
  const chainBadgeText = chainFamily === 'bitcoin' ? `Bitcoin · ${addressType}` : chainFamily === 'solana' ? 'Solana · Ed25519' : chainFamily === 'tron' ? 'Tron · secp256k1' : chainSlug === 'sui' ? 'Sui · Ed25519' : chainSlug === 'aptos' ? 'Aptos · Ed25519' : 'EVM · secp256k1'
  const nonEvmNetworkChip = chainFamily === 'bitcoin' ? 'Bitcoin (BTC · Esplora)' : chainFamily === 'solana' ? 'Solana (SOL · Mainnet)' : chainFamily === 'tron' ? 'Tron (TRX · Mainnet)' : chainSlug === 'sui' ? 'Sui (SUI · Mainnet)' : 'Aptos (APT · Mainnet)'
  const checkTooltip = selectedCount === 0 ? 'Tick rows to check' : isGeneratorRunning ? 'Stop generator before checking balances' : `Check balances for ${checkBatchCount} ticked row(s) (max 20 per click)`

  const handleSelectFirstN = (): void => {
    const parsed = Math.max(1, Math.min(1000, parseInt(firstNInput, 10) || 1))
    setFirstNInput(String(parsed)); onSelectFirstN(parsed)
  }

  return (
    <div ref={toolbarRef} className="z-20 flex flex-col gap-2.5 p-3 bg-slate-950 border-b border-slate-700 rounded-t-lg shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-semibold text-slate-200 font-mono tabular-nums">
            Showing newest {totalCount} of {totalGenerated} generated; older results are discarded unless ticked
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-sky-300 tabular-nums">
            {selectedCount} ticked (pinned)
          </span>
          <span className={`px-2 py-0.5 rounded border font-mono text-[11px] font-semibold ${!isEvm ? 'bg-amber-950/60 border-amber-500/40 text-amber-300' : 'bg-sky-950/60 border-sky-500/40 text-sky-300'}`}>
            {chainBadgeText}
          </span>
          {savedRowCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-950/50 text-[11px] font-medium text-emerald-300">
              <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
              <span>{savedRowCount} Saved ·</span>
              <Link href="/wallets" className="underline text-sky-300 hover:text-sky-200 font-semibold">Wallets</Link>
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-amber-300/90 font-medium">
          <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
          <span>Plaintext secret warning: CSV, TXT &amp; Copy All export unencrypted seeds/WIF/keys</span>
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 w-full sm:w-auto">
          <div className="relative flex items-center w-full sm:w-auto">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 pointer-events-none" />
            <input
              type="text" value={searchQuery} onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="Filter address (prefix, suffix, contains)…" aria-label="Filter by address text"
              className="pl-7 pr-6 py-2 sm:py-1 min-h-[44px] sm:min-h-0 w-full sm:w-64 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
            {searchQuery && (
              <button type="button" aria-label="Clear address filter" onClick={() => onChangeSearchQuery('')} className="absolute right-1.5 p-2 text-slate-400 hover:text-slate-200 cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center rounded border border-slate-800 bg-slate-900 overflow-hidden min-h-[44px] sm:min-h-0">
            <input type="number" inputMode="numeric" min={1} max={1000} value={firstNInput} onChange={(e) => setFirstNInput(e.target.value)} aria-label="Select first N count" className="w-16 sm:w-14 px-2 py-2 sm:py-1 text-base sm:text-xs font-mono bg-slate-950 text-slate-100 border-r border-slate-800 tabular-nums focus:outline-none" />
            <button type="button" onClick={handleSelectFirstN} className={`px-2.5 py-2 sm:py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>Select first N</button>
          </div>

          <button type="button" onClick={onSelectVisible} className={`px-2 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>Select all ({filteredCount})</button>
          {selectedCount > 0 && onClearSelection && (
            <button type="button" onClick={onClearSelection} className={`px-2 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>Clear ({selectedCount})</button>
          )}
          <button type="button" onClick={onInvertSelection} className={`px-2 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>Invert</button>

          <label className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded cursor-pointer select-none">
            <input type="checkbox" checked={showBalance} onChange={(e) => onToggleShowBalance(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
            <span>Show balance</span>
          </label>

          {!isEvm ? (
            <span className="px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-amber-300">{nonEvmNetworkChip}</span>
          ) : (
            <select aria-label="Select chain for balance checks and saving" value={selectedChain} onChange={(e) => onSelectChain(e.target.value)} className="min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100 cursor-pointer">
              {chains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
            </select>
          )}

          {onChangeTypeFilter && (
            <select aria-label="Filter by address type" value={typeFilter} onChange={(e) => onChangeTypeFilter(e.target.value as AddressTypeFilterOption)} className="min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100 cursor-pointer">
              <option value="all">Type: All</option>
              <option value="eoa">EOA only</option>
              <option value="contract">Contract only</option>
              <option value="btc-address">Address (BTC)</option>
              <option value="unknown">Unknown</option>
            </select>
          )}
          {onCheckPageTypes && (
            <button type="button" disabled={isCheckingTypes || filteredCount === 0} onClick={onCheckPageTypes} title="Batch classify visible page addresses (max 50 per click)" className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-sky-200 bg-slate-900 border border-sky-500/40 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
              <RefreshCw className={`w-3 h-3 text-sky-400 ${isCheckingTypes ? 'animate-spin' : ''}`} />
              <span>Check types (max 50)</span>
            </button>
          )}

          {showBalance && isEvm && (
            <label title="Default is native only (1 JSON-RPC batch POST). Tick to also query ERC-20 tokens via 1 Multicall3 aggregate3 eth_call." className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded cursor-pointer select-none">
              <input type="checkbox" checked={includeTokens} onChange={(e) => onToggleIncludeTokens(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
              <span>Include tokens</span>
            </label>
          )}

          {hasActiveReveal && (
            <button type="button" onClick={onHideActiveReveal} className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-200 bg-amber-950 border border-amber-500/50 rounded hover:bg-amber-900 cursor-pointer ${BTN_FOCUS}`}>
              <EyeOff className="w-3.5 h-3.5 text-amber-400" /><span>Hide Revealed</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto justify-start sm:justify-end">
          <span title={checkTooltip} className="inline-block">
            <button type="button" disabled={checkDisabled} onClick={onCheckSelectedBalances} title={checkTooltip} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-100 bg-emerald-950 border border-emerald-500/50 hover:bg-emerald-900 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
              <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isCheckingBalances ? 'animate-spin motion-reduce:animate-none' : ''}`} />
              <span>{isCheckingBalances ? 'Checking…' : `Check selected (${checkBatchCount}/${MAX_GENERATE_CHECK_PER_CLICK})`}</span>
            </button>
          </span>

          <button type="button" disabled={selectedCount === 0 || unsavedSelectedCount === 0 || !isUnlocked} onClick={onSaveSelected} title={!isUnlocked ? 'Unlock vault to save selected wallets' : unsavedSelectedCount === 0 && selectedCount > 0 ? 'All ticked wallets are already saved' : 'Save selected wallets to vault'} className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Save selected ({unsavedSelectedCount > 0 ? unsavedSelectedCount : selectedCount})</span>
          </button>

          <button type="button" onClick={() => onRequestExport('csv')} className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
            <Download className="w-3 h-3 text-sky-400" /><span>CSV{selectedCount > 0 ? ` (${selectedCount})` : ''}</span>
          </button>
          <button type="button" onClick={() => onRequestExport('txt')} className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
            <Download className="w-3 h-3 text-sky-400" /><span>TXT{selectedCount > 0 ? ` (${selectedCount})` : ''}</span>
          </button>
          <button type="button" onClick={() => onRequestExport('copy')} className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
            {copiedId === 'all' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copiedId === 'all' ? 'Copied' : `Copy All${selectedCount > 0 ? ` (${selectedCount})` : ''}`}</span>
          </button>
          <button type="button" onClick={onClear} className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-rose-400 hover:text-rose-300 border border-rose-900/50 bg-rose-950/30 rounded cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
            <Trash2 className="w-3.5 h-3.5" /><span>Clear</span>
          </button>
        </div>
      </div>

      {pendingExportAction && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded border border-amber-500/60 bg-amber-950/50 text-xs text-amber-200">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>No rows are ticked. Confirm exporting all <strong>{filteredCount}</strong> visible wallets ({pendingExportAction.toUpperCase()}) with <strong>unencrypted plaintext secrets (seeds/WIF/private keys)</strong>?</span>
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onConfirmExportAll} className="px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer">Confirm {pendingExportAction.toUpperCase()} ({filteredCount})</button>
            <button type="button" onClick={onCancelExportAll} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 cursor-pointer">Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}

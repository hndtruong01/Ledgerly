// components/vault/batch-generator-toolbar.tsx — Sticky opaque action bar for Wordlist results (chain selector, Include tokens, Check selected max 20, Save, Export, Clear)
'use client'

import React from 'react'
import { Check, Copy, Download, EyeOff, PlusCircle, RefreshCw, Trash2 } from 'lucide-react'
import { HOURLY_CHECK_CAP } from '@/lib/rpc'
import type { ChainConfig } from '@/types/wallet'

export const MAX_GENERATE_CHECK_PER_CLICK = 20

interface BatchGeneratorToolbarProps {
  toolbarRef?: React.RefObject<HTMLDivElement | null>
  totalCount: number
  selectedCount: number
  selectedChain: string
  chains: ChainConfig[]
  includeTokens: boolean
  hasActiveReveal: boolean
  copiedId: number | 'all' | null
  isUnlocked: boolean
  isGeneratorRunning: boolean
  isCheckingBalances: boolean
  hourlyRemaining: number
  onSelectChain: (chainId: string) => void
  onToggleIncludeTokens: (checked: boolean) => void
  onCheckSelectedBalances: () => void
  onHideActiveReveal: () => void
  onCopyAll: () => void
  onExportCsv: () => void
  onExportTxt: () => void
  onSaveSelected: () => void
  onClear: () => void
}

const BTN_FOCUS =
  'transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70'

export const BatchGeneratorToolbar = ({
  toolbarRef,
  totalCount,
  selectedCount,
  selectedChain,
  chains,
  includeTokens,
  hasActiveReveal,
  copiedId,
  isUnlocked,
  isGeneratorRunning,
  isCheckingBalances,
  hourlyRemaining,
  onSelectChain,
  onToggleIncludeTokens,
  onCheckSelectedBalances,
  onHideActiveReveal,
  onCopyAll,
  onExportCsv,
  onExportTxt,
  onSaveSelected,
  onClear,
}: BatchGeneratorToolbarProps): React.ReactElement => {
  const checkBatchCount = Math.min(selectedCount, MAX_GENERATE_CHECK_PER_CLICK, hourlyRemaining)
  const checkDisabled =
    selectedCount === 0 || isGeneratorRunning || isCheckingBalances || hourlyRemaining <= 0

  const checkTooltip =
    selectedCount === 0
      ? 'Tick rows to check'
      : isGeneratorRunning
        ? 'Stop generator before checking balances'
        : hourlyRemaining <= 0
          ? 'Hourly cap of 60 balance checks reached'
          : `Check balances for ${checkBatchCount} ticked row(s) (max 20 per click, 1 quota per address)`

  return (
    <div
      ref={toolbarRef}
      className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-2.5 p-3 bg-slate-950 border-b border-slate-700 rounded-t-lg shadow-md"
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="text-xs font-semibold text-slate-200 font-mono tabular-nums">
          {totalCount} Wallets ({selectedCount} ticked)
        </span>
        <select
          aria-label="Select chain for balance checks"
          value={selectedChain}
          onChange={(e) => onSelectChain(e.target.value)}
          className="px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100 cursor-pointer"
        >
          {chains.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.symbol})
            </option>
          ))}
        </select>
        <label
          title="Default is native only (1 JSON-RPC batch POST). Tick to also query all ERC-20 tokens via 1 Multicall3 aggregate3 eth_call."
          className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded cursor-pointer select-none"
        >
          <input
            type="checkbox"
            checked={includeTokens}
            onChange={(e) => onToggleIncludeTokens(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
          />
          <span>Include tokens</span>
        </label>
        <span className="text-[11px] font-mono tabular-nums text-slate-400">
          Quota: <strong className={hourlyRemaining > 0 ? 'text-sky-400' : 'text-rose-400'}>{hourlyRemaining}</strong>/{HOURLY_CHECK_CAP}/hr
        </span>
        {hasActiveReveal && (
          <button
            type="button"
            onClick={onHideActiveReveal}
            className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-200 bg-amber-950 border border-amber-500/50 rounded hover:bg-amber-900 cursor-pointer ${BTN_FOCUS}`}
          >
            <EyeOff className="w-3.5 h-3.5 text-amber-400" />
            <span>Hide Revealed</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto justify-start sm:justify-end">
        <span title={checkTooltip} className="inline-block">
          <button
            type="button"
            disabled={checkDisabled}
            onClick={onCheckSelectedBalances}
            title={checkTooltip}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-100 bg-emerald-950 border border-emerald-500/50 hover:bg-emerald-900 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isCheckingBalances ? 'animate-spin motion-reduce:animate-none' : ''}`} />
            <span>
              {isCheckingBalances
                ? 'Checking…'
                : `Check selected (${checkBatchCount}/${MAX_GENERATE_CHECK_PER_CLICK})`}
            </span>
          </button>
        </span>

        <button
          type="button"
          disabled={selectedCount === 0 || !isUnlocked}
          onClick={onSaveSelected}
          title={!isUnlocked ? 'Unlock vault to save selected wallets' : 'Save selected wallets to vault'}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>Save selected ({selectedCount})</span>
        </button>

        <button type="button" onClick={onExportCsv} className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
          <Download className="w-3 h-3 text-sky-400" /><span>CSV</span>
        </button>

        <button type="button" onClick={onExportTxt} className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
          <Download className="w-3 h-3 text-sky-400" /><span>TXT</span>
        </button>

        <button type="button" onClick={onCopyAll} className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
          {copiedId === 'all' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copiedId === 'all' ? 'Copied' : 'Copy All'}</span>
        </button>

        <button type="button" onClick={onClear} className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-rose-400 hover:text-rose-300 border border-rose-900/50 bg-rose-950/30 rounded cursor-pointer whitespace-nowrap ${BTN_FOCUS}`}>
          <Trash2 className="w-3.5 h-3.5" /><span>Clear</span>
        </button>
      </div>
    </div>
  )
}

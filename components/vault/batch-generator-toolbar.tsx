// components/vault/batch-generator-toolbar.tsx — Sticky action bar for batch wallet results (Check balance, Save selected, Export, Clear)
'use client'

import { Check, Copy, Download, Eye, EyeOff, PlusCircle, RefreshCw, Trash2 } from 'lucide-react'
import { HOURLY_CHECK_CAP } from '@/lib/rpc'

export const MAX_GENERATE_CHECK_PER_CLICK = 20

interface BatchGeneratorToolbarProps {
  totalCount: number
  selectedCount: number
  showAllSeeds: boolean
  copiedId: number | 'all' | null
  isUnlocked: boolean
  isGeneratorRunning: boolean
  isCheckingBalances: boolean
  hourlyRemaining: number
  onCheckSelectedBalances: () => void
  onToggleShowAllSeeds: () => void
  onCopyAll: () => void
  onExportCsv: () => void
  onExportTxt: () => void
  onSaveSelected: () => void
  onClear: () => void
}

const BTN_FOCUS =
  'transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70'

export const BatchGeneratorToolbar = ({
  totalCount,
  selectedCount,
  showAllSeeds,
  copiedId,
  isUnlocked,
  isGeneratorRunning,
  isCheckingBalances,
  hourlyRemaining,
  onCheckSelectedBalances,
  onToggleShowAllSeeds,
  onCopyAll,
  onExportCsv,
  onExportTxt,
  onSaveSelected,
  onClear,
}: BatchGeneratorToolbarProps): React.ReactElement => {
  const checkBatchCount = Math.min(selectedCount, MAX_GENERATE_CHECK_PER_CLICK, hourlyRemaining)
  const checkDisabled =
    selectedCount === 0 || isGeneratorRunning || isCheckingBalances || hourlyRemaining <= 0

  return (
    <div className="sticky top-14 z-10 flex flex-wrap items-center justify-between gap-2.5 p-3 bg-slate-950/95 backdrop-blur border border-slate-800 rounded-lg shadow-md">
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <span className="text-xs font-semibold text-slate-200 font-mono tabular-nums">
          {totalCount} Wallets ({selectedCount} ticked)
        </span>
        <button
          type="button"
          onClick={onToggleShowAllSeeds}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer ${BTN_FOCUS}`}
        >
          {showAllSeeds ? (
            <EyeOff className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Eye className="w-3.5 h-3.5 text-sky-400" />
          )}
          <span>{showAllSeeds ? 'Mask All' : 'Show All'}</span>
        </button>
        <span className="text-[11px] font-mono tabular-nums text-slate-400 bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
          RPC Quota: <strong className={hourlyRemaining > 0 ? 'text-sky-400' : 'text-rose-400'}>{hourlyRemaining}</strong>/{HOURLY_CHECK_CAP} checks/hr left
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-start sm:justify-end">
        <button
          type="button"
          disabled={checkDisabled}
          onClick={onCheckSelectedBalances}
          title={
            isGeneratorRunning
              ? 'Stop generator before checking balances'
              : hourlyRemaining <= 0
                ? 'Hourly cap of 60 balance checks reached'
                : selectedCount === 0
                  ? 'Tick up to 20 rows to check ETH, USDT & USDC balances'
                  : `Check ETH, USDT & USDC for ${checkBatchCount} ticked row(s) (max 20/click, addresses only)`
          }
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-100 bg-emerald-950/70 border border-emerald-500/50 hover:bg-emerald-900/60 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer ${BTN_FOCUS}`}
        >
          <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isCheckingBalances ? 'animate-spin motion-reduce:animate-none' : ''}`} />
          <span>
            {isCheckingBalances
              ? 'Checking...'
              : `Check balance (${checkBatchCount}/${MAX_GENERATE_CHECK_PER_CLICK})`}
          </span>
        </button>

        <button
          type="button"
          disabled={selectedCount === 0 || !isUnlocked}
          onClick={onSaveSelected}
          title={!isUnlocked ? 'Unlock vault to save selected wallets' : 'Save selected wallets to vault (untracked by default)'}
          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer ${BTN_FOCUS}`}
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>Save selected ({selectedCount})</span>
        </button>

        <button type="button" onClick={onExportCsv} className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer ${BTN_FOCUS}`}>
          <Download className="w-3 h-3 text-sky-400" /><span>Export CSV</span>
        </button>

        <button type="button" onClick={onExportTxt} className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer ${BTN_FOCUS}`}>
          <Download className="w-3 h-3 text-sky-400" /><span>Export TXT</span>
        </button>

        <button type="button" onClick={onCopyAll} className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer ${BTN_FOCUS}`}>
          {copiedId === 'all' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copiedId === 'all' ? 'Copied' : 'Copy All'}</span>
        </button>

        <button type="button" onClick={onClear} className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-400 hover:text-rose-300 border border-rose-900/50 bg-rose-950/20 rounded cursor-pointer ${BTN_FOCUS}`}>
          <Trash2 className="w-3.5 h-3.5" /><span>Clear</span>
        </button>
      </div>
    </div>
  )
}



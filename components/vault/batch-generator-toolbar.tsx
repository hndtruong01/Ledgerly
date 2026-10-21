// components/vault/batch-generator-toolbar.tsx — Action toolbar for batch wallet results
'use client'

import { Check, Copy, Download, Eye, EyeOff, PlusCircle, Trash2 } from 'lucide-react'

interface BatchGeneratorToolbarProps {
  totalCount: number
  selectedCount: number
  showAllSeeds: boolean
  copiedId: number | 'all' | null
  isUnlocked: boolean
  onToggleShowAllSeeds: () => void
  onCopyAll: () => void
  onExportCsv: () => void
  onExportTxt: () => void
  onSaveSelected: () => void
  onClear: () => void
}

export const BatchGeneratorToolbar = ({
  totalCount,
  selectedCount,
  showAllSeeds,
  copiedId,
  isUnlocked,
  onToggleShowAllSeeds,
  onCopyAll,
  onExportCsv,
  onExportTxt,
  onSaveSelected,
  onClear,
}: BatchGeneratorToolbarProps): React.ReactElement => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-950 border border-slate-800 rounded-lg">
      <div className="flex items-center gap-3">
        <span className="text-xs font-semibold text-slate-200">
          {totalCount} Wallets ({selectedCount} selected)
        </span>
        <button
          type="button"
          onClick={onToggleShowAllSeeds}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
        >
          {showAllSeeds ? <EyeOff className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5 text-sky-400" />}
          <span>{showAllSeeds ? 'Mask All' : 'Show All'}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCopyAll}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
        >
          {copiedId === 'all' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copiedId === 'all' ? 'Copied' : 'Copy All'}</span>
        </button>
        <button
          type="button"
          onClick={onExportCsv}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
        >
          <Download className="w-3 h-3 text-sky-400" />
          <span>CSV</span>
        </button>
        <button
          type="button"
          onClick={onExportTxt}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
        >
          <Download className="w-3 h-3 text-sky-400" />
          <span>TXT</span>
        </button>
        <button
          type="button"
          disabled={selectedCount === 0 || !isUnlocked}
          onClick={onSaveSelected}
          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>Save Selected ({selectedCount})</span>
        </button>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-400 hover:text-rose-300 border border-rose-900/50 bg-rose-950/20 rounded cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear</span>
        </button>
      </div>
    </div>
  )
}

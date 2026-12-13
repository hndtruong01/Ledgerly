// components/vault/vault-list-add-menu.tsx — Add button and dropdown menu for vault list toolbar
'use client'

import React from 'react'
import { ChevronDown, Eye, FileSpreadsheet, KeyRound, Plus, Sparkles } from 'lucide-react'

export interface VaultListAddMenuProps {
  isOpen: boolean
  onToggle: () => void
  onClose: () => void
  onOpenGenerateNew?: () => void
  onOpenImportSeed?: () => void
  onOpenImportWif: () => void
  onOpenImportKey: () => void
  onOpenAddAddress: () => void
  onOpenBulkImport?: () => void
}

export const VaultListAddMenu = ({
  isOpen,
  onToggle,
  onClose,
  onOpenGenerateNew,
  onOpenImportSeed,
  onOpenImportWif,
  onOpenImportKey,
  onOpenAddAddress,
  onOpenBulkImport,
}: VaultListAddMenuProps): React.ReactElement => (
  <div className="relative">
    <button
      type="button"
      onClick={onToggle}
      className="wallets-btn-press inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"
    >
      <Plus className="w-3.5 h-3.5" />
      <span>Add</span>
      <ChevronDown className="w-3 h-3" />
    </button>
    {isOpen && (
      <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:right-0 sm:mt-2 sm:w-56 max-w-[calc(100vw-1.5rem)] max-h-[75dvh] overflow-y-auto z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl py-1.5 text-xs">
        <button
          type="button"
          onClick={() => { onClose(); onOpenGenerateNew?.() }}
          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          <span>Generate new</span>
        </button>
        <button
          type="button"
          onClick={() => { onClose(); onOpenImportSeed?.() }}
          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
          <span>Import seed</span>
        </button>
        <button
          type="button"
          onClick={() => { onClose(); onOpenImportWif() }}
          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <KeyRound className="w-3.5 h-3.5 text-amber-400" />
          <span>Import WIF</span>
        </button>
        <button
          type="button"
          onClick={() => { onClose(); onOpenImportKey() }}
          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <KeyRound className="w-3.5 h-3.5 text-violet-400" />
          <span>Import private key</span>
        </button>
        <button
          type="button"
          onClick={() => { onClose(); onOpenAddAddress() }}
          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-sky-400" />
          <span>Add watch address</span>
        </button>
        <button
          type="button"
          onClick={() => { onClose(); (onOpenBulkImport ?? onOpenAddAddress)() }}
          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-400" />
          <span>Bulk import</span>
        </button>
      </div>
    )}
  </div>
)

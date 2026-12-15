// components/vault/vault-list-actions-menu.tsx — Actions button and overflow menu for vault list toolbar
'use client'

import React from 'react'
import { CheckSquare, CloudUpload, FileSpreadsheet, Layers, MoreHorizontal, RefreshCw, Trash2 } from 'lucide-react'

export interface VaultListActionsMenuProps {
  isOpen: boolean
  onToggle: () => void
  onClose: () => void
  isBitcoinOnlyFilter: boolean
  includeTokens: boolean
  onToggleIncludeTokens: (checked: boolean) => void
  visibleCount: number
  selectedCount: number
  isCheckingSelected?: boolean
  targetBatchLabel: string | null
  batchFilter: string
  isCheckingPageTypes?: boolean
  onSelectAllMatching: () => void
  onCheckSelected?: () => void
  onCheckSelectedTypes?: () => void
  onSelectBatch: () => void
  onExportScope?: () => void
  onCheckPageTypes?: () => void
  onOpenUploadSecrets?: () => void
  onOpenDeleteSelected: () => void
}

export const VaultListActionsMenu = ({
  isOpen,
  onToggle,
  onClose,
  isBitcoinOnlyFilter,
  includeTokens,
  onToggleIncludeTokens,
  visibleCount,
  selectedCount,
  isCheckingSelected = false,
  targetBatchLabel,
  batchFilter,
  isCheckingPageTypes = false,
  onSelectAllMatching,
  onCheckSelected,
  onCheckSelectedTypes,
  onSelectBatch,
  onExportScope,
  onCheckPageTypes,
  onOpenUploadSecrets,
  onOpenDeleteSelected,
}: VaultListActionsMenuProps): React.ReactElement => (
  <div className="relative">
    <button
      type="button"
      onClick={onToggle}
      aria-label="More actions"
      className="wallets-btn-press inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-md cursor-pointer"
    >
      <MoreHorizontal className="w-4 h-4 text-slate-300" />
      <span className="hidden sm:inline">Actions</span>
    </button>
    {isOpen && (
      <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:right-0 sm:mt-2 sm:w-64 max-w-[calc(100vw-1.5rem)] max-h-[78dvh] overflow-y-auto z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl py-1.5 text-xs divide-y divide-slate-800">
        <div className="py-1">
          {!isBitcoinOnlyFilter && (
            <label className="min-h-[44px] sm:min-h-0 px-3.5 py-2 flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeTokens}
                onChange={(e) => onToggleIncludeTokens(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
              />
              <span>Include tokens (EVM Multicall3)</span>
            </label>
          )}
          <button
            type="button"
            disabled={visibleCount === 0}
            onClick={() => { onClose(); onSelectAllMatching() }}
            className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <CheckSquare className="w-3.5 h-3.5 text-sky-400" />
            <span>Select all ({visibleCount} matching current filters)</span>
          </button>
          {onCheckSelected && (
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={() => { onClose(); onCheckSelected() }}
              className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-sky-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isCheckingSelected ? 'animate-spin' : ''}`} />
              <span>Check selected ({selectedCount} · batches of 50)</span>
            </button>
          )}
          {onCheckSelectedTypes && (
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={() => { onClose(); onCheckSelectedTypes() }}
              className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-indigo-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-indigo-400" />
              <span>Check types ({selectedCount} selected)</span>
            </button>
          )}
          <button
            type="button"
            disabled={!targetBatchLabel && visibleCount === 0}
            onClick={() => { onClose(); onSelectBatch() }}
            className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-sky-400" />
            <span>Select group{batchFilter !== 'all' ? ` (${batchFilter})` : ''}</span>
          </button>
          {onExportScope && (
            <button
              type="button"
              disabled={visibleCount === 0}
              onClick={() => { onClose(); onExportScope() }}
              className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Export {selectedCount > 0 ? `selected (${selectedCount})` : batchFilter !== 'all' ? `group (${batchFilter})` : 'all'}</span>
            </button>
          )}
          {onCheckPageTypes && (
            <button
              type="button"
              disabled={isCheckingPageTypes || visibleCount === 0}
              onClick={() => { onClose(); onCheckPageTypes() }}
              className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isCheckingPageTypes ? 'animate-spin' : ''}`} />
              <span>{isCheckingPageTypes ? 'Checking types…' : 'Check page types (max 50)'}</span>
            </button>
          )}
        </div>
        <div className="py-1">
          {onOpenUploadSecrets && (
            <button
              type="button"
              onClick={() => { onClose(); onOpenUploadSecrets() }}
              className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-emerald-300 hover:bg-slate-800 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5 text-emerald-400" />
              <span>Upload local secrets</span>
            </button>
          )}
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={() => { onClose(); onOpenDeleteSelected() }}
            className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-rose-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            <span>Delete selected ({selectedCount})</span>
          </button>
        </div>
      </div>
    )}
  </div>
)

// components/vault/vault-list-selection-bar.tsx — Multi-select bulk action toolbar for wallet list table
'use client'

import React from 'react'
import { CheckSquare, RefreshCw, XCircle } from 'lucide-react'
import { AddToListDropdown, MoveToListDropdown } from '@/components/vault/named-lists-selector'
import type { ManagedCheckProgress } from '@/lib/addresses/paged-check-runner'

export interface VaultListSelectionBarProps {
  visibleCount: number
  selectedCount: number
  allMatchingSelected: boolean
  onSelectAllMatching: () => void
  onClearSelection: () => void
  isCheckingSelected?: boolean
  checkSelectedProgress?: ManagedCheckProgress | null
  onCheckSelected?: () => void
  onCheckSelectedTypes?: () => void
  onCancelCheckSelected?: () => void
  onAddSelectedToList?: (listId: string) => void
  onMoveSelectedToList?: (listId: string) => void
  onExportScope?: () => void
  onOpenDeleteSelected: () => void
}

export const VaultListSelectionBar = ({
  visibleCount,
  selectedCount,
  allMatchingSelected,
  onSelectAllMatching,
  onClearSelection,
  isCheckingSelected = false,
  checkSelectedProgress = null,
  onCheckSelected,
  onCheckSelectedTypes,
  onCancelCheckSelected,
  onAddSelectedToList,
  onMoveSelectedToList,
  onExportScope,
  onOpenDeleteSelected,
}: VaultListSelectionBarProps): React.ReactElement | null => {
  if (selectedCount <= 0) return null

  return (
    <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-sky-500/40 bg-slate-950/95 backdrop-blur-xs text-xs">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <span className="inline-flex items-center gap-1.5 text-slate-200 font-mono font-semibold tabular-nums">
          <CheckSquare className="w-3.5 h-3.5 text-sky-400" />
          <span>{selectedCount} selected</span>
        </span>
        <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-sky-400 hover:text-sky-300 font-medium cursor-pointer select-none">
          <input
            type="checkbox"
            checked={allMatchingSelected}
            onChange={() => (allMatchingSelected ? onClearSelection() : onSelectAllMatching())}
            aria-label={`Select all (${visibleCount} matching current filters)`}
            className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => (allMatchingSelected ? onClearSelection() : onSelectAllMatching())}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center underline underline-offset-2 cursor-pointer"
          >
            Select all ({visibleCount} matching current filters)
          </button>
        </label>
        <button
          type="button"
          onClick={onClearSelection}
          className="min-h-[44px] sm:min-h-0 inline-flex items-center text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer"
        >
          Clear selection
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onAddSelectedToList && <AddToListDropdown disabled={false} onAddToList={onAddSelectedToList} />}
        {onMoveSelectedToList && <MoveToListDropdown disabled={false} onMoveToList={onMoveSelectedToList} />}
        {isCheckingSelected && checkSelectedProgress && (
          <span className="px-2 py-0.5 rounded bg-slate-900 border border-sky-500/40 font-mono text-[11px] text-sky-200 tabular-nums">
            {checkSelectedProgress.progressLine} (Batch {checkSelectedProgress.currentBatch}/{checkSelectedProgress.totalBatches})
          </span>
        )}
        {onCheckSelected && (
          <button
            type="button"
            onClick={onCheckSelected}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-950/80 border border-sky-500/40 text-sky-200 hover:bg-sky-900/70 font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isCheckingSelected ? 'animate-spin' : ''}`} />
            <span>{isCheckingSelected && checkSelectedProgress ? checkSelectedProgress.progressLine : `Check selected (${selectedCount})`}</span>
          </button>
        )}
        {onCheckSelectedTypes && (
          <button
            type="button"
            onClick={onCheckSelectedTypes}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-indigo-950/80 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-900/70 font-medium cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Check types ({selectedCount})</span>
          </button>
        )}
        {isCheckingSelected && onCancelCheckSelected && (
          <button
            type="button"
            onClick={onCancelCheckSelected}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-950/80 border border-rose-500/50 text-rose-200 hover:bg-rose-900/70 font-medium cursor-pointer"
          >
            <XCircle className="w-3 h-3" />
            <span>Cancel</span>
          </button>
        )}
        {onExportScope && (
          <button
            type="button"
            onClick={onExportScope}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center px-2.5 py-1 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/70 font-medium cursor-pointer"
          >
            Export ({selectedCount})
          </button>
        )}
        <button
          type="button"
          onClick={onOpenDeleteSelected}
          className="min-h-[44px] sm:min-h-0 inline-flex items-center px-2.5 py-1 rounded bg-rose-950/80 border border-rose-500/40 text-rose-200 hover:bg-rose-900/70 font-medium cursor-pointer"
        >
          Delete ({selectedCount})
        </button>
      </div>
    </div>
  )
}

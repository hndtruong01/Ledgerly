// components/vault/vanity-pattern-bulk-actions.tsx — Multi-select action bar (filtered select-all, delete, duplicate, move-to-group, enable/disable, export, bulk paste)
'use client'

import React from 'react'
import { ClipboardPaste, CopyPlus, Download, Power, PowerOff, Trash2 } from 'lucide-react'
import { MAX_VANITY_PATTERNS, type VanityTargetGroup } from '@/lib/vanity-rules'

interface VanityPatternBulkActionsProps {
  totalPatterns: number
  filteredCount: number
  selectedCount: number
  allFilteredSelected: boolean
  targetGroups: readonly VanityTargetGroup[]
  bulkPasteOpen: boolean
  exportNotice: string | null
  disabled?: boolean
  onToggleSelectFiltered: () => void
  onClearSelection: () => void
  onBulkDelete: () => void
  onBulkDuplicate: () => void
  onBulkMoveGroup: (selectionValue: string) => void
  onBulkSetDisabled: (disabled: boolean) => void
  onToggleBulkPaste: () => void
  onExportText: () => void
}

export const VanityPatternBulkActions = ({
  totalPatterns, filteredCount, selectedCount, allFilteredSelected, targetGroups,
  bulkPasteOpen, exportNotice, disabled = false,
  onToggleSelectFiltered, onClearSelection, onBulkDelete, onBulkDuplicate,
  onBulkMoveGroup, onBulkSetDisabled, onToggleBulkPaste, onExportText,
}: VanityPatternBulkActionsProps): React.ReactElement => {
  const hasSel = selectedCount > 0
  const atCap = totalPatterns >= MAX_VANITY_PATTERNS

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-md border border-slate-800 bg-slate-900/60 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-[11px] text-slate-200 cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            disabled={disabled || filteredCount === 0}
            checked={filteredCount > 0 && allFilteredSelected}
            onChange={onToggleSelectFiltered}
            aria-label="Select all filtered patterns"
            className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
          />
          <span>Select filtered ({filteredCount})</span>
        </label>

        {hasSel && (
          <>
            <span className="font-mono text-[11px] text-sky-300 tabular-nums">{selectedCount} selected</span>
            <button type="button" onClick={onClearSelection} className="min-h-[44px] sm:min-h-0 px-2 text-[11px] text-slate-400 hover:text-white whitespace-nowrap cursor-pointer">
              Clear
            </button>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {hasSel && (
          <>
            <button type="button" disabled={disabled} onClick={() => onBulkSetDisabled(false)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] rounded border border-slate-700 bg-slate-950 text-emerald-300 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
              <Power className="w-3 h-3" /><span>Enable</span>
            </button>
            <button type="button" disabled={disabled} onClick={() => onBulkSetDisabled(true)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] rounded border border-slate-700 bg-slate-950 text-amber-300 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
              <PowerOff className="w-3 h-3" /><span>Disable</span>
            </button>
            <button type="button" disabled={disabled || atCap} onClick={onBulkDuplicate} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
              <CopyPlus className="w-3 h-3" /><span>Duplicate</span>
            </button>
            <select
              aria-label="Move selected patterns to target group"
              disabled={disabled}
              value=""
              onChange={(e) => { if (e.target.value !== '') onBulkMoveGroup(e.target.value) }}
              className="min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-[11px] bg-slate-950 border border-slate-700 rounded text-slate-200 max-w-full sm:max-w-[140px]"
            >
              <option value="" disabled>Move to group…</option>
              <option value="standalone">Standalone (OR)</option>
              {targetGroups.map((g) => <option key={g.id} value={g.id}>Target: {g.label}</option>)}
              <option value="__new__">+ New Target…</option>
            </select>
            <button type="button" disabled={disabled} onClick={onBulkDelete} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] rounded border border-rose-700/60 bg-rose-950/40 text-rose-200 hover:bg-rose-900/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
              <Trash2 className="w-3 h-3" /><span>Delete</span>
            </button>
          </>
        )}

        <button
          type="button"
          aria-expanded={bulkPasteOpen}
          disabled={disabled}
          onClick={onToggleBulkPaste}
          className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 cursor-pointer ${
            bulkPasteOpen ? 'border-sky-500/60 bg-sky-950/50 text-sky-200' : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
          }`}
        >
          <ClipboardPaste className="w-3 h-3" /><span>Bulk Paste</span>
        </button>

        <button
          type="button"
          disabled={disabled || totalPatterns === 0}
          onClick={onExportText}
          className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3 h-3" /><span>Export</span>
        </button>

        {exportNotice && <span className="text-[11px] font-mono text-emerald-300">{exportNotice}</span>}
      </div>
    </div>
  )
}

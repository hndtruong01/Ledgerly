// components/vault/pick-from-wallets-quick-select.tsx — Compact quick-select row (All, Top 5/10/20, Top N, Clear) with selected/total count and cap notice
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import type { PickableWalletOption } from '@/lib/pickable-wallets'
import {
  computeQuickSelectPlan,
  countSelectedVisibleOptions,
  parseCustomTopCount,
  QUICK_SELECT_TOP_PRESETS,
} from '@/lib/vanity-plan/quick-select'

export interface PickFromWalletsQuickSelectProps {
  visibleOptions: readonly PickableWalletOption[]
  selectedAddresses: readonly string[]
  maxSelect?: number
  disabled?: boolean
  onBulkAdd: (walletsToAdd: readonly PickableWalletOption[]) => void
  onBulkRemove?: (addressesToRemove: readonly string[]) => void
  onClear?: () => void
}

export const PickFromWalletsQuickSelect = ({
  visibleOptions,
  selectedAddresses,
  maxSelect,
  disabled = false,
  onBulkAdd,
  onBulkRemove,
  onClear,
}: PickFromWalletsQuickSelectProps): React.ReactElement => {
  const [customTopInput, setCustomTopInput] = useState<string>('')
  const [notice, setNotice] = useState<string | null>(null)

  const counts = useMemo(
    () => countSelectedVisibleOptions(visibleOptions, selectedAddresses),
    [visibleOptions, selectedAddresses],
  )
  const parsedCustomTop = useMemo(() => parseCustomTopCount(customTopInput), [customTopInput])

  useEffect(() => {
    setNotice(null)
  }, [visibleOptions])

  const selectedVisibleAddresses = useMemo(() => {
    const selectedSet = new Set(selectedAddresses.map((a) => a.trim().toLowerCase()).filter(Boolean))
    return visibleOptions
      .filter((o) => selectedSet.has(o.address.trim().toLowerCase()))
      .map((o) => o.address)
  }, [visibleOptions, selectedAddresses])

  const applySelection = (mode: 'all' | 'top', count?: number): void => {
    if (disabled || visibleOptions.length === 0) return
    const result = computeQuickSelectPlan({
      visibleOptions,
      selectedAddresses,
      mode,
      count,
      maxSelect,
    })
    if (result.toAdd.length > 0) onBulkAdd(result.toAdd)
    setNotice(result.notice)
  }

  const handleApplyCustomTop = (): void => {
    if (parsedCustomTop === null) return
    applySelection('top', parsedCustomTop)
  }

  const handleClear = (): void => {
    if (disabled) return
    if (onBulkRemove) {
      if (selectedVisibleAddresses.length === 0) return
      setNotice(null)
      onBulkRemove(selectedVisibleAddresses)
      return
    }
    if (selectedAddresses.length === 0) return
    setNotice(null)
    onClear?.()
  }

  const hasVisible = counts.totalVisible > 0
  const canClear = onBulkRemove ? selectedVisibleAddresses.length > 0 : selectedAddresses.length > 0

  return (
    <div className="px-2 py-1.5 border-b border-slate-800 bg-slate-900/60 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={disabled || !hasVisible}
            onClick={() => applySelection('all')}
            className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-sky-500/40 bg-sky-950/50 text-[10px] font-mono font-semibold text-sky-200 hover:bg-sky-900/60 disabled:opacity-40 cursor-pointer"
          >
            All
          </button>
          {QUICK_SELECT_TOP_PRESETS.map((n) => (
            <button
              key={n}
              type="button"
              disabled={disabled || !hasVisible}
              onClick={() => applySelection('top', n)}
              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] font-mono text-slate-200 hover:border-sky-500/50 hover:text-sky-200 disabled:opacity-40 cursor-pointer"
            >
              Top {n}
            </button>
          ))}
          <div className="inline-flex items-stretch rounded border border-slate-700 bg-slate-950 overflow-hidden min-h-[44px] sm:min-h-0">
            <input
              type="text"
              inputMode="numeric"
              value={customTopInput}
              disabled={disabled || !hasVisible}
              onChange={(e) => setCustomTopInput(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleApplyCustomTop()
                }
              }}
              placeholder="Top N"
              aria-label="Custom Top N count"
              className="w-14 sm:w-11 px-1.5 py-0.5 bg-transparent text-base sm:text-[10px] font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none tabular-nums"
            />
            <button
              type="button"
              disabled={disabled || !hasVisible || parsedCustomTop === null}
              onClick={handleApplyCustomTop}
              aria-label="Apply custom Top N selection"
              className="px-2.5 sm:px-1.5 py-0.5 border-l border-slate-700 bg-slate-900 text-[10px] font-mono text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              Go
            </button>
          </div>
          {(onBulkRemove || onClear) && (
            <button
              type="button"
              disabled={disabled || !canClear}
              onClick={handleClear}
              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] font-mono text-rose-300 hover:border-rose-500/50 hover:bg-rose-950/40 disabled:opacity-40 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
        <span
          className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0"
          title={`${counts.selectedVisible} selected in current view (${selectedAddresses.length} total in plan) out of ${counts.totalVisible} visible`}
        >
          <strong className="text-sky-300">{counts.selectedVisible}</strong> / {counts.totalVisible}
        </span>
      </div>
      {notice && (
        <div role="status" className="flex items-center gap-1 text-[10px] font-mono text-amber-300">
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
    </div>
  )
}

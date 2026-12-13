// components/vault/storage-limit-banner.tsx — Approaching storage limit banner (90% threshold), soft-limit save confirmation modal, and low-specialness auto-save pause modal
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Database, PauseCircle, Play, Settings, X } from 'lucide-react'
import { buildUnifiedRows } from '@/components/vault/wallet-balance-types'
import {
  computeStorageBreakdown,
  readStorageManagementConfig,
  STORAGE_BANNER_DISMISSED_KEY,
} from '@/lib/storage-management'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export const StorageLimitBanner = (): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const [dismissedCount, setDismissedCount] = useState<number | null>(null)
  const [config] = useState(() => readStorageManagementConfig())

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_BANNER_DISMISSED_KEY)
      if (raw) setDismissedCount(Number(raw) || null)
    } catch {}
  }, [])

  const rows = useMemo(() => buildUnifiedRows(wallets, trackedAddresses), [wallets, trackedAddresses])
  const summary = useMemo(
    () => computeStorageBreakdown({ rows, wallets, trackedAddresses, config }),
    [rows, wallets, trackedAddresses, config]
  )

  if (!summary.isApproachingLimit || dismissedCount === summary.totalCount) return null

  const handleDismiss = (): void => {
    setDismissedCount(summary.totalCount)
    try {
      window.localStorage.setItem(STORAGE_BANNER_DISMISSED_KEY, String(summary.totalCount))
    } catch {}
  }

  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-xs ${
        summary.isExceedingLimit
          ? 'bg-rose-950/50 border-rose-500/60 text-rose-200'
          : 'bg-amber-950/40 border-amber-500/50 text-amber-200'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <AlertTriangle className={`w-4 h-4 shrink-0 ${summary.isExceedingLimit ? 'text-rose-400' : 'text-amber-400'}`} />
        <span className="font-medium">
          Approaching storage limit ({summary.totalCount.toLocaleString()}/{summary.softLimit.toLocaleString()} wallets) — consider cleanup
        </span>
        <span className="font-mono text-[11px] opacity-80">
          (Funded: {summary.fundedCount} · Tracked: {summary.trackedCount} · Cleanup eligible: {summary.cleanupEligibleCount} · Est. DB: {summary.estimatedSizeFormatted})
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/settings#storage-management"
          className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-semibold bg-slate-950 border border-slate-700 text-sky-300 hover:text-sky-200"
        >
          <Settings className="w-3 h-3 shrink-0" />
          <span>Review Cleanup Suggestions ({summary.cleanupEligibleCount})</span>
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss storage limit banner"
          className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )
}

export const SoftLimitSaveConfirmModal = ({
  open,
  currentCount,
  addingCount,
  softLimit,
  onSaveAnyway,
  onCancel,
}: {
  open: boolean
  currentCount: number
  addingCount: number
  softLimit: number
  onSaveAnyway: () => void
  onCancel: () => void
}): React.ReactElement | null => {
  if (!open) return null
  const projected = currentCount + addingCount
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-amber-500/50 bg-slate-950 p-4 sm:p-5 shadow-2xl space-y-4">
        <div className="flex items-start gap-2.5">
          <Database className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Storage Soft Limit Reached</h3>
            <p className="text-xs text-slate-400">
              Saving {addingCount.toLocaleString()} wallet{addingCount === 1 ? '' : 's'} will bring your account to{' '}
              <strong className="font-mono text-amber-300">{projected.toLocaleString()}</strong> /{' '}
              <strong className="font-mono text-slate-200">{softLimit.toLocaleString()}</strong> configured soft limit.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSaveAnyway}
            className="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md cursor-pointer"
          >
            Save anyway
          </button>
        </div>
      </div>
    </div>
  )
}

export const LowSpecialnessAutoSavePauseModal = ({
  open,
  lowSpecialnessCount,
  thresholdCount,
  specialnessCutoff,
  onContinueAutoSave,
  onDisableAutoSave,
}: {
  open: boolean
  lowSpecialnessCount: number
  thresholdCount: number
  specialnessCutoff: number
  onContinueAutoSave: () => void
  onDisableAutoSave: () => void
}): React.ReactElement | null => {
  if (!open) return null
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-sky-500/50 bg-slate-950 p-4 sm:p-5 shadow-2xl space-y-4">
        <div className="flex items-start gap-2.5">
          <PauseCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-100">
              Auto-Save Paused: {lowSpecialnessCount.toLocaleString()} Low-Specialness Results
            </h3>
            <p className="text-xs text-slate-300">
              This run has produced more than <strong className="font-mono text-amber-300">{thresholdCount}</strong> wallets with a Specialness Score below{' '}
              <strong className="font-mono text-sky-300">{specialnessCutoff}/100</strong> while Auto-Save is ON.
            </p>
            <p className="text-[11px] text-slate-400">
              Confirm whether to continue auto-saving all low-specialness wallets or pause Auto-Save for the rest of this run.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onDisableAutoSave}
            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer"
          >
            Stop Auto-Save (Keep Manual)
          </button>
          <button
            type="button"
            onClick={onContinueAutoSave}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Continue Auto-Saving</span>
          </button>
        </div>
      </div>
    </div>
  )
}

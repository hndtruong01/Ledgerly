// components/vault/batches-cleanup-bar.tsx — Batches registry cards (count, funded count, backup status, Export backup) and Watch-only batch Cleanup dialog
'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Layers, ShieldAlert, Sparkles, Trash2, X } from 'lucide-react'
import { hasPositiveBalance, type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { type CleanupBatchGroup, downloadCleanupAddressesCsv, groupWatchOnlyBatchCleanupCandidates } from '@/lib/batch-registry'
import type { WalletBatchRecord } from '@/types/wallet'

interface BatchesCleanupBarProps {
  batches: WalletBatchRecord[]
  allRows: UnifiedWalletRow[]
  balances: Record<string, RowBalanceState>
  activeBatchFilter: string
  onSelectBatchFilter: (batchTag: string) => void
  onExportBackup: (batchId?: string) => void
  onConfirmCleanupDelete: (rowsToDelete: UnifiedWalletRow[]) => void
}

export const BatchesCleanupBar = ({
  batches, allRows, balances, activeBatchFilter, onSelectBatchFilter, onExportBackup, onConfirmCleanupDelete,
}: BatchesCleanupBarProps): React.ReactElement => {
  const [cleanupOpen, setCleanupOpen] = useState<boolean>(false)
  const [deleteTyped, setDeleteTyped] = useState<string>('')
  const [csvExported, setCsvExported] = useState<boolean>(false)

  const enrichedBatches = useMemo(() => {
    const map = new Map<string, WalletBatchRecord & { fundedCount: number; liveCount: number }>()
    for (const b of batches) {
      map.set(b.id, { ...b, fundedCount: 0, liveCount: 0 })
    }
    for (const r of allRows) {
      if (!r.hasSecret && r.walletType === 'watch') continue
      const key = r.batchId || r.batchTag
      const isFunded = hasPositiveBalance(balances[r.rowKey])
      const existing = map.get(key)
      if (existing) {
        existing.liveCount += 1
        if (isFunded) existing.fundedCount += 1
      } else {
        map.set(key, {
          id: key,
          name: r.batchTag || key,
          createdAt: r.createdAt,
          count: 1,
          liveCount: 1,
          fundedCount: isFunded ? 1 : 0,
          secretType: r.walletType === 'key' ? 'key' : 'seed',
          chainFamily: r.chainFamily,
          ...(r.addressType ? { addressType: r.addressType } : {}),
          backupStatus: r.exportedAt ? 'exported' : 'not_backed_up',
          exportedAt: r.exportedAt ?? null,
        })
      }
    }
    return Array.from(map.values()).map((item) => ({
      ...item,
      count: Math.max(item.liveCount, item.count),
    }))
  }, [batches, allRows, balances])

  const cleanupGroups: CleanupBatchGroup[] = useMemo(
    () => groupWatchOnlyBatchCleanupCandidates(allRows, balances),
    [allRows, balances]
  )
  const cleanupRows = useMemo(() => cleanupGroups.flatMap((g) => g.rows), [cleanupGroups])
  const protectedCount = useMemo(
    () => allRows.filter((r) => r.hasSecret || hasPositiveBalance(balances[r.rowKey])).length,
    [allRows, balances]
  )

  const handleOpenCleanup = (): void => {
    setDeleteTyped('')
    setCsvExported(false)
    setCleanupOpen(true)
  }

  const handleExportCsvFirst = (): void => {
    downloadCleanupAddressesCsv(cleanupRows)
    setCsvExported(true)
  }

  const handleConfirmCleanup = (): void => {
    if (deleteTyped !== 'DELETE' || cleanupRows.length === 0) return
    onConfirmCleanupDelete(cleanupRows)
    setDeleteTyped('')
    setCleanupOpen(false)
  }

  return (
    <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/60 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
            <Layers className="w-4 h-4 text-sky-400" />
            <span>Batches Registry ({enrichedBatches.length})</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-mono rounded bg-sky-950/70 text-sky-300 border border-sky-500/40">
            <ShieldAlert className="w-3 h-3 text-sky-400 shrink-0" />
            <span>Secret on this device only · Metadata syncs to MongoDB</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenCleanup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-200 bg-amber-950/70 hover:bg-amber-900/70 border border-amber-500/50 rounded-md cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Cleanup Watch-only Batch Wallets ({cleanupRows.length})</span>
          </button>
        </div>
      </div>

      {enrichedBatches.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {enrichedBatches.slice(0, 6).map((b) => {
            const isExported = b.backupStatus === 'exported' && Boolean(b.exportedAt)
            const isSelected = activeBatchFilter === b.name || activeBatchFilter === b.id
            return (
              <div
                key={b.id}
                className={`p-3 rounded-md border transition-colors flex flex-col justify-between gap-2 ${
                  isSelected ? 'border-sky-500/70 bg-sky-950/20' : 'border-slate-800 bg-slate-900/70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectBatchFilter(isSelected ? 'all' : b.name)}
                    className="text-left group cursor-pointer min-w-0"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold text-slate-100 group-hover:text-sky-300 truncate">{b.name}</span>
                      <span className="text-[10px] font-mono text-slate-400">({b.id})</span>
                      <span className={`px-1.5 py-0.2 text-[10px] font-mono uppercase rounded border ${b.secretType === 'key' ? 'bg-violet-500/15 text-violet-300 border-violet-500/40' : 'bg-sky-500/15 text-sky-300 border-sky-500/40'}`}>
                        {b.secretType}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                      Count: <strong className="text-slate-200">{b.count}</strong> · Funded: <strong className={b.fundedCount > 0 ? 'text-emerald-400' : 'text-slate-400'}>{b.fundedCount}</strong>
                    </p>
                  </button>

                  {isExported ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 shrink-0">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      <span>Exported {new Date(b.exportedAt!).toLocaleDateString()}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-semibold rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0">
                      Not backed up
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 text-[11px]">
                  <span className="text-slate-500 font-mono truncate">Created {new Date(b.createdAt).toLocaleDateString()}</span>
                  <button
                    type="button"
                    onClick={() => onExportBackup(b.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer shrink-0"
                  >
                    <Download className="w-3 h-3" />
                    <span>Export backup</span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {cleanupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4" role="dialog" aria-modal="true" aria-labelledby="batch-cleanup-title">
          <div className="w-full max-w-xl rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <h3 id="batch-cleanup-title" className="text-sm font-semibold text-slate-100">
                  Cleanup Watch-Only Batch Wallets (Zero or Unknown Balance)
                </h3>
              </div>
              <button type="button" onClick={() => setCleanupOpen(false)} aria-label="Close cleanup dialog" className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto text-xs">
              <div className="p-3 rounded-md border border-emerald-500/40 bg-emerald-950/25 text-emerald-200 space-y-1">
                <p className="font-semibold">Safety Guarantee: Secrets &amp; Funded Wallets Never Touched</p>
                <p className="text-emerald-300/90">
                  Protected wallets excluded: <strong className="font-mono">{protectedCount}</strong> (any wallet with a stored secret or Funded balance is strictly skipped). Preview count eligible for cleanup: <strong className="font-mono text-amber-300">{cleanupRows.length}</strong> Watch-only batch wallet(s).
                </p>
              </div>

              {cleanupGroups.length === 0 ? (
                <div className="p-6 text-center text-slate-400 border border-dashed border-slate-800 rounded-md">
                  No Watch-only batch wallets with zero or unknown balance found.
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <span className="font-medium text-slate-300 block">Grouped by Batch (Preview Count: {cleanupRows.length}):</span>
                    <div className="max-h-44 overflow-y-auto border border-slate-800 rounded-md bg-slate-950 divide-y divide-slate-800/80 font-mono">
                      {cleanupGroups.map((g) => (
                        <div key={g.batchKey} className="px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-slate-200 truncate">{g.batchName}</span>
                          <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-500/40 text-amber-300 tabular-nums shrink-0">
                            {g.rows.length} Watch-only (0 / unknown)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-md bg-slate-950 border border-slate-800">
                    <span className="text-slate-300">Step 1: Export CSV of addresses before deleting</span>
                    <button
                      type="button"
                      onClick={handleExportCsvFirst}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/80 hover:bg-sky-900/80 border border-sky-500/50 rounded cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
                      <span>{csvExported ? 'CSV Exported ✓ (Download Again)' : `Export CSV of ${cleanupRows.length} Addresses`}</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="cleanup-delete-input" className="block text-slate-300 font-medium">
                      Step 2: Type <code className="font-mono text-rose-400 font-bold">DELETE</code> to remove {cleanupRows.length} Watch-only batch wallet(s) (with 10-second Undo):
                    </label>
                    <input
                      id="cleanup-delete-input"
                      type="text"
                      value={deleteTyped}
                      onChange={(e) => setDeleteTyped(e.target.value)}
                      placeholder="Type DELETE"
                      className="w-full px-3 py-2 font-mono text-xs bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button type="button" onClick={() => setCleanupOpen(false)} className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={cleanupRows.length === 0 || deleteTyped !== 'DELETE'}
                  onClick={handleConfirmCleanup}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-rose-400 hover:bg-rose-300 disabled:opacity-40 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete {cleanupRows.length} Watch-only Batch Wallets</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

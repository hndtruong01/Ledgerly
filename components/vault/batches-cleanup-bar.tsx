// components/vault/batches-cleanup-bar.tsx — Batches registry sortable table (count, funded count, backup status, Export backup) and Watch-only batch Cleanup dialog
'use client'
import { useMemo, useState } from 'react'
import { formatVietnamDisplayDateTime, toVietnamDateKey } from '@/lib/vietnam-time'
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Layers, ShieldAlert, Sparkles, Trash2, X } from 'lucide-react'
import { SortableColumnHeader, useSortableTable } from '@/components/ui/sortable-table'
import { hasPositiveBalance, type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { type CleanupBatchGroup, downloadCleanupAddressesCsv, groupWatchOnlyBatchCleanupCandidates } from '@/lib/batch-registry'
import {
  compareDates,
  compareNumbers,
  compareStrings,
  parseSortParam,
  serializeSortParam,
  type SortColumnComparatorMap,
  type TableSortState,
} from '@/lib/sortable-table'
import type { WalletBatchRecord } from '@/types/wallet'

interface BatchesCleanupBarProps {
  batches: WalletBatchRecord[]
  allRows: UnifiedWalletRow[]
  balances: Record<string, RowBalanceState>
  activeBatchFilter: string
  onSelectBatchFilter: (batchTag: string) => void
  sortParam?: string
  onSortParamChange?: (next: string) => void
  onExportBackup: (batchId?: string) => void
  onConfirmCleanupDelete: (rowsToDelete: UnifiedWalletRow[]) => void
}

type EnrichedBatchRow = WalletBatchRecord & { fundedCount: number; liveCount: number }
type BatchSortColumn = 'name' | 'secretType' | 'count' | 'fundedCount' | 'backupStatus' | 'createdAt'

const BATCH_SORT_COLUMNS: readonly BatchSortColumn[] = ['name', 'secretType', 'count', 'fundedCount', 'backupStatus', 'createdAt']
const DEFAULT_BATCH_SORT: TableSortState<BatchSortColumn> = { column: 'createdAt', direction: 'desc' }

const BATCH_COMPARATORS: SortColumnComparatorMap<EnrichedBatchRow, BatchSortColumn> = {
  name: (a, b) => compareStrings(a.name, b.name),
  secretType: (a, b) => compareStrings(a.secretType, b.secretType),
  count: (a, b) => compareNumbers(a.count, b.count),
  fundedCount: (a, b) => compareNumbers(a.fundedCount, b.fundedCount),
  backupStatus: (a, b) => compareStrings(a.backupStatus, b.backupStatus),
  createdAt: (a, b) => compareDates(a.createdAt, b.createdAt),
}

export const BatchesCleanupBar = ({
  batches, allRows, balances, activeBatchFilter, onSelectBatchFilter, sortParam, onSortParamChange, onExportBackup, onConfirmCleanupDelete,
}: BatchesCleanupBarProps): React.ReactElement => {
  const [cleanupOpen, setCleanupOpen] = useState<boolean>(false)
  const [deleteTyped, setDeleteTyped] = useState<string>('')
  const [csvExported, setCsvExported] = useState<boolean>(false)
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(new Set())

  const enrichedBatches = useMemo((): EnrichedBatchRow[] => {
    const map = new Map<string, EnrichedBatchRow>()
    for (const b of batches) map.set(b.id, { ...b, fundedCount: 0, liveCount: 0 })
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
          id: key, name: r.batchTag || key, createdAt: r.createdAt, count: 1, liveCount: 1,
          fundedCount: isFunded ? 1 : 0, secretType: r.walletType === 'key' ? 'key' : 'seed',
          chainFamily: r.chainFamily, ...(r.addressType ? { addressType: r.addressType } : {}),
          backupStatus: r.exportedAt ? 'exported' : 'not_backed_up', exportedAt: r.exportedAt ?? null,
        })
      }
    }
    return Array.from(map.values()).map((item) => ({ ...item, count: Math.max(item.liveCount, item.count) }))
  }, [batches, allRows, balances])

  const parsedSort = useMemo(
    () => (sortParam ? parseSortParam(sortParam, BATCH_SORT_COLUMNS, DEFAULT_BATCH_SORT) : undefined),
    [sortParam]
  )

  const { sortedRows, sortState, toggleSort } = useSortableTable<EnrichedBatchRow, BatchSortColumn>({
    rows: enrichedBatches,
    comparators: BATCH_COMPARATORS,
    defaultSort: DEFAULT_BATCH_SORT,
    sortState: parsedSort,
    onSortChange: onSortParamChange ? (next) => onSortParamChange(serializeSortParam(next)) : undefined,
  })

  const allSelected = sortedRows.length > 0 && sortedRows.every((b) => selectedBatchIds.has(b.id))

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
    setDeleteTyped(''); setCsvExported(false); setCleanupOpen(true)
  }

  const handleExportCsvFirst = (): void => {
    downloadCleanupAddressesCsv(cleanupRows)
    setCsvExported(true)
  }

  const handleConfirmCleanup = (): void => {
    if (deleteTyped !== 'DELETE' || cleanupRows.length === 0) return
    onConfirmCleanupDelete(cleanupRows)
    setDeleteTyped(''); setCleanupOpen(false)
  }

  return (
    <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/60 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
            <Layers className="w-4 h-4 text-sky-400" />
            <span>Batches Registry ({sortedRows.length})</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-mono rounded bg-sky-950/70 text-sky-300 border border-sky-500/40">
            <ShieldAlert className="w-3 h-3 text-sky-400 shrink-0" />
            <span>Secret on this device only · Metadata syncs to MongoDB</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sortedRows.length > 0 && (
            <button type="button" onClick={() => setSelectedBatchIds(allSelected ? new Set() : new Set(sortedRows.map((b) => b.id)))} className="min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded-md cursor-pointer">
              {allSelected ? `Deselect all (${selectedBatchIds.size})` : `Select all (${sortedRows.length})`}
            </button>
          )}
          {selectedBatchIds.size > 0 && (
            <button type="button" onClick={() => { for (const id of selectedBatchIds) onExportBackup(id) }} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer">
              <Download className="w-3.5 h-3.5" /><span>Export selected ({selectedBatchIds.size})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenCleanup}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-200 bg-amber-950/70 hover:bg-amber-900/70 border border-amber-500/50 rounded-md cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Cleanup Watch-only Batch Wallets ({cleanupRows.length})</span>
          </button>
        </div>
      </div>

      {sortedRows.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 font-mono border border-slate-800 rounded-md">
          No batches registered yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900/60">
          <table className="w-full min-w-[600px] md:min-w-0 text-left border-collapse text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/80 font-sans">
                <th className="py-2.5 px-2.5 w-8">
                  <input type="checkbox" aria-label="Select all batches" checked={allSelected} onChange={() => setSelectedBatchIds(allSelected ? new Set() : new Set(sortedRows.map((b) => b.id)))} title="Select all batches" className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
                </th>
                <SortableColumnHeader column="name" label="Batch Name" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="secretType" label="Type" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="count" label="Count" align="right" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="fundedCount" label="Funded" align="right" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="backupStatus" label="Backup Status" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="createdAt" label="Created" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {sortedRows.map((b) => {
                const isExported = b.backupStatus === 'exported' && Boolean(b.exportedAt)
                const isSelected = activeBatchFilter === b.name || activeBatchFilter === b.id
                const isRowChecked = selectedBatchIds.has(b.id)
                return (
                  <tr key={b.id} className={isSelected || isRowChecked ? 'bg-sky-950/25' : 'hover:bg-slate-900/50'}>
                    <td className="py-2.5 px-2.5 w-8">
                      <input type="checkbox" aria-label={`Select batch ${b.name}`} checked={isRowChecked} onChange={() => setSelectedBatchIds((prev) => { const n = new Set(prev); if (n.has(b.id)) n.delete(b.id); else n.add(b.id); return n })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => onSelectBatchFilter(isSelected ? 'all' : b.name)}
                        className="text-left group cursor-pointer"
                      >
                        <span className="font-semibold text-slate-100 group-hover:text-sky-300 font-sans">{b.name}</span>
                        <span className="ml-1.5 text-[10px] text-slate-400">({b.id})</span>
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-1.5 py-0.5 text-[10px] uppercase rounded border ${b.secretType === 'key' ? 'bg-violet-500/15 text-violet-300 border-violet-500/40' : 'bg-sky-500/15 text-sky-300 border-sky-500/40'}`}>
                        {b.secretType}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-200 font-semibold">{b.count}</td>
                    <td className={`py-2.5 px-3 text-right tabular-nums font-semibold ${b.fundedCount > 0 ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {b.fundedCount}
                    </td>
                    <td className="py-2.5 px-3">
                      {isExported && b.exportedAt ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          <span>Exported {toVietnamDateKey(b.exportedAt)}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                          Not backed up
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-400" title={b.createdAt}>{formatVietnamDisplayDateTime(b.createdAt)}</td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onExportBackup(b.id)}
                        className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-sans font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>Export backup</span>
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {cleanupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="batch-cleanup-title">
          <div className="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-800 bg-slate-950 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <h3 id="batch-cleanup-title" className="text-sm font-semibold text-slate-100">
                  Cleanup Watch-Only Batch Wallets (Zero or Unknown Balance)
                </h3>
              </div>
              <button type="button" onClick={() => setCleanupOpen(false)} aria-label="Close cleanup dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto text-xs">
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
                      className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/80 hover:bg-sky-900/80 border border-sky-500/50 rounded cursor-pointer"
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
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 font-mono text-base sm:text-xs bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button type="button" onClick={() => setCleanupOpen(false)} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={cleanupRows.length === 0 || deleteTyped !== 'DELETE'}
                  onClick={handleConfirmCleanup}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-rose-400 hover:bg-rose-300 disabled:opacity-40 rounded cursor-pointer"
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

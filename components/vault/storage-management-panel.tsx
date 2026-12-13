// components/vault/storage-management-panel.tsx — Storage soft limits, database size breakdown, Cleanup Suggestions (50/page + Select All + 500-chunk delete), and Reset Watchlist
'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatVietnamDisplayDateTime } from '@/lib/vietnam-time'
import { AlertTriangle, BookmarkX, CheckSquare, ChevronLeft, ChevronRight, Database, RotateCcw, Sliders, Square, Trash2 } from 'lucide-react'
import { BulkDeleteDialog, BulkDeleteUndoToast } from '@/components/vault/bulk-delete-dialog'
import { buildUnifiedRows, persistedSnapshotToRowBalance, type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { executeChunkedBulkDelete, type BulkDeleteProgress } from '@/lib/bulk-delete-client'
import { needsDeleteConfirmation } from '@/lib/delete-confirmation'
import { getCachedWalletBalance } from '@/lib/rpc'
import {
  computeStorageBreakdown,
  readStorageManagementConfig,
  writeStorageManagementConfig,
  type StorageManagementConfig,
} from '@/lib/storage-management'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
import type { SoftDeletedWalletBatch } from '@/types/wallet'

const PAGE_SIZE = 50

export const StorageManagementPanel = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const softDeleteBulk = useWalletStore((s) => s.softDeleteBulk)
  const restoreSoftDeletedBulk = useWalletStore((s) => s.restoreSoftDeletedBulk)
  const untrackWatchlistIds = useWalletStore((s) => s.untrackWatchlistIds)

  const [config, setConfig] = useState<StorageManagementConfig>(() => readStorageManagementConfig())
  const [activeSubTab, setActiveSubTab] = useState<'cleanup' | 'watchlist-reset'>('cleanup')
  const [cleanupPage, setCleanupPage] = useState<number>(1)
  const [watchlistPage, setWatchlistPage] = useState<number>(1)
  const [selectedCleanupKeys, setSelectedCleanupKeys] = useState<Set<string>>(() => new Set())
  const [selectedWatchlistIds, setSelectedWatchlistIds] = useState<Set<string>>(() => new Set())
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false)
  const [deleteProgress, setDeleteProgress] = useState<BulkDeleteProgress | null>(null)
  const [isDeleting, setIsDeleting] = useState<boolean>(false)
  const [undoState, setUndoState] = useState<{ snapshot: SoftDeletedWalletBatch; count: number; secondsLeft: number } | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const hasUndo = Boolean(undoState)

  useEffect(() => {
    if (!hasUndo) return
    const startedAt = Date.now()
    const timer = setInterval(() => {
      const rem = 10 - Math.floor((Date.now() - startedAt) / 1000)
      if (rem <= 0) { setUndoState(null); clearInterval(timer) }
      else setUndoState((prev) => (prev ? { ...prev, secondsLeft: rem } : null))
    }, 250)
    return () => clearInterval(timer)
  }, [hasUndo])

  const allRows = useMemo(() => buildUnifiedRows(wallets, trackedAddresses), [wallets, trackedAddresses])
  const rowMap = useMemo(() => new Map<string, UnifiedWalletRow>(allRows.map((r) => [r.rowKey, r])), [allRows])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = {}
    for (const r of allRows) {
      const cached = getCachedWalletBalance(r.chain, r.address)
      if (cached) {
        next[r.rowKey] = {
          eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc,
          status: 'OK', errorTooltip: cached.entry.endpointUsed ?? null,
          updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh,
          endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
        }
      } else if (r.persistedBalance) {
        next[r.rowKey] = persistedSnapshotToRowBalance(r.persistedBalance, r.chain)
      }
    }
    return next
  }, [allRows])

  const breakdown = useMemo(
    () => computeStorageBreakdown({ rows: allRows, wallets, trackedAddresses, resolvedBalances, config }),
    [allRows, wallets, trackedAddresses, resolvedBalances, config]
  )

  const cleanupCandidates = breakdown.cleanupCandidates
  const cleanupTotalPages = Math.max(1, Math.ceil(cleanupCandidates.length / PAGE_SIZE))
  const safeCleanupPage = Math.min(cleanupPage, cleanupTotalPages)
  const cleanupPageRows = cleanupCandidates.slice((safeCleanupPage - 1) * PAGE_SIZE, safeCleanupPage * PAGE_SIZE)
  const allCleanupSelected = cleanupCandidates.length > 0 && cleanupCandidates.every((c) => selectedCleanupKeys.has(c.row.rowKey))

  const implicitWatchlist = breakdown.implicitWatchlistItems
  const watchlistTotalPages = Math.max(1, Math.ceil(implicitWatchlist.length / PAGE_SIZE))
  const safeWatchlistPage = Math.min(watchlistPage, watchlistTotalPages)
  const watchlistPageRows = implicitWatchlist.slice((safeWatchlistPage - 1) * PAGE_SIZE, safeWatchlistPage * PAGE_SIZE)
  const allWatchlistSelected = implicitWatchlist.length > 0 && implicitWatchlist.every((t) => selectedWatchlistIds.has(t.id))

  const updateConfig = (patch: Partial<StorageManagementConfig>): void => {
    const next = writeStorageManagementConfig(patch)
    setConfig(next)
    setCleanupPage(1)
  }

  const deleteSummary = useMemo(() => {
    let seedCount = 0, keyCount = 0
    for (const rk of selectedCleanupKeys) {
      const r = rowMap.get(rk)
      if (!r) continue
      if (r.hasSecret && r.walletType === 'seed') seedCount += 1
      else if (r.hasSecret && r.walletType === 'key') keyCount += 1
    }
    return { totalCount: selectedCleanupKeys.size, seedCount, keyCount, fundedCount: 0 }
  }, [selectedCleanupKeys, rowMap])

  const handleRunChunkedCleanupDelete = useCallback(async (resumeKeys?: readonly string[]): Promise<void> => {
    const targetKeys = resumeKeys ?? Array.from(selectedCleanupKeys)
    if (targetKeys.length === 0) return
    setIsDeleting(true)
    const res = await executeChunkedBulkDelete({
      selectedRowKeys: targetKeys,
      getCurrentRowMap: () => new Map(buildUnifiedRows(useWalletStore.getState().wallets, useWalletStore.getState().trackedAddresses).map((r) => [r.rowKey, r])),
      commitLocalChunk: (wIds, tIds) => softDeleteBulk(wIds, tIds, { skipRemote: true }),
      onProgress: setDeleteProgress,
      alreadyDeletedCount: resumeKeys ? deleteProgress?.deleted ?? 0 : 0,
      initialTotalCount: resumeKeys ? deleteProgress?.total ?? targetKeys.length : targetKeys.length,
      initialSnapshot: resumeKeys && undoState ? undoState.snapshot : undefined,
    })
    setIsDeleting(false)
    if (res.deletedCount > 0) {
      setUndoState({ snapshot: res.deletedSnapshot, count: res.deletedCount, secondsLeft: 10 })
    }
    if (res.completed) {
      setDeleteDialogOpen(false)
      setDeleteProgress(null)
      setSelectedCleanupKeys(new Set())
      setStatusMessage(`Deleted ${res.deletedCount.toLocaleString()} cleanup candidate wallet(s)`)
    } else {
      setSelectedCleanupKeys(new Set(res.remainingRowKeys))
      setDeleteDialogOpen(true)
    }
  }, [selectedCleanupKeys, softDeleteBulk, deleteProgress, undoState])

  const handleResetWatchlist = async (targetIds: readonly string[]): Promise<void> => {
    if (targetIds.length === 0) return
    const count = await untrackWatchlistIds(targetIds)
    setSelectedWatchlistIds(new Set())
    setStatusMessage(`Reset Watchlist: unmarked tracked=true on ${count.toLocaleString()} implicitly-tracked wallet(s)`)
  }

  return (
    <section id="storage-management" className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 sm:p-6 space-y-5">
      <BulkDeleteDialog
        open={deleteDialogOpen}
        totalCount={deleteSummary.totalCount}
        seedCount={deleteSummary.seedCount}
        keyCount={deleteSummary.keyCount}
        fundedCount={0}
        progress={deleteProgress}
        isDeleting={isDeleting}
        onCancel={() => { if (!isDeleting) { setDeleteDialogOpen(false); setDeleteProgress(null) } }}
        onConfirm={() => void handleRunChunkedCleanupDelete()}
        onResume={deleteProgress?.failed ? () => void handleRunChunkedCleanupDelete(deleteProgress.remainingRowKeys) : undefined}
      />
      {undoState && (
        <BulkDeleteUndoToast
          deletedCount={undoState.count}
          secondsLeft={undoState.secondsLeft}
          onUndo={() => { const snap = undoState.snapshot; setUndoState(null); void restoreSoftDeletedBulk(snap); setStatusMessage(`Restored ${undoState.count} wallet(s)`) }}
          onDismiss={() => setUndoState(null)}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-2.5">
          <Database className="w-5 h-5 text-sky-400 shrink-0" />
          <div>
            <h2 className="text-base font-semibold text-slate-100">Storage Management, Cleanup Suggestions &amp; Watchlist Reset</h2>
            <p className="text-xs text-slate-400">
              Account wallet limits, low-specialness cleanup candidates (never auto-deleted), and Reset Watchlist for legacy auto-tracked addresses.
            </p>
          </div>
        </div>
        {statusMessage && <span className="px-2.5 py-1 rounded bg-emerald-950/60 border border-emerald-500/40 text-xs font-mono text-emerald-300">{statusMessage}</span>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono text-xs tabular-nums">
        <div className="p-3 rounded-md border border-slate-800 bg-slate-950/80">
          <span className="text-slate-400 block">Total Wallets</span>
          <strong className="text-lg text-slate-100">{breakdown.totalCount.toLocaleString()}</strong>
          <span className="block text-[10px] text-slate-500">Soft limit: {breakdown.softLimit.toLocaleString()}</span>
        </div>
        <div className="p-3 rounded-md border border-slate-800 bg-slate-950/80">
          <span className="text-slate-400 block">Funded</span>
          <strong className="text-lg text-emerald-300">{breakdown.fundedCount.toLocaleString()}</strong>
          <span className="block text-[10px] text-slate-500">Protected from cleanup</span>
        </div>
        <div className="p-3 rounded-md border border-slate-800 bg-slate-950/80">
          <span className="text-slate-400 block">Tracked (Watchlist)</span>
          <strong className="text-lg text-sky-300">{breakdown.trackedCount.toLocaleString()}</strong>
          <span className="block text-[10px] text-slate-500">{breakdown.explicitWatchlistCount} explicit · {breakdown.implicitWatchlistCount} implicit</span>
        </div>
        <div className="p-3 rounded-md border border-slate-800 bg-slate-950/80">
          <span className="text-slate-400 block">Eligible for Cleanup</span>
          <strong className="text-lg text-amber-300">{breakdown.cleanupEligibleCount.toLocaleString()}</strong>
          <span className="block text-[10px] text-slate-500">Unfunded, untracked, score &lt;{config.cleanupSpecialnessThreshold}</span>
        </div>
        <div className="p-3 rounded-md border border-slate-800 bg-slate-950/80">
          <span className="text-slate-400 block">Est. Database Size</span>
          <strong className="text-lg text-violet-300">{breakdown.estimatedSizeFormatted}</strong>
          <span className="block text-[10px] text-slate-500">{Math.round(breakdown.usageRatio * 100)}% of soft limit</span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-md border border-slate-800 bg-slate-950/60 text-xs">
        <label className="space-y-1">
          <span className="text-slate-300 font-medium flex items-center gap-1"><Sliders className="w-3 h-3 text-sky-400" />Account Soft Limit</span>
          <input type="number" min={100} max={500000} step={500} value={config.softLimit} onChange={(e) => updateConfig({ softLimit: Number(e.target.value) || 5000 })} className="w-full px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-700 rounded text-slate-100" />
          <span className="block text-[10px] text-slate-500">Banner at 90% ({Math.ceil(config.softLimit * 0.9).toLocaleString()})</span>
        </label>
        <label className="space-y-1">
          <span className="text-slate-300 font-medium">Cleanup Max Specialness</span>
          <input type="number" min={0} max={100} value={config.cleanupSpecialnessThreshold} onChange={(e) => updateConfig({ cleanupSpecialnessThreshold: Number(e.target.value) })} className="w-full px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-700 rounded text-slate-100" />
          <span className="block text-[10px] text-slate-500">Default: below 20/100</span>
        </label>
        <label className="space-y-1">
          <span className="text-slate-300 font-medium">Cleanup Min Age (Days)</span>
          <input type="number" min={0} max={3650} value={config.cleanupMinAgeDays} onChange={(e) => updateConfig({ cleanupMinAgeDays: Number(e.target.value) })} className="w-full px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-700 rounded text-slate-100" />
          <span className="block text-[10px] text-slate-500">Default: older than 30 days (set 0 for all)</span>
        </label>
        <label className="space-y-1">
          <span className="text-slate-300 font-medium">Auto-Save Low-Score Pause</span>
          <input type="number" min={10} max={50000} step={50} value={config.autoSaveLowSpecialnessLimit} onChange={(e) => updateConfig({ autoSaveLowSpecialnessLimit: Number(e.target.value) || 200 })} className="w-full px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-700 rounded text-slate-100" />
          <span className="block text-[10px] text-slate-500">Pause generator after {config.autoSaveLowSpecialnessLimit} low-score saves</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-1">
          <button type="button" onClick={() => setActiveSubTab('cleanup')} className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${activeSubTab === 'cleanup' ? 'bg-sky-400 text-slate-950' : 'text-slate-300'}`}>
            Cleanup Suggestions ({cleanupCandidates.length.toLocaleString()})
          </button>
          <button type="button" onClick={() => setActiveSubTab('watchlist-reset')} className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${activeSubTab === 'watchlist-reset' ? 'bg-sky-400 text-slate-950' : 'text-slate-300'}`}>
            Reset Watchlist ({implicitWatchlist.length.toLocaleString()} Implicit)
          </button>
        </div>

        {activeSubTab === 'cleanup' && cleanupCandidates.length > 0 && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setSelectedCleanupKeys(allCleanupSelected ? new Set() : new Set(cleanupCandidates.map((c) => c.row.rowKey)))} className="px-2.5 py-1 text-xs font-medium bg-slate-950 text-slate-200 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer">
              {allCleanupSelected ? `Deselect All (${selectedCleanupKeys.size})` : `Select All (${cleanupCandidates.length})`}
            </button>
            <button
              type="button"
              disabled={selectedCleanupKeys.size === 0 || isDeleting}
              onClick={() => {
                setDeleteProgress(null)
                if (needsDeleteConfirmation(selectedCleanupKeys.size)) setDeleteDialogOpen(true)
                else void handleRunChunkedCleanupDelete()
              }}
              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 rounded cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /><span>Bulk Delete Selected ({selectedCleanupKeys.size})</span>
            </button>
          </div>
        )}

        {activeSubTab === 'watchlist-reset' && implicitWatchlist.length > 0 && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setSelectedWatchlistIds(allWatchlistSelected ? new Set() : new Set(implicitWatchlist.map((t) => t.id)))} className="px-2.5 py-1 text-xs font-medium bg-slate-950 text-slate-200 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer">
              {allWatchlistSelected ? `Deselect All (${selectedWatchlistIds.size})` : `Select All (${implicitWatchlist.length})`}
            </button>
            <button type="button" disabled={selectedWatchlistIds.size === 0} onClick={() => void handleResetWatchlist(Array.from(selectedWatchlistIds))} className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 rounded cursor-pointer">
              <BookmarkX className="w-3.5 h-3.5" /><span>Untrack Selected ({selectedWatchlistIds.size})</span>
            </button>
            <button type="button" onClick={() => void handleResetWatchlist(implicitWatchlist.map((t) => t.id))} className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-amber-200 bg-amber-950/70 border border-amber-500/50 hover:bg-amber-900/70 rounded cursor-pointer">
              <RotateCcw className="w-3.5 h-3.5" /><span>Reset All Implicit ({implicitWatchlist.length})</span>
            </button>
          </div>
        )}
      </div>

      {activeSubTab === 'cleanup' ? (
        cleanupCandidates.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-md">
            No wallets match the cleanup criteria (NOT Funded, NOT Tracked, Specialness Score &lt; {config.cleanupSpecialnessThreshold}, older than {config.cleanupMinAgeDays} days). Tip: lower Min Age (Days) to 0 to review newly generated low-specialness wallets.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-800 rounded-md">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950 text-slate-400">
                  <th className="py-2 px-3 w-8">
                    <button type="button" onClick={() => setSelectedCleanupKeys(allCleanupSelected ? new Set() : new Set(cleanupCandidates.map((c) => c.row.rowKey)))} className="text-slate-400 hover:text-sky-400 cursor-pointer">
                      {allCleanupSelected ? <CheckSquare className="w-4 h-4 text-sky-400" /> : <Square className="w-4 h-4" />}
                    </button>
                  </th>
                  <th className="py-2 px-3">Label &amp; Group</th>
                  <th className="py-2 px-3">Address</th>
                  <th className="py-2 px-3">Specialness</th>
                  <th className="py-2 px-3">Age</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {cleanupPageRows.map((item) => {
                  const checked = selectedCleanupKeys.has(item.row.rowKey)
                  return (
                    <tr key={item.row.rowKey} className={checked ? 'bg-sky-950/20' : 'hover:bg-slate-900/60'}>
                      <td className="py-2 px-3">
                        <input type="checkbox" checked={checked} onChange={() => setSelectedCleanupKeys((prev) => { const n = new Set(prev); if (n.has(item.row.rowKey)) n.delete(item.row.rowKey); else n.add(item.row.rowKey); return n })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
                      </td>
                      <td className="py-2 px-3 text-slate-200">{item.row.label} <span className="text-slate-500">({item.row.batchTag})</span></td>
                      <td className="py-2 px-3 text-sky-300">{item.row.address}</td>
                      <td className="py-2 px-3 text-slate-300">{item.specialnessScore}/100 · <span className="text-slate-500 font-sans">{item.traitProbabilityReadout}</span></td>
                      <td className="py-2 px-3 text-slate-400">{item.ageDays}d ago</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div className="flex items-center justify-between px-3 py-2 border-t border-slate-800 bg-slate-950 text-xs font-mono text-slate-400">
              <span>Showing {(safeCleanupPage - 1) * PAGE_SIZE + 1}–{Math.min(cleanupCandidates.length, safeCleanupPage * PAGE_SIZE)} of {cleanupCandidates.length} (50/page)</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={safeCleanupPage <= 1} onClick={() => setCleanupPage((p) => Math.max(1, p - 1))} className="p-1 rounded border border-slate-800 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
                <span>Page {safeCleanupPage}/{cleanupTotalPages}</span>
                <button type="button" disabled={safeCleanupPage >= cleanupTotalPages} onClick={() => setCleanupPage((p) => Math.min(cleanupTotalPages, p + 1))} className="p-1 rounded border border-slate-800 disabled:opacity-40 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          </div>
        )
      ) : implicitWatchlist.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-md">
          All tracked addresses in your Watchlist have an explicit user <code className="text-sky-300">trackedAt</code> timestamp. Zero legacy auto-tracked addresses found.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-800 rounded-md">
          <div className="px-3 py-2 bg-amber-950/30 border-b border-amber-500/30 flex items-center gap-2 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>These {implicitWatchlist.length.toLocaleString()} wallets were marked <code className="font-mono">tracked: true</code> by default before explicit user tracking (<code className="font-mono">trackedAt</code>) was enforced. Review or untrack them below.</span>
          </div>
          <table className="w-full text-left border-collapse text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950 text-slate-400">
                <th className="py-2 px-3 w-8">
                  <button type="button" onClick={() => setSelectedWatchlistIds(allWatchlistSelected ? new Set() : new Set(implicitWatchlist.map((t) => t.id)))} className="text-slate-400 hover:text-sky-400 cursor-pointer">
                    {allWatchlistSelected ? <CheckSquare className="w-4 h-4 text-sky-400" /> : <Square className="w-4 h-4" />}
                  </button>
                </th>
                <th className="py-2 px-3">Label</th>
                <th className="py-2 px-3">Address</th>
                <th className="py-2 px-3">Source / Path</th>
                <th className="py-2 px-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {watchlistPageRows.map((t) => {
                const checked = selectedWatchlistIds.has(t.id)
                return (
                  <tr key={t.id} className={checked ? 'bg-sky-950/20' : 'hover:bg-slate-900/60'}>
                    <td className="py-2 px-3">
                      <input type="checkbox" checked={checked} onChange={() => setSelectedWatchlistIds((prev) => { const n = new Set(prev); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
                    </td>
                    <td className="py-2 px-3 text-slate-200">{t.label}</td>
                    <td className="py-2 px-3 text-sky-300">{t.address}</td>
                    <td className="py-2 px-3 text-slate-400">{t.derivationPath ?? t.batchId ?? 'legacy-default'}</td>
                    <td className="py-2 px-3 text-slate-400" title={t.createdAt}>{formatVietnamDisplayDateTime(t.createdAt)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="flex items-center justify-between px-3 py-2 border-t border-slate-800 bg-slate-950 text-xs font-mono text-slate-400">
            <span>Showing {(safeWatchlistPage - 1) * PAGE_SIZE + 1}–{Math.min(implicitWatchlist.length, safeWatchlistPage * PAGE_SIZE)} of {implicitWatchlist.length} (50/page)</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={safeWatchlistPage <= 1} onClick={() => setWatchlistPage((p) => Math.max(1, p - 1))} className="p-1 rounded border border-slate-800 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
              <span>Page {safeWatchlistPage}/{watchlistTotalPages}</span>
              <button type="button" disabled={safeWatchlistPage >= watchlistTotalPages} onClick={() => setWatchlistPage((p) => Math.min(watchlistTotalPages, p + 1))} className="p-1 rounded border border-slate-800 disabled:opacity-40 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

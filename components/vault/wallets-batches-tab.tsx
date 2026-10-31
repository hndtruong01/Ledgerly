// components/vault/wallets-batches-tab.tsx — Batches tab: Batches Registry, backup status, export backup, and watch-only cleanup
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { BatchesCleanupBar } from '@/components/vault/batches-cleanup-bar'
import { BulkDeleteUndoToast } from '@/components/vault/bulk-delete-dialog'
import { buildUnifiedRows, hasPositiveBalance, persistedSnapshotToRowBalance, type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { downloadVaultBackupFile } from '@/lib/backup'
import { getCachedWalletBalance } from '@/lib/rpc'
import { selectBatches, selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
import type { SoftDeletedWalletBatch } from '@/types/wallet'

const UNDO_SECONDS = 10

export interface WalletsBatchesTabProps {
  activeBatchFilter: string
  onSelectBatchFilter: (batchTag: string) => void
  sortParam?: string
  onSortParamChange?: (next: string) => void
  onToast?: (kind: 'saved' | 'deleted' | 'checked', message: string) => void
}

export const WalletsBatchesTab = ({
  activeBatchFilter,
  onSelectBatchFilter,
  sortParam,
  onSortParamChange,
  onToast,
}: WalletsBatchesTabProps): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const batches = useWalletStore(selectBatches)
  const customChains = useWalletStore(selectCustomChains)
  const tokens = useWalletStore(selectTokens)
  const rpcUrls = useWalletStore(selectRpcUrls)
  const encryptedSecrets = useWalletStore((s) => s.encryptedSecrets)
  const vaultVerifier = useWalletStore((s) => s.vaultVerifier)
  const markBackupExported = useWalletStore((s) => s.markBackupExported)
  const softDeleteBulk = useWalletStore((s) => s.softDeleteBulk)
  const restoreSoftDeletedBulk = useWalletStore((s) => s.restoreSoftDeletedBulk)

  const [undoState, setUndoState] = useState<{ snapshot: SoftDeletedWalletBatch; count: number; secondsLeft: number } | null>(null)

  const hasUndo = Boolean(undoState)
  useEffect(() => {
    if (!hasUndo) return
    const startedAt = Date.now()
    const timer = setInterval(() => {
      const rem = UNDO_SECONDS - Math.floor((Date.now() - startedAt) / 1000)
      if (rem <= 0) {
        setUndoState(null)
        clearInterval(timer)
      } else {
        setUndoState((prev) => (prev ? { ...prev, secondsLeft: rem } : null))
      }
    }, 250)
    return () => clearInterval(timer)
  }, [hasUndo])

  const allRows = useMemo(() => buildUnifiedRows(wallets, trackedAddresses), [wallets, trackedAddresses])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = {}
    for (const r of allRows) {
      const cached = getCachedWalletBalance(r.chain, r.address)
      if (cached) {
        next[r.rowKey] = {
          eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc,
          status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)',
          updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh,
          endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
        }
      } else if (r.persistedBalance) {
        next[r.rowKey] = persistedSnapshotToRowBalance(r.persistedBalance, r.chain)
      }
    }
    return next
  }, [allRows])

  const handleExportVaultBackup = useCallback((batchId?: string): void => {
    downloadVaultBackupFile(
      { wallets, trackedAddresses, customChains, rpcUrls, tokens, encryptedVault: { vaultVerifier, encryptedSecrets } },
      batchId
    )
    markBackupExported(batchId)
    onToast?.('saved', batchId ? `Exported encrypted backup for batch ${batchId}` : 'Exported encrypted vault backup')
  }, [wallets, trackedAddresses, customChains, rpcUrls, tokens, vaultVerifier, encryptedSecrets, markBackupExported, onToast])

  const handleConfirmCleanupDelete = useCallback((rowsToDelete: UnifiedWalletRow[]): void => {
    const safeRows = rowsToDelete.filter((r) => !r.hasSecret && !hasPositiveBalance(resolvedBalances[r.rowKey]))
    if (safeRows.length === 0) return
    const walletIds = safeRows.map((r) => r.walletId).filter((id): id is string => Boolean(id))
    const trackedIds = safeRows.map((r) => r.trackedId).filter((id): id is string => Boolean(id))
    const snapshot = softDeleteBulk(walletIds, trackedIds)
    setUndoState({ snapshot, count: safeRows.length, secondsLeft: UNDO_SECONDS })
    onToast?.('deleted', `Deleted ${safeRows.length} watch-only batch wallet(s)`)
  }, [resolvedBalances, softDeleteBulk, onToast])

  return (
    <div className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
      {undoState && (
        <BulkDeleteUndoToast
          deletedCount={undoState.count}
          secondsLeft={undoState.secondsLeft}
          onUndo={() => {
            const snap = undoState.snapshot
            setUndoState(null)
            void restoreSoftDeletedBulk(snap)
            onToast?.('saved', `Restored ${undoState.count} wallet(s)`)
          }}
          onDismiss={() => setUndoState(null)}
        />
      )}
      <BatchesCleanupBar
        batches={batches}
        allRows={allRows}
        balances={resolvedBalances}
        activeBatchFilter={activeBatchFilter}
        onSelectBatchFilter={onSelectBatchFilter}
        sortParam={sortParam}
        onSortParamChange={onSortParamChange}
        onExportBackup={handleExportVaultBackup}
        onConfirmCleanupDelete={handleConfirmCleanupDelete}
      />
    </div>
  )
}

export default WalletsBatchesTab

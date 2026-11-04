// lib/bulk-delete-client.ts — Sequential 500-record chunked bulk delete client with progress reporting, resumable remaining keys, and Undo snapshot accumulation
import { ensureActiveSession } from '@/lib/secret-client'
import type { SoftDeletedWalletBatch, UnifiedWalletRow } from '@/types/wallet'

export const BULK_DELETE_CHUNK_SIZE = 500

export interface BulkDeleteProgress {
  deleted: number
  total: number
  chunkIndex: number
  totalChunks: number
  failed: boolean
  error: string | null
  remainingRowKeys: string[]
}

export interface BulkDeleteRunResult {
  completed: boolean
  deletedCount: number
  totalCount: number
  remainingRowKeys: string[]
  deletedSnapshot: SoftDeletedWalletBatch
  error: string | null
}

const createEmptySnapshot = (): SoftDeletedWalletBatch => ({
  wallets: [],
  trackedAddresses: [],
  encryptedSecrets: {},
  ramSecrets: {},
})

const appendSnapshot = (
  target: SoftDeletedWalletBatch,
  part: SoftDeletedWalletBatch
): SoftDeletedWalletBatch => ({
  wallets: [...target.wallets, ...part.wallets],
  trackedAddresses: [...target.trackedAddresses, ...part.trackedAddresses],
  encryptedSecrets: { ...target.encryptedSecrets, ...part.encryptedSecrets },
  ramSecrets: { ...target.ramSecrets, ...part.ramSecrets },
})

export const deleteRemoteAddressesChunk = async (
  ids: readonly string[],
  addresses: readonly string[] = []
): Promise<{ ok: boolean; error: string | null }> => {
  if (ids.length === 0 && addresses.length === 0) return { ok: true, error: null }
  try {
    const res = await fetch('/api/addresses/bulk-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        ...(ids.length > 0 ? { ids } : {}),
        ...(addresses.length > 0 ? { addresses } : {}),
      }),
    })
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      return { ok: false, error: data.error ?? `HTTP ${res.status} on bulk-delete chunk` }
    }
    return { ok: true, error: null }
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error during chunked delete' }
  }
}

export const executeChunkedBulkDelete = async (params: {
  selectedRowKeys: ReadonlySet<string> | readonly string[]
  getCurrentRowMap: () => Map<string, UnifiedWalletRow>
  commitLocalChunk: (walletIds: string[], trackedIds: string[]) => SoftDeletedWalletBatch
  onProgress?: (progress: BulkDeleteProgress) => void
  alreadyDeletedCount?: number
  initialTotalCount?: number
  initialSnapshot?: SoftDeletedWalletBatch
}): Promise<BulkDeleteRunResult> => {
  const rowMap = params.getCurrentRowMap()
  const activeRowKeys = Array.from(params.selectedRowKeys).filter((rk) => rowMap.has(rk))
  const baseDeleted = params.alreadyDeletedCount ?? 0
  const totalCount = params.initialTotalCount ?? baseDeleted + activeRowKeys.length
  let accumulatedSnapshot = params.initialSnapshot ?? createEmptySnapshot()

  if (activeRowKeys.length === 0) {
    params.onProgress?.({
      deleted: baseDeleted,
      total: totalCount,
      chunkIndex: 0,
      totalChunks: 0,
      failed: false,
      error: null,
      remainingRowKeys: [],
    })
    return {
      completed: true,
      deletedCount: baseDeleted,
      totalCount,
      remainingRowKeys: [],
      deletedSnapshot: accumulatedSnapshot,
      error: null,
    }
  }

  await ensureActiveSession().catch(() => false)

  const totalChunks = Math.ceil(activeRowKeys.length / BULK_DELETE_CHUNK_SIZE)
  let deletedSoFar = baseDeleted

  for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx += 1) {
    const start = chunkIdx * BULK_DELETE_CHUNK_SIZE
    const chunkKeys = activeRowKeys.slice(start, start + BULK_DELETE_CHUNK_SIZE)
    const latestMap = params.getCurrentRowMap()
    const walletIds: string[] = []
    const trackedIds: string[] = []
    const remoteIds: string[] = []
    const remoteAddresses: string[] = []

    for (const rk of chunkKeys) {
      const row = latestMap.get(rk)
      if (!row) continue
      if (row.address) {
        remoteAddresses.push(row.address)
      }
      if (row.walletId) {
        walletIds.push(row.walletId)
        remoteIds.push(row.walletId)
      }
      if (row.trackedId) {
        trackedIds.push(row.trackedId)
        remoteIds.push(row.trackedId)
      }
    }

    const remoteRes = await deleteRemoteAddressesChunk(
      Array.from(new Set(remoteIds)),
      Array.from(new Set(remoteAddresses))
    )
    if (!remoteRes.ok && typeof window !== 'undefined' && navigator.onLine) {
      const remaining = activeRowKeys.slice(start)
      const progressState: BulkDeleteProgress = {
        deleted: deletedSoFar,
        total: totalCount,
        chunkIndex: chunkIdx + 1,
        totalChunks,
        failed: true,
        error: remoteRes.error ?? 'Failed on chunk delete',
        remainingRowKeys: remaining,
      }
      params.onProgress?.(progressState)
      return {
        completed: false,
        deletedCount: deletedSoFar,
        totalCount,
        remainingRowKeys: remaining,
        deletedSnapshot: accumulatedSnapshot,
        error: progressState.error,
      }
    }

    const partSnap = params.commitLocalChunk(walletIds, trackedIds)
    accumulatedSnapshot = appendSnapshot(accumulatedSnapshot, partSnap)
    deletedSoFar += chunkKeys.length
    const remainingAfterChunk = activeRowKeys.slice(start + chunkKeys.length)

    params.onProgress?.({
      deleted: deletedSoFar,
      total: totalCount,
      chunkIndex: chunkIdx + 1,
      totalChunks,
      failed: false,
      error: null,
      remainingRowKeys: remainingAfterChunk,
    })
  }

  return {
    completed: true,
    deletedCount: deletedSoFar,
    totalCount,
    remainingRowKeys: [],
    deletedSnapshot: accumulatedSnapshot,
    error: null,
  }
}

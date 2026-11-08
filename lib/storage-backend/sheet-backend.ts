// lib/storage-backend/sheet-backend.ts — Sheet and Both implementations of StorageBackend over /api/sheet-store
import type { BulkSaveProgress, BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import type { RemoteSecretResponse } from '@/lib/secret-client'
import {
  sheetRevealSecret,
  sheetUpdateBalances,
  sheetUpsertWallets,
  type SheetWalletItem,
} from '@/lib/sheets/client'
import { recordWalletOrigins } from '@/lib/sheets/wallet-origin'
import { loadWalletsFromSheet } from '@/lib/sheets/wallets-sync'
import type { UpdateRemoteAddressInput } from '@/lib/sync'
import type { RemoteAddressDto, WalletSaveActionType } from '@/types/wallet'
import { mongoStorageBackend } from './mongo-backend'
import type { StorageBackend, StorageSaveOptions } from './types'

const toSheetWalletItem = (
  it: BulkWalletSaveItem,
  source?: string,
): SheetWalletItem => ({
  id: it.id,
  walletId: it.id,
  label: it.label,
  chain: it.chain,
  family: it.family,
  address: it.address,
  type: it.type,
  ...(it.secretType ? { secretType: it.secretType } : it.type !== 'watch' ? { secretType: it.type === 'key' ? 'key' : 'seed' } : {}),
  ...(it.secret ? { secret: it.secret.trim() } : {}),
  ...(it.addressType ? { addressType: it.addressType } : {}),
  ...(it.derivationPath ? { derivationPath: it.derivationPath } : {}),
  ...(it.batchId ? { batchId: it.batchId } : {}),
  ...(it.runId ? { runId: it.runId } : {}),
  tracked: Boolean(it.tracked),
  ...(it.tags ? { tags: it.tags } : {}),
  ...(it.listIds ? { listIds: it.listIds } : {}),
  ...(it.note ? { note: it.note } : {}),
  ...(source ? { source } : {}),
})

const buildFallbackDto = (input: UpdateRemoteAddressInput): RemoteAddressDto => {
  const nowIso = new Date().toISOString()
  return {
    id: input.id,
    label: input.label ?? input.id,
    chain: input.chain ?? 'ethereum',
    address: input.address ?? '',
    type: input.type ?? 'watch',
    storageOrigin: 'sheet',
    tracked: Boolean(input.tracked),
    ...(input.balance ? { balance: input.balance } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  }
}

export const createSheetStorageBackend = (): StorageBackend => ({
  id: 'sheet',
  save: async (
    items: readonly BulkWalletSaveItem[],
    onProgress?: (progress: BulkSaveProgress) => void,
    options?: StorageSaveOptions,
  ): Promise<BulkSaveProgress> => {
    const total = items.length
    if (total === 0) {
      const empty: BulkSaveProgress = { processed: 0, total: 0, succeeded: 0, failed: 0, failures: [] }
      onProgress?.(empty)
      return empty
    }
    const effectiveActionType: WalletSaveActionType = options?.actionType ?? 'manual-save'
    const effectiveAutoSaveEnabled = options?.autoSaveEnabled ?? false
    if (effectiveActionType === 'auto-save-on-match' && !effectiveAutoSaveEnabled) {
      throw new Error('Runtime Guard Violation: Sheet save blocked because auto-save is OFF.')
    }
    const invalidItems = items.filter((it) => it.type !== 'watch' && (!it.secret || !it.secret.trim()))
    if (invalidItems.length > 0) {
      throw new Error(`Refusing to save ${invalidItems.length} wallet(s) to Sheet: non-watch wallet missing secret.`)
    }
    const sheetItems = items.map((it) => toSheetWalletItem(it, options?.source))
    const res = await sheetUpsertWallets(sheetItems, onProgress)
    if (res.succeeded > 0) {
      recordWalletOrigins(
        items.flatMap((it) => [it.id, it.address]),
        'sheet',
      )
    }
    return res
  },
  updateBalance: async (input: UpdateRemoteAddressInput): Promise<RemoteAddressDto> => {
    const snap = input.balance
    const checkStatus = snap?.status === 'rate_limited' ? 'rate_limited' : snap?.status === 'error' ? 'bad_rpc' : 'ok'
    const res = await sheetUpdateBalances([{
      walletId: input.id,
      ...(input.address ? { address: input.address } : {}),
      ...(input.chain ? { chain: input.chain } : {}),
      ...(checkStatus === 'ok' && snap ? { balance: snap.eth.formatted } : {}),
      ...(snap?.symbol ? { symbol: snap.symbol } : {}),
      lastCheckedAt: snap?.checkedAt ?? new Date().toISOString(),
      checkStatus,
    }])
    if (!res.ok) throw new Error(res.error ?? 'Failed to update balance in Sheet store')
    return buildFallbackDto(input)
  },
  list: async (): Promise<RemoteAddressDto[]> => {
    const synced = await loadWalletsFromSheet()
    recordWalletOrigins(
      synced.items.flatMap((d) => [d.id, d.address]),
      'sheet',
    )
    return synced.items.map((d) => ({ ...d, storageOrigin: 'sheet' }))
  },
  revealSecret: async (walletId: string): Promise<RemoteSecretResponse | null> => {
    const res = await sheetRevealSecret(walletId)
    if (res) recordWalletOrigins([walletId, res.walletId], 'sheet')
    return res
  },
})

export const sheetStorageBackend: StorageBackend = createSheetStorageBackend()

export const createBothStorageBackend = (): StorageBackend => ({
  id: 'both',
  save: async (
    items: readonly BulkWalletSaveItem[],
    onProgress?: (progress: BulkSaveProgress) => void,
    options?: StorageSaveOptions,
  ): Promise<BulkSaveProgress> => {
    const total = items.length
    if (total === 0) {
      const empty: BulkSaveProgress = { processed: 0, total: 0, succeeded: 0, failed: 0, failures: [] }
      onProgress?.(empty)
      return empty
    }
    const [mongoRes, sheetRes] = await Promise.all([
      mongoStorageBackend.save(items, undefined, options),
      sheetStorageBackend.save(items, undefined, options),
    ])
    const combinedFailures = [...mongoRes.failures, ...sheetRes.failures]
    const failedAddrSet = new Set(
      combinedFailures.map((f) => f.address?.toLowerCase()).filter((a): a is string => Boolean(a)),
    )
    const bothOk = mongoRes.failed === 0 && sheetRes.failed === 0 && mongoRes.succeeded === total && sheetRes.succeeded === total
    const succeeded = bothOk ? total : Math.max(0, Math.min(mongoRes.succeeded, sheetRes.succeeded) - failedAddrSet.size)
    const failed = Math.max(total - succeeded, mongoRes.failed, sheetRes.failed)
    const merged: BulkSaveProgress = {
      processed: total,
      total,
      succeeded,
      failed,
      failures: combinedFailures.length > 0 ? combinedFailures : failed > 0 ? [{ error: 'One or more stores failed to confirm save' }] : [],
    }
    onProgress?.(merged)
    return merged
  },
  updateBalance: async (input: UpdateRemoteAddressInput): Promise<RemoteAddressDto> => {
    const [mongoDto] = await Promise.all([
      mongoStorageBackend.updateBalance(input),
      sheetStorageBackend.updateBalance(input).catch(() => null),
    ])
    return mongoDto
  },
  list: async (): Promise<RemoteAddressDto[]> => {
    const [mongoList, sheetItems] = await Promise.all([
      mongoStorageBackend.list(),
      sheetStorageBackend.list().catch((): RemoteAddressDto[] => []),
    ])
    const seen = new Set(mongoList.map((d) => `${d.chain.toLowerCase()}:${d.address.toLowerCase()}`))
    const combined = [...mongoList]
    for (const item of sheetItems) {
      const key = `${item.chain.toLowerCase()}:${item.address.toLowerCase()}`
      if (!seen.has(key)) {
        seen.add(key)
        combined.push(item)
      }
    }
    return combined
  },
  revealSecret: async (walletId: string): Promise<RemoteSecretResponse | null> => {
    const fromMongo = await mongoStorageBackend.revealSecret(walletId)
    if (fromMongo) return fromMongo
    return sheetStorageBackend.revealSecret(walletId)
  },
})

export const bothStorageBackend: StorageBackend = createBothStorageBackend()

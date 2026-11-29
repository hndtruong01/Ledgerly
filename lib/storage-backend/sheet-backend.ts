// lib/storage-backend/sheet-backend.ts — Google Sheets StorageBackend implementation over /api/sheet-store
import type { BulkSaveProgress, BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import type { RemoteSecretResponse } from '@/lib/secret-client'
import {
  resolveSheetSpecialScore,
  resolveSheetWalletSource,
  sheetRevealSecret,
  sheetUpsertWallets,
  type SheetWalletItem,
} from '@/lib/sheets/client'
import { persistSheetWalletBalance } from '@/lib/sheets/owner-balance-writer'
import { recordWalletOrigins } from '@/lib/sheets/wallet-origin'
import { getInMemorySheetWallets } from '@/lib/sheets/wallets-sync'
import type { UpdateRemoteAddressInput } from '@/lib/sync'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { RemoteAddressDto, WalletSaveActionType } from '@/types/wallet'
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
  source: resolveSheetWalletSource({
    source,
    label: it.label,
    batchId: it.batchId,
    runId: it.runId,
    derivationPath: it.derivationPath,
    isVaultRecovery: it.isVaultRecovery,
  }),
  specialScore: resolveSheetSpecialScore({
    address: it.address,
    family: it.family,
  }),
  ...(it.secretType ? { secretType: it.secretType } : it.type !== 'watch' ? { secretType: it.type === 'key' ? 'key' : 'seed' } : {}),
  ...(it.wordCount ? { wordCount: it.wordCount } : {}),
  ...(it.secret ? { secret: it.secret.trim() } : {}),
  ...(it.addressType ? { addressType: it.addressType } : {}),
  ...(it.derivationPath ? { derivationPath: it.derivationPath } : {}),
  ...(it.batchId ? { batchId: it.batchId } : {}),
  ...(it.runId ? { runId: it.runId } : {}),
  tracked: Boolean(it.tracked),
  ...(it.tags ? { tags: it.tags } : {}),
  ...(it.listIds ? { listIds: it.listIds } : {}),
  ...(it.note ? { note: it.note } : {}),
  createdAt: formatVietnamIsoTimestamp(),
})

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
    const res = await sheetUpsertWallets(sheetItems, onProgress, {
      chunkSize: options?.chunkSize,
      controller: options?.controller,
    })
    if (res.succeeded > 0) {
      recordWalletOrigins(
        items.flatMap((it) => [it.id, it.address]),
        'sheet',
      )
    }
    return res
  },
  updateBalance: async (input: UpdateRemoteAddressInput): Promise<RemoteAddressDto> => {
    return persistSheetWalletBalance(input)
  },
  list: async (): Promise<RemoteAddressDto[]> => {
    const cached = getInMemorySheetWallets()
    recordWalletOrigins(
      cached.flatMap((d) => [d.id, d.address]),
      'sheet',
    )
    return cached.map((d) => ({ ...d, storageOrigin: 'sheet' }))
  },
  revealSecret: async (walletId: string): Promise<RemoteSecretResponse | null> => {
    const res = await sheetRevealSecret(walletId)
    if (res) recordWalletOrigins([walletId, res.walletId], 'sheet')
    return res
  },
})

export const sheetStorageBackend: StorageBackend = createSheetStorageBackend()

// lib/storage-backend/mongo-backend.ts — MongoDB implementation of StorageBackend wrapping existing bulk save, sync, and secret client code
import {
  saveWalletsChunkedBulk,
  type BulkSaveProgress,
  type BulkWalletSaveItem,
} from '@/lib/bulk-sync-client'
import { fetchRemoteSecret, type RemoteSecretResponse } from '@/lib/secret-client'
import { recordWalletOrigins } from '@/lib/sheets/wallet-origin'
import {
  fetchRemoteAddresses,
  patchRemoteAddress,
  type UpdateRemoteAddressInput,
} from '@/lib/sync'
import type { RemoteAddressDto } from '@/types/wallet'
import type { StorageBackend, StorageSaveOptions } from './types'

export const createMongoStorageBackend = (): StorageBackend => ({
  id: 'mongodb',
  save: async (
    items: readonly BulkWalletSaveItem[],
    onProgress?: (progress: BulkSaveProgress) => void,
    options?: StorageSaveOptions,
  ): Promise<BulkSaveProgress> => {
    const res = await saveWalletsChunkedBulk(items, onProgress, options)
    if (res.succeeded > 0) {
      recordWalletOrigins(
        items.flatMap((it) => [it.id, it.address]),
        'mongodb',
      )
    }
    return res
  },
  updateBalance: async (input: UpdateRemoteAddressInput): Promise<RemoteAddressDto> => {
    return patchRemoteAddress(input)
  },
  list: async (): Promise<RemoteAddressDto[]> => {
    const list = await fetchRemoteAddresses()
    recordWalletOrigins(
      list.flatMap((d) => [d.id, d.address]),
      'mongodb',
    )
    return list.map((d) => ({ ...d, storageOrigin: d.storageOrigin ?? 'mongodb' }))
  },
  revealSecret: async (walletId: string): Promise<RemoteSecretResponse | null> => {
    const res = await fetchRemoteSecret(walletId)
    if (res) recordWalletOrigins([walletId, res.walletId], 'mongodb')
    return res
  },
})

export const mongoStorageBackend: StorageBackend = createMongoStorageBackend()

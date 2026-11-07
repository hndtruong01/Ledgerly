// lib/storage-backend/mongo-backend.ts — MongoDB implementation of StorageBackend wrapping existing bulk save, sync, and secret client code
import {
  saveWalletsChunkedBulk,
  type BulkSaveProgress,
  type BulkWalletSaveItem,
} from '@/lib/bulk-sync-client'
import { fetchRemoteSecret, type RemoteSecretResponse } from '@/lib/secret-client'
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
    return saveWalletsChunkedBulk(items, onProgress, options)
  },
  updateBalance: async (input: UpdateRemoteAddressInput): Promise<RemoteAddressDto> => {
    return patchRemoteAddress(input)
  },
  list: async (): Promise<RemoteAddressDto[]> => {
    return fetchRemoteAddresses()
  },
  revealSecret: async (walletId: string): Promise<RemoteSecretResponse | null> => {
    return fetchRemoteSecret(walletId)
  },
})

export const mongoStorageBackend: StorageBackend = createMongoStorageBackend()

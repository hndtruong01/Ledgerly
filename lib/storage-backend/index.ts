// lib/storage-backend/index.ts — StorageBackend registry and canonical helpers routing Vanity, Wordlist, Import, and Recover operations
import type { BulkSaveProgress, BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import type { RemoteSecretResponse } from '@/lib/secret-client'
import type { UpdateRemoteAddressInput } from '@/lib/sync'
import type { RemoteAddressDto } from '@/types/wallet'
import { createMongoStorageBackend, mongoStorageBackend } from './mongo-backend'
import type {
  StorageBackend,
  StorageBackendId,
  StorageSaveOptions,
  StorageSaveSource,
} from './types'

export { createMongoStorageBackend, mongoStorageBackend }
export type {
  BulkSaveProgress,
  BulkWalletSaveItem,
  StorageBackend,
  StorageBackendId,
  StorageSaveOptions,
  StorageSaveSource,
}

export const getStorageBackend = (_source?: StorageSaveSource): StorageBackend => {
  return mongoStorageBackend
}

export const saveWalletsToStorage = async (
  items: readonly BulkWalletSaveItem[],
  onProgress?: (progress: BulkSaveProgress) => void,
  options?: StorageSaveOptions,
): Promise<BulkSaveProgress> => {
  return getStorageBackend(options?.source).save(items, onProgress, options)
}

export const updateStorageBalance = async (
  input: UpdateRemoteAddressInput,
): Promise<RemoteAddressDto> => {
  return getStorageBackend().updateBalance(input)
}

export const listStorageAddresses = async (): Promise<RemoteAddressDto[]> => {
  return getStorageBackend().list()
}

export const revealStorageSecret = async (
  walletId: string,
): Promise<RemoteSecretResponse | null> => {
  return getStorageBackend().revealSecret(walletId)
}

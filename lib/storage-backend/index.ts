// lib/storage-backend/index.ts — StorageBackend registry, fixed source routing, and canonical storage helpers
import type { BulkSaveProgress, BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import type { RemoteSecretResponse } from '@/lib/secret-client'
import { sheetUpsertRuns, type SheetRunItem } from '@/lib/sheets/client'
import { persistBalanceByWalletOwner } from '@/lib/sheets/owner-balance-writer'
import type { UpdateRemoteAddressInput } from '@/lib/sync'
import type { RemoteAddressDto } from '@/types/wallet'
import { createMongoStorageBackend, mongoStorageBackend } from './mongo-backend'
import {
  readSaveResultsToSheet,
  resolveStorageBackendForSource,
  SAVE_RESULTS_TO_SHEET_KEY,
  STORAGE_ROUTING_CHANGE_EVENT,
  subscribeSaveResultsToSheet,
  writeSaveResultsToSheet,
} from './routing'
import { createSheetStorageBackend, sheetStorageBackend } from './sheet-backend'
import type {
  FixedStorageSource,
  StorageBackend,
  StorageBackendId,
  StorageSaveOptions,
  StorageSaveSource,
} from './types'

export {
  createMongoStorageBackend,
  createSheetStorageBackend,
  mongoStorageBackend,
  readSaveResultsToSheet,
  resolveStorageBackendForSource,
  SAVE_RESULTS_TO_SHEET_KEY,
  sheetStorageBackend,
  STORAGE_ROUTING_CHANGE_EVENT,
  subscribeSaveResultsToSheet,
  writeSaveResultsToSheet,
}

export type {
  BulkSaveProgress,
  BulkWalletSaveItem,
  FixedStorageSource,
  StorageBackend,
  StorageBackendId,
  StorageSaveOptions,
  StorageSaveSource,
}

export const isStorageBackendId = (v: unknown): v is StorageBackendId =>
  v === 'mongodb' || v === 'sheet'

export const readStorageBackendMode = (
  source?: StorageSaveSource,
): StorageBackendId => resolveStorageBackendForSource(source)

export const subscribeStorageBackendMode = (onChange: () => void): (() => void) =>
  subscribeSaveResultsToSheet(onChange)

export const getStorageBackendById = (id: StorageBackendId): StorageBackend => {
  if (id === 'sheet') return sheetStorageBackend
  return mongoStorageBackend
}

const defaultCompositeBackend: StorageBackend = {
  id: 'mongodb',
  save: (items, onProgress, options) =>
    getStorageBackend(options?.source).save(items, onProgress, options),
  updateBalance: async (input: UpdateRemoteAddressInput): Promise<RemoteAddressDto> => {
    return persistBalanceByWalletOwner(input)
  },
  list: async (): Promise<RemoteAddressDto[]> => {
    return mongoStorageBackend.list()
  },
  revealSecret: async (walletId: string): Promise<RemoteSecretResponse | null> => {
    const fromMongo = await mongoStorageBackend.revealSecret(walletId)
    if (fromMongo) return fromMongo
    return sheetStorageBackend.revealSecret(walletId)
  },
}

export const getStorageBackend = (source?: StorageSaveSource): StorageBackend => {
  if (!source) return defaultCompositeBackend
  const targetId = resolveStorageBackendForSource(source)
  return getStorageBackendById(targetId)
}

export const recordStoppedRunToSheet = async (run: SheetRunItem): Promise<boolean> => {
  const res = await sheetUpsertRuns([run])
  return res.ok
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

// lib/storage-backend/index.ts — StorageBackend registry, persisted per-source mode (MongoDB / Sheet / Both), and canonical helpers
import type { BulkSaveProgress, BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import type { RemoteSecretResponse } from '@/lib/secret-client'
import { sheetUpsertRuns, type SheetRunItem } from '@/lib/sheets/client'
import type { UpdateRemoteAddressInput } from '@/lib/sync'
import type { RemoteAddressDto } from '@/types/wallet'
import { createMongoStorageBackend, mongoStorageBackend } from './mongo-backend'
import {
  bothStorageBackend,
  createBothStorageBackend,
  createSheetStorageBackend,
  sheetStorageBackend,
} from './sheet-backend'
import type {
  ConfigurableStorageSource,
  StorageBackend,
  StorageBackendId,
  StorageSaveOptions,
  StorageSaveSource,
} from './types'

export {
  bothStorageBackend,
  createBothStorageBackend,
  createMongoStorageBackend,
  createSheetStorageBackend,
  mongoStorageBackend,
  sheetStorageBackend,
}
export type {
  BulkSaveProgress,
  BulkWalletSaveItem,
  ConfigurableStorageSource,
  StorageBackend,
  StorageBackendId,
  StorageSaveOptions,
  StorageSaveSource,
}

export const STORAGE_MODE_KEY_PREFIX = 'ledgerly.storage_mode.'
export const STORAGE_MODE_CHANGE_EVENT = 'ledgerly-storage-mode-change'

export const isStorageBackendId = (v: unknown): v is StorageBackendId =>
  v === 'mongodb' || v === 'sheet' || v === 'both'

export const readStorageBackendMode = (
  source?: StorageSaveSource,
): StorageBackendId => {
  if (typeof window === 'undefined') return 'mongodb'
  try {
    if (source === 'vanity' || source === 'wordlist' || source === 'wallets') {
      const raw = window.localStorage.getItem(`${STORAGE_MODE_KEY_PREFIX}${source}`)
      return isStorageBackendId(raw) ? raw : 'mongodb'
    }
    if (source) {
      const custom = window.localStorage.getItem(`${STORAGE_MODE_KEY_PREFIX}${source}`)
      if (isStorageBackendId(custom)) return custom
    }
    const walletsRaw = window.localStorage.getItem(`${STORAGE_MODE_KEY_PREFIX}wallets`)
    if (isStorageBackendId(walletsRaw) && walletsRaw !== 'mongodb') return walletsRaw
    const wordlistRaw = window.localStorage.getItem(`${STORAGE_MODE_KEY_PREFIX}wordlist`)
    if (isStorageBackendId(wordlistRaw) && wordlistRaw !== 'mongodb') return wordlistRaw
    return 'mongodb'
  } catch {
    return 'mongodb'
  }
}

export const writeStorageBackendMode = (
  source: ConfigurableStorageSource,
  mode: StorageBackendId,
): StorageBackendId => {
  const validMode: StorageBackendId = isStorageBackendId(mode) ? mode : 'mongodb'
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${STORAGE_MODE_KEY_PREFIX}${source}`, validMode)
      window.dispatchEvent(new Event(STORAGE_MODE_CHANGE_EVENT))
    } catch {}
  }
  return validMode
}

export const subscribeStorageBackendMode = (onChange: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(STORAGE_MODE_CHANGE_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(STORAGE_MODE_CHANGE_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

export const getStorageBackendById = (id: StorageBackendId): StorageBackend => {
  if (id === 'sheet') return sheetStorageBackend
  if (id === 'both') return bothStorageBackend
  return mongoStorageBackend
}

const defaultCompositeBackend: StorageBackend = {
  id: 'mongodb',
  save: (items, onProgress, options) => getStorageBackend(options?.source ?? 'wallets').save(items, onProgress, options),
  updateBalance: async (input: UpdateRemoteAddressInput): Promise<RemoteAddressDto> => {
    const modes = [readStorageBackendMode('wallets'), readStorageBackendMode('vanity'), readStorageBackendMode('wordlist')]
    if (modes.every((m) => m === 'sheet')) return sheetStorageBackend.updateBalance(input)
    if (modes.some((m) => m !== 'mongodb')) return bothStorageBackend.updateBalance(input)
    return mongoStorageBackend.updateBalance(input)
  },
  list: async (): Promise<RemoteAddressDto[]> => {
    const modes = [readStorageBackendMode('wallets'), readStorageBackendMode('vanity'), readStorageBackendMode('wordlist')]
    if (modes.every((m) => m === 'sheet')) return sheetStorageBackend.list()
    if (modes.some((m) => m !== 'mongodb')) return bothStorageBackend.list()
    return mongoStorageBackend.list()
  },
  revealSecret: async (walletId: string): Promise<RemoteSecretResponse | null> => {
    return bothStorageBackend.revealSecret(walletId)
  },
}

export const getStorageBackend = (source?: StorageSaveSource): StorageBackend => {
  if (!source) return defaultCompositeBackend
  const mode = readStorageBackendMode(source)
  return getStorageBackendById(mode)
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

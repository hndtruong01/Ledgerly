// lib/sheets/wallet-origin.ts — Per-wallet single owner store ('mongodb' | 'sheet') and client deleted-ids registry
import { fetchRemoteSecret, type RemoteSecretResponse } from '@/lib/secret-client'
import { sheetRevealSecret } from '@/lib/sheets/client'
import type { StorageBackendId } from '@/lib/storage-backend/types'
import type { WalletStorageOrigin } from '@/types/wallet'

const ORIGIN_STORAGE_KEY = 'ledgerly.wallet_origins.v1'
const DELETED_IDS_STORAGE_KEY = 'ledgerly.deleted_wallet_ids.v1'
const inMemoryOriginMap = new Map<string, WalletStorageOrigin>()
const inMemoryDeletedIdsSet = new Set<string>()
let hydratedFromStorage = false

export const isWalletStorageOrigin = (v: unknown): v is WalletStorageOrigin =>
  v === 'mongodb' || v === 'sheet'

const normalizeKey = (k?: string | null): string => (k ?? '').trim().toLowerCase()

const hydrateOriginsIfNeeded = (): void => {
  if (hydratedFromStorage || typeof window === 'undefined') return
  hydratedFromStorage = true
  try {
    const raw = window.localStorage.getItem(ORIGIN_STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (isWalletStorageOrigin(v) && !inMemoryOriginMap.has(k)) {
            inMemoryOriginMap.set(k, v)
          }
        }
      }
    }
  } catch {}
  try {
    const rawDel = window.localStorage.getItem(DELETED_IDS_STORAGE_KEY)
    if (rawDel) {
      const parsedDel: unknown = JSON.parse(rawDel)
      if (Array.isArray(parsedDel)) {
        for (const item of parsedDel) {
          if (typeof item === 'string' && item.trim()) {
            inMemoryDeletedIdsSet.add(item.trim().toLowerCase())
          }
        }
      }
    }
  } catch {}
}

const persistOriginsToStorage = (): void => {
  if (typeof window === 'undefined') return
  try {
    const entries = Array.from(inMemoryOriginMap.entries()).slice(-5000)
    const obj: Record<string, WalletStorageOrigin> = {}
    for (const [k, v] of entries) obj[k] = v
    window.localStorage.setItem(ORIGIN_STORAGE_KEY, JSON.stringify(obj))
  } catch {}
}

const persistDeletedIdsToStorage = (): void => {
  if (typeof window === 'undefined') return
  try {
    const entries = Array.from(inMemoryDeletedIdsSet.values()).slice(-5000)
    window.localStorage.setItem(DELETED_IDS_STORAGE_KEY, JSON.stringify(entries))
  } catch {}
}

export const recordDeletedWalletTargets = (
  ids: readonly (string | null | undefined)[],
  addresses: readonly (string | null | undefined)[] = [],
): void => {
  hydrateOriginsIfNeeded()
  let changedDel = false
  let changedOrigin = false
  for (const raw of [...ids, ...addresses]) {
    const k = normalizeKey(raw)
    if (!k) continue
    if (!inMemoryDeletedIdsSet.has(k)) {
      inMemoryDeletedIdsSet.add(k)
      changedDel = true
    }
    if (inMemoryOriginMap.delete(k)) {
      changedOrigin = true
    }
  }
  if (changedDel) persistDeletedIdsToStorage()
  if (changedOrigin) persistOriginsToStorage()
}

export const hydrateDeletedWalletIdsFromServer = (ids: readonly string[]): void => {
  hydrateOriginsIfNeeded()
  let changed = false
  for (const raw of ids) {
    const k = normalizeKey(raw)
    if (!k) continue
    if (!inMemoryDeletedIdsSet.has(k)) {
      inMemoryDeletedIdsSet.add(k)
      changed = true
    }
  }
  if (changed) persistDeletedIdsToStorage()
}

export const isWalletMarkedDeleted = (params: {
  walletId?: string | null
  address?: string | null
}): boolean => {
  hydrateOriginsIfNeeded()
  const idKey = normalizeKey(params.walletId)
  if (idKey && inMemoryDeletedIdsSet.has(idKey)) return true
  const addrKey = normalizeKey(params.address)
  if (addrKey && (inMemoryDeletedIdsSet.has(addrKey) || inMemoryDeletedIdsSet.has(`addr:${addrKey}`))) return true
  return false
}

export const recordWalletOrigins = (
  keys: readonly (string | null | undefined)[],
  origin: WalletStorageOrigin,
): void => {
  hydrateOriginsIfNeeded()
  let changed = false
  for (const rawKey of keys) {
    const k = normalizeKey(rawKey)
    if (!k || inMemoryDeletedIdsSet.has(k)) continue
    if (inMemoryOriginMap.get(k) !== origin) {
      inMemoryOriginMap.set(k, origin)
      changed = true
    }
  }
  if (changed) persistOriginsToStorage()
}

export const resolveWalletStorageOrigin = (params: {
  walletId?: string | null
  address?: string | null
  storageOrigin?: WalletStorageOrigin
  ownerStore?: WalletStorageOrigin
}): WalletStorageOrigin | undefined => {
  hydrateOriginsIfNeeded()
  const explicit = params.ownerStore ?? params.storageOrigin
  if (explicit === 'sheet') {
    recordWalletOrigins([params.walletId, params.address], 'sheet')
    return 'sheet'
  }
  const idKey = normalizeKey(params.walletId)
  if (idKey.startsWith('match-')) {
    recordWalletOrigins([params.walletId, params.address], 'sheet')
    return 'sheet'
  }
  const byId = inMemoryOriginMap.get(idKey)
  if (byId) return byId
  const byAddr = inMemoryOriginMap.get(normalizeKey(params.address))
  if (byAddr) return byAddr
  if (isWalletStorageOrigin(explicit)) {
    recordWalletOrigins([params.walletId, params.address], explicit)
    return explicit
  }
  return undefined
}

export const isWalletOwnedByStore = (
  params: {
    walletId?: string | null
    address?: string | null
    storageOrigin?: WalletStorageOrigin
    ownerStore?: WalletStorageOrigin
  },
  expectedOwner: WalletStorageOrigin,
): boolean => {
  if (isWalletMarkedDeleted(params)) return false
  const resolved = resolveWalletStorageOrigin(params) ?? 'mongodb'
  return resolved === expectedOwner
}

export const revealRemoteSecretByOrigin = async (params: {
  walletId: string
  address?: string | null
  storageOrigin?: WalletStorageOrigin
  activeMode?: StorageBackendId
}): Promise<{ response: RemoteSecretResponse; origin: WalletStorageOrigin } | null> => {
  const cleanId = params.walletId.trim()
  if (!cleanId || isWalletMarkedDeleted({ walletId: cleanId, address: params.address })) return null
  const knownOrigin = resolveWalletStorageOrigin({
    walletId: cleanId,
    address: params.address,
    storageOrigin: params.storageOrigin,
  })
  const owner: WalletStorageOrigin =
    knownOrigin ?? (params.activeMode === 'sheet' ? 'sheet' : 'mongodb')

  if (owner === 'sheet') {
    const res = await sheetRevealSecret(cleanId)
    if (!res || !res.secret.trim()) return null
    recordWalletOrigins([cleanId, res.walletId, params.address], 'sheet')
    return { response: res, origin: 'sheet' }
  }
  const res = await fetchRemoteSecret(cleanId)
  if (!res || !res.secret.trim()) return null
  recordWalletOrigins([cleanId, res.walletId, params.address], 'mongodb')
  return { response: res, origin: 'mongodb' }
}

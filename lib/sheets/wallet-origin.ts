// lib/sheets/wallet-origin.ts — Per-wallet storage origin ('mongodb' | 'sheet') registry and origin-aware secret reveal fallback
import { fetchRemoteSecret, type RemoteSecretResponse } from '@/lib/secret-client'
import { sheetRevealSecret } from '@/lib/sheets/client'
import type { StorageBackendId } from '@/lib/storage-backend/types'
import type { WalletStorageOrigin } from '@/types/wallet'

const ORIGIN_STORAGE_KEY = 'ledgerly.wallet_origins.v1'
const inMemoryOriginMap = new Map<string, WalletStorageOrigin>()
let hydratedFromStorage = false

const isWalletStorageOrigin = (v: unknown): v is WalletStorageOrigin =>
  v === 'mongodb' || v === 'sheet'

const normalizeKey = (k?: string | null): string => (k ?? '').trim().toLowerCase()

const hydrateOriginsIfNeeded = (): void => {
  if (hydratedFromStorage || typeof window === 'undefined') return
  hydratedFromStorage = true
  try {
    const raw = window.localStorage.getItem(ORIGIN_STORAGE_KEY)
    if (!raw) return
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
    for (const [k, v] of Object.entries(parsed)) {
      if (isWalletStorageOrigin(v) && !inMemoryOriginMap.has(k)) {
        inMemoryOriginMap.set(k, v)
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

export const recordWalletOrigins = (
  keys: readonly (string | null | undefined)[],
  origin: WalletStorageOrigin,
): void => {
  hydrateOriginsIfNeeded()
  let changed = false
  for (const rawKey of keys) {
    const k = normalizeKey(rawKey)
    if (!k) continue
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
}): WalletStorageOrigin | undefined => {
  if (isWalletStorageOrigin(params.storageOrigin)) {
    recordWalletOrigins([params.walletId, params.address], params.storageOrigin)
    return params.storageOrigin
  }
  hydrateOriginsIfNeeded()
  const byId = inMemoryOriginMap.get(normalizeKey(params.walletId))
  if (byId) return byId
  const byAddr = inMemoryOriginMap.get(normalizeKey(params.address))
  if (byAddr) return byAddr
  return undefined
}

export const revealRemoteSecretByOrigin = async (params: {
  walletId: string
  address?: string | null
  storageOrigin?: WalletStorageOrigin
  activeMode?: StorageBackendId
}): Promise<{ response: RemoteSecretResponse; origin: WalletStorageOrigin } | null> => {
  const cleanId = params.walletId.trim()
  if (!cleanId) return null

  const knownOrigin = resolveWalletStorageOrigin({
    walletId: cleanId,
    address: params.address,
    storageOrigin: params.storageOrigin,
  })

  const tryMongo = async (): Promise<{ response: RemoteSecretResponse; origin: WalletStorageOrigin } | null> => {
    const res = await fetchRemoteSecret(cleanId)
    if (!res || !res.secret.trim()) return null
    recordWalletOrigins([cleanId, res.walletId, params.address], 'mongodb')
    return { response: res, origin: 'mongodb' }
  }

  const trySheet = async (): Promise<{ response: RemoteSecretResponse; origin: WalletStorageOrigin } | null> => {
    const res = await sheetRevealSecret(cleanId)
    if (!res || !res.secret.trim()) return null
    recordWalletOrigins([cleanId, res.walletId, params.address], 'sheet')
    return { response: res, origin: 'sheet' }
  }

  const firstOrigin: WalletStorageOrigin =
    knownOrigin ?? (params.activeMode === 'sheet' ? 'sheet' : 'mongodb')

  if (firstOrigin === 'sheet') {
    const fromSheet = await trySheet()
    if (fromSheet) return fromSheet
    return tryMongo()
  }

  const fromMongo = await tryMongo()
  if (fromMongo) return fromMongo
  return trySheet()
}

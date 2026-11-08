// lib/secret-batch-client.ts — Paginated (max 200) batch secret reader for /api/secrets/batch and Sheet revealSecretsBatch with 429 retry and RAM-only cache
import { ensureActiveSession } from '@/lib/secret-client'
import { isRecord } from '@/lib/sheets/client'
import { recordWalletOrigins, resolveWalletStorageOrigin } from '@/lib/sheets/wallet-origin'
import { markSecretsPresentInCache } from '@/lib/secret-status-client'
import type { StorageBackendId } from '@/lib/storage-backend/types'
import type { WalletStorageOrigin } from '@/types/wallet'

export const BATCH_SECRET_PAGE_SIZE = 200
const MAX_429_RETRIES = 3

export interface BatchSecretEntry {
  walletId: string
  type: 'seed' | 'key' | 'wif'
  secret: string
  origin?: WalletStorageOrigin
}

export interface BatchWalletLookupTarget {
  walletId: string
  address?: string | null
  storageOrigin?: WalletStorageOrigin
}

const ramSecretCache = new Map<string, BatchSecretEntry>()
const inFlightIds = new Set<string>()
const listeners = new Set<() => void>()

const notifyListeners = (): void => {
  for (const fn of listeners) fn()
}

export const subscribeBatchSecrets = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const sleepMs = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const normalizeType = (v: unknown): 'seed' | 'key' | 'wif' => (v === 'key' || v === 'wif' ? v : 'seed')

export const getCachedBatchSecret = (
  walletId?: string | null,
  address?: string | null,
): BatchSecretEntry | null => {
  const idKey = (walletId ?? '').trim()
  if (idKey) {
    const byId = ramSecretCache.get(idKey) ?? ramSecretCache.get(idKey.toLowerCase())
    if (byId) return byId
  }
  const addrKey = (address ?? '').trim().toLowerCase()
  return addrKey ? (ramSecretCache.get(addrKey) ?? null) : null
}

export const storeBatchSecretInMemory = (entry: BatchSecretEntry, address?: string | null): void => {
  const cleanSecret = entry.secret.trim(), cleanId = entry.walletId.trim()
  if (!cleanSecret || !cleanId) return
  const normalized: BatchSecretEntry = {
    walletId: cleanId,
    type: entry.type,
    secret: cleanSecret,
    ...(entry.origin ? { origin: entry.origin } : {}),
  }
  ramSecretCache.set(cleanId, normalized)
  ramSecretCache.set(cleanId.toLowerCase(), normalized)
  const cleanAddr = (address ?? '').trim().toLowerCase()
  if (cleanAddr) ramSecretCache.set(cleanAddr, normalized)
}

const parseBatchItems = (raw: unknown, origin: WalletStorageOrigin): BatchSecretEntry[] => {
  if (!isRecord(raw) || !Array.isArray(raw.items)) return []
  const out: BatchSecretEntry[] = []
  for (const item of raw.items) {
    if (!isRecord(item)) continue
    const walletId = typeof item.walletId === 'string' ? item.walletId.trim() : ''
    const secret = typeof item.secret === 'string' ? item.secret.trim() : ''
    if (!walletId || !secret) continue
    const rawType = typeof item.type === 'string' ? item.type : item.secretType
    out.push({ walletId, type: normalizeType(rawType), secret, origin })
  }
  return out
}

const fetchOriginBatchPage = async (
  walletIds: readonly string[],
  origin: WalletStorageOrigin,
): Promise<BatchSecretEntry[]> => {
  if (walletIds.length === 0) return []
  await ensureActiveSession()
  const chunk = walletIds.slice(0, BATCH_SECRET_PAGE_SIZE)
  const url = origin === 'sheet' ? '/api/sheet-store' : '/api/secrets/batch'
  const body =
    origin === 'sheet'
      ? JSON.stringify({ action: 'revealSecretsBatch', walletIds: chunk })
      : JSON.stringify({ walletIds: chunk })

  for (let attempt = 0; attempt <= MAX_429_RETRIES; attempt += 1) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body,
      })
      if ((res.status === 429 || res.status === 503) && attempt < MAX_429_RETRIES) {
        await sleepMs(350 * (attempt + 1))
        continue
      }
      if (!res.ok) return []
      const raw: unknown = await res.json().catch(() => null)
      const items = parseBatchItems(raw, origin)
      if (items.length > 0) {
        const ids = items.map((i) => i.walletId)
        markSecretsPresentInCache(ids)
        recordWalletOrigins(ids, origin)
      }
      return items
    } catch {
      if (attempt < MAX_429_RETRIES) {
        await sleepMs(350 * (attempt + 1))
        continue
      }
      return []
    }
  }
  return []
}

export const fetchMongoSecretsPage = (walletIds: readonly string[]): Promise<BatchSecretEntry[]> =>
  fetchOriginBatchPage(walletIds, 'mongodb')

export const fetchSheetSecretsPage = (walletIds: readonly string[]): Promise<BatchSecretEntry[]> =>
  fetchOriginBatchPage(walletIds, 'sheet')

export const fetchBatchSecretsPaged = async (params: {
  targets: readonly BatchWalletLookupTarget[]
  activeMode?: StorageBackendId
  skipInFlight?: boolean
  onProgress?: (loaded: number, total: number) => void
}): Promise<Map<string, BatchSecretEntry>> => {
  const result = new Map<string, BatchSecretEntry>()
  const addrByWalletId = new Map<string, string>()
  const missingSheet: string[] = [], missingMongo: string[] = []
  const total = params.targets.length
  let processed = 0

  for (const t of params.targets) {
    const id = t.walletId.trim()
    if (!id) {
      processed += 1
      continue
    }
    if (t.address) addrByWalletId.set(id, t.address)
    const cached = getCachedBatchSecret(id, t.address)
    if (cached) {
      result.set(id, cached)
      processed += 1
      continue
    }
    if (params.skipInFlight && inFlightIds.has(id)) continue
    const origin =
      resolveWalletStorageOrigin({ walletId: id, address: t.address, storageOrigin: t.storageOrigin }) ??
      (params.activeMode === 'sheet' ? 'sheet' : 'mongodb')
    if (origin === 'sheet') missingSheet.push(id)
    else missingMongo.push(id)
  }

  params.onProgress?.(processed, total)
  const allMissing = [...missingMongo, ...missingSheet]
  if (allMissing.length === 0) return result
  for (const id of allMissing) inFlightIds.add(id)

  const runStorePages = async (ids: readonly string[], primaryOrigin: WalletStorageOrigin): Promise<void> => {
    const fallbackOrigin: WalletStorageOrigin = primaryOrigin === 'sheet' ? 'mongodb' : 'sheet'
    for (let offset = 0; offset < ids.length; offset += BATCH_SECRET_PAGE_SIZE) {
      const pageIds = ids.slice(offset, offset + BATCH_SECRET_PAGE_SIZE)
      const primaryItems = await fetchOriginBatchPage(pageIds, primaryOrigin)
      const foundIds = new Set<string>()
      for (const item of primaryItems) {
        foundIds.add(item.walletId)
        storeBatchSecretInMemory(item, addrByWalletId.get(item.walletId))
        result.set(item.walletId, item)
      }
      const remaining = pageIds.filter((id) => !foundIds.has(id))
      if (remaining.length > 0) {
        const fallbackItems = await fetchOriginBatchPage(remaining, fallbackOrigin)
        for (const item of fallbackItems) {
          storeBatchSecretInMemory(item, addrByWalletId.get(item.walletId))
          result.set(item.walletId, item)
        }
      }
      processed = Math.min(total, processed + pageIds.length)
      params.onProgress?.(processed, total)
    }
  }

  try {
    await runStorePages(missingMongo, 'mongodb')
    await runStorePages(missingSheet, 'sheet')
  } finally {
    for (const id of allMissing) inFlightIds.delete(id)
  }
  notifyListeners()
  return result
}

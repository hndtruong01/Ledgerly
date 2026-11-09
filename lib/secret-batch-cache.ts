// lib/secret-batch-cache.ts — RAM-only secret cache and change notifier for batch secrets
import type { WalletStorageOrigin } from '@/types/wallet'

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
const listeners = new Set<() => void>()

export const notifyBatchSecretListeners = (): void => {
  for (const fn of listeners) fn()
}

export const subscribeBatchSecrets = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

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

export const storeBatchSecretInMemory = (
  entry: BatchSecretEntry,
  address?: string | null,
): void => {
  const cleanSecret = entry.secret.trim()
  const cleanId = entry.walletId.trim()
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

export const evictDeletedBatchSecrets = (
  keys: readonly (string | null | undefined)[],
): void => {
  let changed = false
  for (const raw of keys) {
    const clean = (raw ?? '').trim()
    if (!clean) continue
    if (ramSecretCache.delete(clean)) changed = true
    if (ramSecretCache.delete(clean.toLowerCase())) changed = true
  }
  if (changed) notifyBatchSecretListeners()
}


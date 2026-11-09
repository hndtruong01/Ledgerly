// lib/secret-status-client.ts — Per-sync cached client for GET /api/secrets/status returning only { walletId, present }
import { ensureActiveSession } from '@/lib/secret-client'

export interface RemoteSecretStatusEntry {
  walletId: string
  present: boolean
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const parseStatusItems = (raw: unknown): RemoteSecretStatusEntry[] => {
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.items)
      ? raw.items
      : []
  const out: RemoteSecretStatusEntry[] = []
  for (const entry of list) {
    if (!isRecord(entry)) continue
    const walletId = typeof entry.walletId === 'string' ? entry.walletId.trim() : ''
    const present = typeof entry.present === 'boolean' ? entry.present : false
    if (walletId) {
      out.push({ walletId, present })
    }
  }
  return out
}

let cachedStatusMap: Map<string, boolean> = new Map<string, boolean>()
let hasFetchedOnce = false
let inFlightStatusPromise: Promise<ReadonlyMap<string, boolean>> | null = null
const statusListeners = new Set<(map: ReadonlyMap<string, boolean>) => void>()

const notifyStatusListeners = (): void => {
  for (const fn of statusListeners) {
    try {
      fn(cachedStatusMap)
    } catch {}
  }
}

export const getCachedSecretsStatusMap = (): ReadonlyMap<string, boolean> => cachedStatusMap

export const subscribeSecretsStatus = (
  listener: (map: ReadonlyMap<string, boolean>) => void
): (() => void) => {
  statusListeners.add(listener)
  return () => {
    statusListeners.delete(listener)
  }
}

export const markSecretsPresentInCache = (keys: readonly string[]): void => {
  let changed = false
  const next = new Map(cachedStatusMap)
  for (const rawKey of keys) {
    const clean = rawKey.trim()
    if (!clean) continue
    if (next.get(clean) !== true) {
      next.set(clean, true)
      next.set(clean.toLowerCase(), true)
      changed = true
    }
  }
  if (changed) {
    cachedStatusMap = next
    notifyStatusListeners()
  }
}

export const evictSecretsFromStatusCache = (
  keys: readonly (string | null | undefined)[],
): void => {
  let changed = false
  const next = new Map(cachedStatusMap)
  for (const rawKey of keys) {
    const clean = (rawKey ?? '').trim()
    if (!clean) continue
    if (next.delete(clean)) changed = true
    if (next.delete(clean.toLowerCase())) changed = true
  }
  if (changed) {
    cachedStatusMap = next
    notifyStatusListeners()
  }
}

export const isWalletSecretInDatabase = (
  params: { walletId?: string | null; trackedId?: string | null; address: string },
  map: ReadonlyMap<string, boolean> = cachedStatusMap
): boolean => {
  const wId = params.walletId?.trim() ?? ''
  const tId = params.trackedId?.trim() ?? ''
  const addr = params.address.trim()
  const addrLower = addr.toLowerCase()
  return Boolean(
    (wId && (map.get(wId) === true || map.get(wId.toLowerCase()) === true)) ||
      (tId && (map.get(tId) === true || map.get(tId.toLowerCase()) === true)) ||
      (addr && (map.get(addr) === true || map.get(addrLower) === true))
  )
}

export const fetchRemoteSecretsStatus = async (): Promise<RemoteSecretStatusEntry[]> => {
  if (typeof window === 'undefined') return []
  await ensureActiveSession()
  try {
    const res = await fetch('/api/secrets/status', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return []
    const raw: unknown = await res.json().catch(() => null)
    return parseStatusItems(raw)
  } catch {
    return []
  }
}

export const refreshSecretsStatusCache = async (options?: {
  force?: boolean
}): Promise<ReadonlyMap<string, boolean>> => {
  if (typeof window === 'undefined') return cachedStatusMap
  if (!options?.force && hasFetchedOnce) return cachedStatusMap
  if (inFlightStatusPromise) return inFlightStatusPromise

  inFlightStatusPromise = (async () => {
    const items = await fetchRemoteSecretsStatus()
    const next = new Map<string, boolean>()
    for (const item of items) {
      next.set(item.walletId, item.present)
      next.set(item.walletId.toLowerCase(), item.present)
    }
    cachedStatusMap = next
    hasFetchedOnce = true
    notifyStatusListeners()
    return cachedStatusMap
  })().finally(() => {
    inFlightStatusPromise = null
  })

  return inFlightStatusPromise
}

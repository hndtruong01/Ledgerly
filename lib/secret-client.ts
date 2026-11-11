// lib/secret-client.ts — Client-side API caller for /api/secrets with session auto-bootstrap, verification, and rate-limit handling
import type { BitcoinAddressType } from '@/lib/btc'
import { markSecretsPresentInCache } from '@/lib/secret-status-client'
import type { ChainFamily } from '@/types/wallet'

export interface RemoteSecretPayload {
  walletId: string
  type: 'seed' | 'key' | 'wif'
  secret: string
  expectedAddress?: string
  chainFamily?: ChainFamily
  addressType?: BitcoinAddressType
  derivationPath?: string
}

export interface RemoteSecretResponse {
  walletId: string
  type: 'seed' | 'key' | 'wif'
  secret: string
  createdAt: string
}

export interface SecretBatchUploadResult {
  success: boolean
  uploadedCount: number
  failedCount: number
  results: Array<{ walletId: string; verified: boolean; error?: string }>
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))

const parseBatchResult = (raw: unknown, fallbackCount: number): SecretBatchUploadResult => {
  if (!isRecord(raw)) {
    return { success: false, uploadedCount: 0, failedCount: fallbackCount, results: [] }
  }
  const results: Array<{ walletId: string; verified: boolean; error?: string }> = Array.isArray(raw.results)
    ? raw.results
        .filter(isRecord)
        .map((r) => ({
          walletId: typeof r.walletId === 'string' ? r.walletId : 'unknown',
          verified: Boolean(r.verified),
          ...(typeof r.error === 'string' ? { error: r.error } : {}),
        }))
    : []
  return {
    success: Boolean(raw.success),
    uploadedCount: typeof raw.uploadedCount === 'number' ? raw.uploadedCount : 0,
    failedCount: typeof raw.failedCount === 'number' ? raw.failedCount : fallbackCount,
    results,
  }
}

let sessionInitPromise: Promise<boolean> | null = null
let lastVerifiedSessionMs = 0
const SESSION_CACHE_TTL_MS = 60_000

export const ensureActiveSession = async (): Promise<boolean> => {
  if (Date.now() - lastVerifiedSessionMs < SESSION_CACHE_TTL_MS) return true
  if (sessionInitPromise) return sessionInitPromise
  sessionInitPromise = (async () => {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) return false
      const raw: unknown = await res.json().catch(() => null)
      const ok = isRecord(raw) && (Boolean(raw.authenticated) || Boolean(raw.ok))
      if (ok) lastVerifiedSessionMs = Date.now()
      return ok
    } catch {
      return false
    } finally {
      sessionInitPromise = null
    }
  })()
  return sessionInitPromise
}

export const postRemoteSecret = async (
  payload: RemoteSecretPayload
): Promise<{ success: boolean; verified: boolean; error?: string }> => {
  await ensureActiveSession()
  try {
    const res = await fetch('/api/secrets', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      const errRaw: unknown = await res.json().catch(() => null)
      const errMsg = isRecord(errRaw) && typeof errRaw.error === 'string' ? errRaw.error : `HTTP ${res.status}`
      return { success: false, verified: false, error: errMsg }
    }

    const data = parseBatchResult(await res.json().catch(() => null), 1)
    const first = data.results[0]
    if (data.success && first?.verified) {
      markSecretsPresentInCache([
        payload.walletId,
        ...(payload.expectedAddress ? [payload.expectedAddress] : []),
      ])
    }
    return {
      success: Boolean(data.success),
      verified: Boolean(first?.verified),
      error: first?.error,
    }
  } catch (err: unknown) {
    return {
      success: false,
      verified: false,
      error: err instanceof Error ? err.message : 'Network error posting secret',
    }
  }
}

export const postBatchRemoteSecrets = async (
  items: RemoteSecretPayload[]
): Promise<SecretBatchUploadResult> => {
  if (items.length === 0) {
    return { success: true, uploadedCount: 0, failedCount: 0, results: [] }
  }
  await ensureActiveSession()
  try {
    const res = await fetch('/api/secrets', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    })

    const raw: unknown = await res.json().catch(() => null)
    const data = parseBatchResult(raw, items.length)
    if (!res.ok) {
      return {
        success: false,
        uploadedCount: data.uploadedCount,
        failedCount: data.failedCount || items.length,
        results:
          data.results.length > 0
            ? data.results
            : items.map((i) => ({ walletId: i.walletId, verified: false, error: `HTTP ${res.status}` })),
      }
    }
    const verifiedIds = data.results.filter((r) => r.verified).map((r) => r.walletId)
    if (verifiedIds.length > 0) {
      markSecretsPresentInCache(verifiedIds)
    }
    return data
  } catch (err: unknown) {
    return {
      success: false,
      uploadedCount: 0,
      failedCount: items.length,
      results: items.map((i) => ({
        walletId: i.walletId,
        verified: false,
        error: err instanceof Error ? err.message : 'Upload failed',
      })),
    }
  }
}

export const fetchRemoteSecret = async (walletId: string): Promise<RemoteSecretResponse | null> => {
  const cleanId = walletId.trim()
  if (!cleanId) return null
  await ensureActiveSession()
  try {
    const res = await fetch(`/api/secrets/${encodeURIComponent(cleanId)}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return null
    const raw: unknown = await res.json().catch(() => null)
    if (!isRecord(raw) || typeof raw.walletId !== 'string' || typeof raw.secret !== 'string') return null
    const type = raw.type === 'key' || raw.type === 'wif' ? raw.type : 'seed'
    const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : ''
    markSecretsPresentInCache([cleanId, raw.walletId])
    return { walletId: raw.walletId, type, secret: raw.secret, createdAt }
  } catch {
    return null
  }
}

export const patchRemoteSecret = async (
  walletId: string,
  payload: {
    secret: string
    type?: 'seed' | 'key' | 'wif'
    expectedAddress?: string
    chainFamily?: ChainFamily
    addressType?: BitcoinAddressType
    derivationPath?: string
  }
): Promise<{ success: boolean; error?: string }> => {
  const cleanId = walletId.trim()
  if (!cleanId) return { success: false, error: 'Missing walletId' }
  await ensureActiveSession()
  try {
    const res = await fetch(`/api/secrets/${encodeURIComponent(cleanId)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      const errRaw: unknown = await res.json().catch(() => null)
      const errMsg = isRecord(errRaw) && typeof errRaw.error === 'string' ? errRaw.error : `HTTP ${res.status}`
      return { success: false, error: errMsg }
    }
    markSecretsPresentInCache([
      cleanId,
      ...(payload.expectedAddress ? [payload.expectedAddress] : []),
    ])
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error updating secret' }
  }
}

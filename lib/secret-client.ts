// lib/secret-client.ts — Client-side API caller for /api/secrets with session auto-bootstrap, verification, and rate-limit handling
import type { BitcoinAddressType } from '@/lib/btc'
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

let sessionInitPromise: Promise<boolean> | null = null

export const ensureActiveSession = async (): Promise<boolean> => {
  if (sessionInitPromise) return sessionInitPromise
  sessionInitPromise = (async () => {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
      })
      if (!res.ok) return false
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean }
      return Boolean(data.ok)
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
      const errBody = (await res.json().catch(() => ({}))) as { error?: string }
      return { success: false, verified: false, error: errBody.error || `HTTP ${res.status}` }
    }

    const data = (await res.json()) as SecretBatchUploadResult
    const first = data.results?.[0]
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

    const data = (await res.json().catch(() => ({}))) as SecretBatchUploadResult
    if (!res.ok) {
      return {
        success: false,
        uploadedCount: data.uploadedCount ?? 0,
        failedCount: data.failedCount ?? items.length,
        results: data.results ?? items.map((i) => ({ walletId: i.walletId, verified: false, error: `HTTP ${res.status}` })),
      }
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
    return (await res.json()) as RemoteSecretResponse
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
      const err = (await res.json().catch(() => ({}))) as { error?: string }
      return { success: false, error: err.error || `HTTP ${res.status}` }
    }
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error updating secret' }
  }
}

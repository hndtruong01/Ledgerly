// lib/sheets/runs-proxy.ts — Proxy validation, retry forwarding, and public-columns sanitization for listRuns and listByRun
import {
  isRecord,
  isSheetBusyResponse,
  SHEET_CHUNK_SIZE,
  SHEET_MAX_BUSY_RETRIES,
  SHEET_TIMEOUT_MS,
  type SheetStoreAction,
} from './client'
import { buildSheetRequestKey, createInFlightDeduplicator, isReadOnlySheetAction } from './in-flight-dedup'

const FORBIDDEN_SECRET_KEYS: readonly string[] = [
  'secret',
  'privateKey',
  'seed',
  'seedPhrase',
  'wif',
  'mnemonic',
]

const sleepMs = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export const validateSheetProxyPayload = (
  action: SheetStoreAction,
  restPayload: Record<string, unknown>,
): { valid: true } | { valid: false; error: string } => {
  if (action === 'revealSecretsBatch') {
    const ids = Array.isArray(restPayload.walletIds) ? restPayload.walletIds : null
    if (!ids || ids.length > SHEET_CHUNK_SIZE) {
      return { valid: false, error: `walletIds array (max ${SHEET_CHUNK_SIZE}) is required` }
    }
  }
  if (action === 'listByRun') {
    const runId = typeof restPayload.runId === 'string' ? restPayload.runId.trim() : ''
    if (!runId) {
      return { valid: false, error: 'runId is required for listByRun' }
    }
  }
  if (action === 'saveProgress') {
    const hasShards = Array.isArray(restPayload.shards) && restPayload.shards.length > 0
    const hasCursor = typeof restPayload.cursor === 'string' && /^\d+$/.test(restPayload.cursor.trim())
    if (!hasShards && !hasCursor) {
      return { valid: false, error: 'saveProgress requires shards array or numeric cursor string' }
    }
  }
  return { valid: true }
}

const stripSecretsFromItem = (item: unknown): unknown => {
  if (!isRecord(item)) return item
  const clean: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(item)) {
    if (FORBIDDEN_SECRET_KEYS.includes(k)) continue
    clean[k] = v
  }
  return clean
}

export const sanitizeSheetProxyResponse = (
  action: SheetStoreAction,
  body: Record<string, unknown>,
): Record<string, unknown> => {
  if (action !== 'listByRun' && action !== 'listRuns' && action !== 'list' && action !== 'loadProgress') return body
  const next: Record<string, unknown> = { ...body }
  if (Array.isArray(body.items)) {
    next.items = body.items.map(stripSecretsFromItem)
  }
  if (Array.isArray(body.shards)) {
    next.shards = body.shards.map(stripSecretsFromItem)
  }
  return next
}

const proxyReadDedup = createInFlightDeduplicator<{ status: number; body: Record<string, unknown> }>()

const sendForwardWithRetry = async (
  webappUrl: string,
  bodyWithToken: Record<string, unknown>,
  action: SheetStoreAction,
): Promise<{ status: number; body: Record<string, unknown> }> => {
  for (let attempt = 0; attempt <= SHEET_MAX_BUSY_RETRIES; attempt += 1) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), SHEET_TIMEOUT_MS)
    try {
      const upstream = await fetch(webappUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(bodyWithToken),
        signal: ctrl.signal,
      })
      const parsed: unknown = await upstream.json().catch(() => null)
      const rec: Record<string, unknown> = isRecord(parsed) ? parsed : { ok: upstream.ok }
      const busy = isSheetBusyResponse(rec, upstream.status)
      if (busy && attempt < SHEET_MAX_BUSY_RETRIES) {
        await sleepMs(250 * (attempt + 1))
        continue
      }
      return {
        status: upstream.ok && !busy ? 200 : upstream.status || 502,
        body: sanitizeSheetProxyResponse(action, rec),
      }
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === 'AbortError'
      return {
        status: isTimeout ? 504 : 502,
        body: {
          ok: false,
          error: isTimeout ? 'Upstream Sheet web app timed out (30s)' : 'Upstream Sheet web app unreachable',
        },
      }
    } finally {
      clearTimeout(timer)
    }
  }
  return { status: 503, body: { ok: false, busy: true, error: 'busy' } }
}

export const forwardSheetActionWithRetry = async (
  webappUrl: string,
  bodyWithToken: Record<string, unknown>,
  action: SheetStoreAction,
): Promise<{ status: number; body: Record<string, unknown> }> => {
  if (!isReadOnlySheetAction(action)) return sendForwardWithRetry(webappUrl, bodyWithToken, action)
  const { token: _t, ...payloadNoToken } = bodyWithToken
  void _t
  return proxyReadDedup.run(buildSheetRequestKey('proxy', `${webappUrl}:${action}`, payloadNoToken), () =>
    sendForwardWithRetry(webappUrl, bodyWithToken, action),
  )
}

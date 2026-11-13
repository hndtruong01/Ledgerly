// lib/sheets/client.ts — Typed client for POST /api/sheet-store with request/response mappers matching deployed Apps Script
import type { BitcoinAddressType } from '@/lib/btc'
import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
import { ensureActiveSession, type RemoteSecretResponse } from '@/lib/secret-client'
import { markSecretsPresentInCache } from '@/lib/secret-status-client'
import type { ChainFamily, PersistedBalanceSnapshot, RemoteAddressDto } from '@/types/wallet'
import {
  resolveSheetSpecialScore,
  resolveSheetWalletSource,
  type SheetWalletSource,
  toRemoteAddressDto,
  toSheetCheckItem,
  toSheetIndexItem,
  toSheetPricePayload,
  toSheetWalletPayload,
} from './payload-mappers'
import type { SheetCheckScopeMode } from './balance-state'
import { recordSheetCallActivity } from './activity-reconcile'
import { toSheetRunPayload } from './runs-client'
import { enqueueSheetWrite, updateSheetWriteQueueItemProgress } from './write-queue'

export type { SheetCheckScopeMode }
export {
  resolveSheetSpecialScore,
  resolveSheetWalletSource,
  type SheetWalletSource,
  toRemoteAddressDto,
  toSheetCheckItem,
  toSheetIndexItem,
  toSheetPricePayload,
  toSheetWalletPayload,
}

export const SHEET_CHUNK_SIZE = 200, SHEET_TIMEOUT_MS = 30_000, SHEET_MAX_BUSY_RETRIES = 2
export type SheetStoreAction = 'ping' | 'upsertWallets' | 'upsertRuns' | 'listRuns' | 'listByRun' | 'listIndex' | 'list' | 'revealSecret' | 'revealSecretsBatch' | 'listForCheck' | 'updateBalances' | 'setPrices' | 'deleteWallets' | 'rollup' | 'saveProgress' | 'loadProgress'
export const SHEET_STORE_ACTIONS: readonly SheetStoreAction[] = ['ping', 'upsertWallets', 'upsertRuns', 'listRuns', 'listByRun', 'listIndex', 'list', 'revealSecret', 'revealSecretsBatch', 'listForCheck', 'updateBalances', 'setPrices', 'deleteWallets', 'rollup', 'saveProgress', 'loadProgress']
export interface SheetWalletItem {
  id: string; walletId: string; label: string; chain: string; family: ChainFamily; address: string; type: 'watch' | 'seed' | 'key'
  secretType?: 'seed' | 'key' | 'wif'; secret?: string; addressType?: BitcoinAddressType; derivationPath?: string; batchId?: string; runId?: string
  tracked?: boolean; tags?: string[]; listIds?: string[]; note?: string; balance?: PersistedBalanceSnapshot | null; source?: SheetWalletSource | string; specialScore?: number; createdAt?: string
}
export interface SheetRunItem {
  id: string; runId?: string; source: 'vanity' | 'wordlist'; timestamp: string; time?: string; mode: string; workers?: number; workerCount?: number; attempts: number
  valid?: number; matchCount?: number; savedCount?: number; durationMs: number; durationSec?: number; speed?: number; stopReason?: string; patterns?: string; patternSummary?: string; chainFamily?: string; labelPrefix?: string
}
export interface SheetPriceItem { chain: string; price: number; at: string }
export interface SheetIndexItem { date: string; fileId: string; url: string; wallets: number; runs: number; checked: number; funded: number }
export interface SheetListIndexResult { ok: boolean; status: number; items: SheetIndexItem[]; overviewUrl: string | null; raw: Record<string, unknown> | null; error?: string }
export interface SheetListParams { date?: string; offset?: number; limit?: number }
export interface SheetListResult { items: RemoteAddressDto[]; total: number }
export interface SheetCheckItem { id: string; walletId: string; address: string; chain: string; family: ChainFamily }
export type SheetCheckStatus = 'ok' | 'rate_limited' | 'timeout' | 'bad_rpc'
export interface SheetBalanceUpdateItem { walletId: string; address?: string; chain?: string; balance?: string; usdt?: string; usdc?: string; symbol?: string; lastCheckedAt?: string; checkStatus?: SheetCheckStatus; error?: string }
export interface SheetListForCheckParams { limit?: number; chain?: string; mode?: SheetCheckScopeMode; olderThanHours?: number; excludeIds?: readonly string[]; runId?: string }
export interface SheetActionResult {
  ok: boolean; status: number; succeededCount: number; failedCount: number
  failures: Array<{ address?: string; walletId?: string; error: string }>; raw: Record<string, unknown> | null; error?: string; busy?: boolean
}
export const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))
export const isSheetStoreAction = (v: unknown): v is SheetStoreAction => typeof v === 'string' && SHEET_STORE_ACTIONS.some((a) => a === v)
export const isSheetBusyResponse = (raw: unknown, status: number): boolean =>
  status === 429 || status === 503 || (isRecord(raw) && (raw.busy === true || raw.status === 'busy' || (typeof raw.error === 'string' && raw.error.toLowerCase().includes('busy'))))
const delayMs = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const parseFailures = (raw: unknown): Array<{ address?: string; walletId?: string; error: string }> =>
  !Array.isArray(raw) ? [] : raw.filter(isRecord).map((f) => ({
    ...(typeof f.address === 'string' ? { address: f.address } : {}), ...(typeof f.walletId === 'string' ? { walletId: f.walletId } : {}),
    error: typeof f.error === 'string' ? f.error : 'Sheet item error',
  }))

const countReqItems = (b: Record<string, unknown>): number =>
  Array.isArray(b.items) ? b.items.length : Array.isArray(b.walletIds) ? b.walletIds.length : typeof b.walletId === 'string' ? 1 : 0
const readAckSucceeded = (rec: Record<string, unknown> | null): { hasAck: boolean; count: number } => {
  if (!rec) return { hasAck: false, count: 0 }
  if (typeof rec.succeededCount === 'number') return { hasAck: true, count: Math.max(0, rec.succeededCount) }
  if (typeof rec.upserted === 'number' || typeof rec.updated === 'number') {
    return { hasAck: true, count: Math.max(0, (typeof rec.upserted === 'number' ? rec.upserted : 0) + (typeof rec.updated === 'number' ? rec.updated : 0)) }
  }
  if (typeof rec.saved === 'number') return { hasAck: true, count: Math.max(0, rec.saved) }
  if (typeof rec.count === 'number') return { hasAck: true, count: Math.max(0, rec.count) }
  return { hasAck: false, count: 0 }
}

const sendSingleSheetPost = async (bodyObj: Record<string, unknown>): Promise<SheetActionResult> => {
  await ensureActiveSession()
  const actionStr = typeof bodyObj.action === 'string' ? bodyObj.action : 'unknown', reqCount = countReqItems(bodyObj), t0 = performance.now()
  for (let attempt = 0; attempt <= SHEET_MAX_BUSY_RETRIES; attempt += 1) {
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), SHEET_TIMEOUT_MS)
    try {
      const res = await fetch('/api/sheet-store', { method: 'POST', credentials: 'same-origin', redirect: 'follow', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyObj), signal: ctrl.signal })
      const raw: unknown = await res.json().catch(() => null), rec = isRecord(raw) ? raw : null, busy = isSheetBusyResponse(rec, res.status)
      if (busy && attempt < SHEET_MAX_BUSY_RETRIES) { await delayMs(250 * (attempt + 1)); continue }
      const ok = res.ok && (!rec || rec.ok !== false) && !busy, failures = rec ? parseFailures(rec.failures) : []
      const failedCount = rec && typeof rec.failedCount === 'number' ? rec.failedCount : failures.length
      const ack = readAckSucceeded(rec), itemLen = rec && Array.isArray(rec.items) ? rec.items.length : reqCount
      const succeededCount = ack.hasAck ? ack.count : ok ? Math.max(0, reqCount - failedCount) : 0
      const error = !ok ? (rec && typeof rec.error === 'string' ? rec.error : busy ? 'busy' : `HTTP ${res.status}`) : undefined
      recordSheetCallActivity({ action: actionStr, itemCount: reqCount > 0 ? reqCount : itemLen, ok, errorText: error, durationMs: performance.now() - t0, busy, raw: rec })
      return { ok, status: res.status, succeededCount, failedCount, failures, raw: rec, ...(error ? { error } : {}), ...(busy ? { busy: true } : {}) }
    } catch (err: unknown) {
      const msg = err instanceof Error && err.name === 'AbortError' ? 'Sheet request timed out after 30s' : 'Sheet network request failed'
      recordSheetCallActivity({ action: actionStr, itemCount: reqCount, ok: false, errorText: msg, durationMs: performance.now() - t0 })
      return { ok: false, status: 504, succeededCount: 0, failedCount: 0, failures: [{ error: msg }], raw: null, error: msg }
    } finally { clearTimeout(timer) }
  }
  recordSheetCallActivity({ action: actionStr, itemCount: reqCount, ok: false, errorText: 'busy', durationMs: performance.now() - t0, busy: true })
  return { ok: false, status: 503, succeededCount: 0, failedCount: 0, failures: [{ error: 'busy' }], raw: null, error: 'busy', busy: true }
}

export const postSheetStoreAction = async (action: SheetStoreAction, payload: Record<string, unknown> = {}): Promise<SheetActionResult> => {
  const items = Array.isArray(payload.items) ? payload.items : null
  if (!items || items.length <= SHEET_CHUNK_SIZE) return sendSingleSheetPost({ ...payload, action })
  let succeededCount = 0, failedCount = 0, lastRaw: Record<string, unknown> | null = null
  const failures: Array<{ address?: string; walletId?: string; error: string }> = []
  for (let offset = 0; offset < items.length; offset += SHEET_CHUNK_SIZE) {
    const chunk = items.slice(offset, offset + SHEET_CHUNK_SIZE), res = await sendSingleSheetPost({ ...payload, items: chunk, action })
    lastRaw = res.raw
    if (!res.ok) {
      failedCount += res.failedCount > 0 ? res.failedCount : chunk.length
      failures.push(...(res.failures.length > 0 ? res.failures : [{ error: res.error ?? 'Sheet chunk failed' }]))
    } else {
      succeededCount += res.succeededCount; failedCount += res.failedCount; failures.push(...res.failures)
    }
  }
  const ok = failedCount === 0
  return { ok, status: ok ? 200 : 207, succeededCount, failedCount, failures, raw: lastRaw, ...(ok ? {} : { error: failures[0]?.error ?? 'Sheet batch failed' }) }
}

export const sheetPing = async (): Promise<SheetActionResult> => postSheetStoreAction('ping')
export const sheetUpsertRuns = async (items: readonly SheetRunItem[]): Promise<SheetActionResult> => postSheetStoreAction('upsertRuns', { items: items.map(toSheetRunPayload) })
export const sheetUpdateBalances = async (items: readonly SheetBalanceUpdateItem[]): Promise<SheetActionResult> => postSheetStoreAction('updateBalances', { items })
export const sheetSetPrices = async (items: readonly SheetPriceItem[]): Promise<SheetActionResult> => postSheetStoreAction('setPrices', { items: items.map(toSheetPricePayload) })

export const sheetUpsertWallets = async (items: readonly SheetWalletItem[], onProgress?: (progress: BulkSaveProgress) => void): Promise<BulkSaveProgress> => {
  const total = items.length, state: BulkSaveProgress = { processed: 0, total, succeeded: 0, failed: 0, failures: [] }
  if (total === 0) { onProgress?.(state); return state }
  return enqueueSheetWrite(total, async () => {
    for (let offset = 0; offset < total; offset += SHEET_CHUNK_SIZE) {
      const chunk = items.slice(offset, offset + SHEET_CHUNK_SIZE), res = await sendSingleSheetPost({ action: 'upsertWallets', items: chunk.map(toSheetWalletPayload) })
      if (!res.ok) {
        state.failed += chunk.length; const msg = res.error ?? 'Sheet upsertWallets failed'
        state.failures.push(...(res.failures.length > 0 ? res.failures : chunk.map((c) => ({ address: c.address, walletId: c.walletId || c.id, error: msg }))))
      } else {
        const ack = readAckSucceeded(res.raw), chunkFailed = res.failedCount
        const chunkSucceeded = ack.hasAck ? ack.count : Math.max(0, chunk.length - chunkFailed)
        state.succeeded += chunkSucceeded; state.failed += chunkFailed; if (res.failures.length > 0) state.failures.push(...res.failures)
        const failedSet = new Set(res.failures.map((f) => (f.walletId ?? f.address)?.toLowerCase()).filter((a): a is string => Boolean(a)))
        const savedKeys = chunk.filter((it) => it.type !== 'watch' && !failedSet.has((it.walletId || it.id).toLowerCase()) && !failedSet.has(it.address.toLowerCase())).flatMap((it) => [it.id, it.walletId, it.address])
        if (savedKeys.length > 0 && chunkSucceeded > 0) markSecretsPresentInCache(savedKeys)
      }
      updateSheetWriteQueueItemProgress(chunk.length)
      state.processed = Math.min(total, offset + chunk.length); onProgress?.({ ...state, failures: [...state.failures] })
    }
    return state
  })
}

export const sheetListIndex = async (): Promise<SheetListIndexResult> => {
  const res = await postSheetStoreAction('listIndex'), rawArr = res.raw && Array.isArray(res.raw.items) ? res.raw.items : []
  const items = rawArr.filter(isRecord).map(toSheetIndexItem).filter((x): x is SheetIndexItem => x !== null)
  const newestItem = [...items].sort((a, b) => b.date.localeCompare(a.date)).find((i) => i.url.length > 0)
  const topUrl = res.raw && typeof res.raw.overviewUrl === 'string' && res.raw.overviewUrl.trim() ? res.raw.overviewUrl.trim() : res.raw && typeof res.raw.url === 'string' && res.raw.url.trim() ? res.raw.url.trim() : null
  return { ok: res.ok, status: res.status, items, overviewUrl: topUrl ?? newestItem?.url ?? null, raw: res.raw, ...(res.error ? { error: res.error } : {}) }
}

export const sheetList = async (params: SheetListParams = {}): Promise<SheetListResult> => {
  const payload: Record<string, unknown> = {}
  if (params.date) payload.date = params.date; if (typeof params.offset === 'number') payload.offset = params.offset; if (typeof params.limit === 'number') payload.limit = params.limit
  const res = await postSheetStoreAction('list', payload)
  if (!res.ok || !res.raw) return { items: [], total: 0 }
  const items = (Array.isArray(res.raw.items) ? res.raw.items : []).filter(isRecord).map(toRemoteAddressDto).filter((d): d is RemoteAddressDto => d !== null)
  return { items, total: typeof res.raw.total === 'number' ? res.raw.total : items.length }
}

export const sheetRevealSecret = async (walletId: string): Promise<RemoteSecretResponse | null> => {
  const cleanId = walletId.trim(); if (!cleanId) return null
  const res = await postSheetStoreAction('revealSecret', { walletId: cleanId })
  if (!res.ok || !res.raw) return null
  const src = isRecord(res.raw.item) ? res.raw.item : res.raw, secretStr = typeof src.secret === 'string' ? src.secret.trim() : ''; if (!secretStr) return null
  const rId = typeof src.walletId === 'string' && src.walletId.trim() ? src.walletId.trim() : cleanId
  const rawSecretType = typeof src.secretType === 'string' ? src.secretType.trim() : typeof src.type === 'string' ? src.type.trim() : 'seed'
  const type: 'seed' | 'key' | 'wif' = rawSecretType === 'key' || rawSecretType === 'wif' ? rawSecretType : 'seed'
  markSecretsPresentInCache([cleanId, rId])
  return { walletId: rId, type, secret: secretStr, createdAt: typeof src.createdAt === 'string' ? src.createdAt : new Date().toISOString() }
}

export const sheetListForCheck = async (params: SheetListForCheckParams = {}): Promise<SheetCheckItem[]> => {
  const payload: Record<string, unknown> = {
    mode: params.mode ?? 'unchecked',
    olderThanHours: typeof params.olderThanHours === 'number' && Number.isFinite(params.olderThanHours) && params.olderThanHours > 0 ? params.olderThanHours : 24,
    ...(typeof params.limit === 'number' ? { limit: params.limit } : {}),
    ...(params.chain ? { chain: params.chain } : {}),
    ...(params.excludeIds && params.excludeIds.length > 0 ? { excludeIds: params.excludeIds } : {}),
    ...(params.runId ? { runId: params.runId } : {}),
  }
  const res = await postSheetStoreAction('listForCheck', payload)
  if (!res.ok || !res.raw) return []
  return (Array.isArray(res.raw.items) ? res.raw.items : []).filter(isRecord).map(toSheetCheckItem).filter((d): d is SheetCheckItem => d !== null)
}

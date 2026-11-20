// lib/sheets/progress-client.ts — Client for saveProgress and loadProgress with Sheet primary store and MongoDB + browser localStorage fallback
import {
  computeAllWorkerShardsForDate,
  parseNonNegativeBigInt,
  shardVisitToCursor,
  toUtcDateKey,
  type DateWorkerShardRange,
  type DeterministicMode,
  type SequentialWordCount,
  type ShardCheckpoint,
  type WordlistStreamPhase,
} from '@/lib/wordlist-sequential'
import { nowVietnamIsoString, toVietnamIsoString } from '@/lib/time-vn'
import { isRecord, postSheetStoreAction } from './client'

export const WORDLIST_PROGRESS_STORAGE_KEY = 'ledgerly.wordlist.shard.progress.v2'
export type ProgressStorageSource = 'sheet' | 'mongodb' | 'local' | 'none'

export interface SaveProgressResult { ok: boolean; source: ProgressStorageSource; shards: ShardCheckpoint[] }
export interface LoadProgressResult { source: ProgressStorageSource; shards: Record<string, ShardCheckpoint> }

const sanitizeDigits = (v: unknown, fallback = '0'): string => {
  if (typeof v === 'bigint') return v >= BigInt(0) ? v.toString() : fallback
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return String(Math.floor(v))
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) return v.trim()
  return fallback
}

export const toShardCheckpoint = (raw: Record<string, unknown>): ShardCheckpoint | null => {
  const shardId = typeof raw.shardId === 'string' ? raw.shardId.trim() : ''
  if (!shardId) return null
  const mode: DeterministicMode = raw.mode === 'sequential' ? 'sequential' : 'permuted'
  const wordCount: SequentialWordCount = Number(raw.wordCount) === 24 ? 24 : 12
  const dateKey = typeof raw.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateKey.trim()) ? raw.dateKey.trim() : toUtcDateKey()
  const daySlot = Math.max(0, Math.min(364, Math.floor(Number(raw.daySlot) || 0)))
  const workerCount = Math.max(1, Math.min(64, Math.floor(Number(raw.workerCount) || 1)))
  const workerId = Math.max(0, Math.min(workerCount - 1, Math.floor(Number(raw.workerId) || 0)))
  const phase: WordlistStreamPhase = raw.phase === 'weak' ? 'weak' : 'main'
  const attempts = Math.max(0, Math.floor(Number(raw.attempts) || 0))
  const updatedAt = typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)) ? toVietnamIsoString(raw.updatedAt) : nowVietnamIsoString()
  return {
    shardId, dateKey, daySlot, workerId, workerCount, mode, wordCount,
    rangeStart: sanitizeDigits(raw.rangeStart, '0'), rangeEnd: sanitizeDigits(raw.rangeEnd, '1'), rangeTotal: sanitizeDigits(raw.rangeTotal, '1'),
    visitIndex: sanitizeDigits(raw.visitIndex, '0'), cursor: sanitizeDigits(raw.cursor, '0'), total: sanitizeDigits(raw.total, '1'),
    attempts, phase, updatedAt,
  }
}

export const buildInitialShardCheckpoint = (shard: DateWorkerShardRange): ShardCheckpoint => {
  const step0 = shardVisitToCursor(shard, BigInt(0))
  return {
    shardId: shard.shardId, dateKey: shard.dateKey, daySlot: shard.daySlot, workerId: shard.workerId, workerCount: shard.workerCount,
    mode: shard.mode, wordCount: shard.wordCount, rangeStart: shard.start.toString(), rangeEnd: shard.end.toString(), rangeTotal: shard.size.toString(),
    visitIndex: '0', cursor: step0.cursor.toString(), total: shard.totalSpace.toString(), attempts: 0, phase: step0.phase, updatedAt: nowVietnamIsoString(),
  }
}

const readLocalProgressMap = (): Record<string, ShardCheckpoint> => {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(WORDLIST_PROGRESS_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return {}
    const out: Record<string, ShardCheckpoint> = {}
    for (const val of Object.values(parsed)) {
      if (!isRecord(val)) continue
      const cp = toShardCheckpoint(val)
      if (cp) out[cp.shardId] = cp
    }
    return out
  } catch { return {} }
}

const writeLocalProgressShards = (items: readonly ShardCheckpoint[]): void => {
  if (typeof window === 'undefined' || items.length === 0) return
  try {
    const current = readLocalProgressMap()
    for (const item of items) current[item.shardId] = item
    window.localStorage.setItem(WORDLIST_PROGRESS_STORAGE_KEY, JSON.stringify(current))
  } catch {}
}

const saveMongoFallback = async (shards: readonly ShardCheckpoint[]): Promise<boolean> => {
  try {
    const res = await fetch('/api/wordlist/progress', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shards }),
    })
    return res.ok
  } catch { return false }
}

const loadMongoFallback = async (params: { mode: DeterministicMode; wordCount: SequentialWordCount; dateKey?: string }): Promise<ShardCheckpoint[]> => {
  try {
    const qs = new URLSearchParams({ mode: params.mode, wordCount: String(params.wordCount) })
    if (params.dateKey) qs.set('dateKey', params.dateKey)
    const res = await fetch(`/api/wordlist/progress?${qs.toString()}`, { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } })
    if (!res.ok) return []
    const body: unknown = await res.json().catch(() => null)
    if (!isRecord(body) || !Array.isArray(body.shards)) return []
    return body.shards.filter(isRecord).map(toShardCheckpoint).filter((x): x is ShardCheckpoint => x !== null)
  } catch { return [] }
}

export const saveProgress = async (input: ShardCheckpoint | readonly ShardCheckpoint[]): Promise<SaveProgressResult> => {
  const shards: ShardCheckpoint[] = Array.isArray(input) ? [...input] : [input]
  if (shards.length === 0) return { ok: true, source: 'none', shards: [] }
  writeLocalProgressShards(shards)
  const primary = shards[0]
  const [sheetRes, mongoOk] = await Promise.all([
    postSheetStoreAction('saveProgress', {
      cursor: primary.cursor, visitIndex: primary.visitIndex, total: primary.total, attempts: primary.attempts,
      mode: primary.mode, wordCount: primary.wordCount, dateKey: primary.dateKey, shards,
    }).catch(() => ({ ok: false })),
    saveMongoFallback(shards),
  ])
  if (sheetRes.ok) return { ok: true, source: 'sheet', shards }
  if (mongoOk) return { ok: true, source: 'mongodb', shards }
  return { ok: true, source: 'local', shards }
}

const pickNewerCheckpoint = (a: ShardCheckpoint | undefined, b: ShardCheckpoint): ShardCheckpoint => {
  if (!a) return b
  const visitA = parseNonNegativeBigInt(a.visitIndex), visitB = parseNonNegativeBigInt(b.visitIndex)
  if (visitB !== visitA) return visitB > visitA ? b : a
  return Date.parse(b.updatedAt) >= Date.parse(a.updatedAt) ? b : a
}

export const loadProgress = async (params: {
  mode: DeterministicMode; wordCount: SequentialWordCount; dateKey?: string; workerCount?: number; includeSheet?: boolean
}): Promise<LoadProgressResult> => {
  const dateKey = toUtcDateKey(params.dateKey), workerCount = Math.max(1, Math.floor(params.workerCount ?? 1))
  const expectedShards = computeAllWorkerShardsForDate({ wordCount: params.wordCount, mode: params.mode, dateKey, workerCount })
  const merged: Record<string, ShardCheckpoint> = {}
  for (const s of expectedShards) merged[s.shardId] = buildInitialShardCheckpoint(s)

  let source: ProgressStorageSource = 'none'
  const localMap = readLocalProgressMap()
  for (const s of expectedShards) {
    const loc = localMap[s.shardId]
    if (loc) {
      merged[s.shardId] = pickNewerCheckpoint(merged[s.shardId], loc)
      if (parseNonNegativeBigInt(loc.visitIndex) > BigInt(0) || loc.attempts > 0) source = 'local'
    }
  }
  const sheetPromise = params.includeSheet
    ? postSheetStoreAction('loadProgress', { mode: params.mode, wordCount: params.wordCount, dateKey, workerCount }).catch(() => null)
    : Promise.resolve(null)
  const [sheetRes, mongoList] = await Promise.all([
    sheetPromise,
    loadMongoFallback({ mode: params.mode, wordCount: params.wordCount, dateKey }),
  ])
  for (const m of mongoList) {
    if (merged[m.shardId]) {
      merged[m.shardId] = pickNewerCheckpoint(merged[m.shardId], m)
      if (parseNonNegativeBigInt(m.visitIndex) > BigInt(0) || m.attempts > 0) source = 'mongodb'
    }
  }
  if (sheetRes && sheetRes.ok && sheetRes.raw) {
    const rawShards = Array.isArray(sheetRes.raw.shards) ? sheetRes.raw.shards : Array.isArray(sheetRes.raw.items) ? sheetRes.raw.items : []
    for (const r of rawShards) {
      if (!isRecord(r)) continue
      const cp = toShardCheckpoint(r)
      if (cp && merged[cp.shardId]) { merged[cp.shardId] = pickNewerCheckpoint(merged[cp.shardId], cp); source = 'sheet' }
    }
  }
  writeLocalProgressShards(Object.values(merged))
  return { source, shards: merged }
}

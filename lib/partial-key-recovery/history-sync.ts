// lib/partial-key-recovery/history-sync.ts — Non-blocking client sync helpers for non-secret Key Recovery history
import { sanitizeRecoveryHistoryRecord, toRemoteSyncPayload } from './history-sanitize'
import type { RecoveryHistoryFilter, RecoveryHistoryRecord } from './history-types'

const ENDPOINT = '/api/recover/history'

export type FetchRemoteHistoryResult =
  | { readonly ok: true; readonly runs: RecoveryHistoryRecord[] }
  | { readonly ok: false; readonly error: string }

export const fetchRemoteRecoveryHistory = async (
  filter: RecoveryHistoryFilter = 'all',
): Promise<FetchRemoteHistoryResult> => {
  try {
    const query = filter !== 'all' ? `?filter=${encodeURIComponent(filter)}` : ''
    const res = await fetch(`${ENDPOINT}${query}`, { method: 'GET', cache: 'no-store' })
    if (!res.ok) return { ok: false, error: 'Sync offline · saved locally' }
    const data: unknown = await res.json().catch(() => null)
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'Sync offline · saved locally' }
    }
    const map = new Map<string, unknown>(Object.entries(data))
    if (map.get('offline') === true) return { ok: false, error: 'Sync offline · saved locally' }
    const rawRuns = map.get('runs')
    if (!Array.isArray(rawRuns)) return { ok: true, runs: [] }
    const runs: RecoveryHistoryRecord[] = []
    for (const item of rawRuns) {
      const clean = sanitizeRecoveryHistoryRecord(item, 'synced')
      if (clean) runs.push({ ...clean, source: 'synced' })
    }
    return { ok: true, runs }
  } catch {
    return { ok: false, error: 'Sync offline · saved locally' }
  }
}

export const pushRemoteRecoveryHistory = async (record: RecoveryHistoryRecord): Promise<boolean> => {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toRemoteSyncPayload(record)),
    })
    return res.ok
  } catch {
    return false
  }
}

const BATCH_SIZE = 25

export const pushRemoteRecoveryHistoryBatch = async (
  records: readonly RecoveryHistoryRecord[],
): Promise<boolean> => {
  if (records.length === 0) return true
  try {
    for (let i = 0; i < records.length; i += BATCH_SIZE) {
      const chunk = records.slice(i, i + BATCH_SIZE).map(toRemoteSyncPayload)
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: chunk }),
      })
      if (!res.ok) return false
    }
    return true
  } catch {
    return false
  }
}

const statusRank = (status: RecoveryHistoryRecord['status']): number => {
  if (status === 'finished') return 4
  if (status === 'matched') return 3
  if (status === 'paused' || status === 'stopped') return 2
  return 1
}

const hasAheadShardOffset = (local: RecoveryHistoryRecord, remote: RecoveryHistoryRecord): boolean => {
  if (local.shardRanges.length === 0 || local.shardRanges.length !== remote.shardRanges.length) return false
  for (let i = 0; i < local.shardRanges.length; i += 1) {
    const l = local.shardRanges[i]
    const r = remote.shardRanges[i]
    if (!l || !r || l.startIndex !== r.startIndex || l.endIndex !== r.endIndex) continue
    try {
      if (BigInt(l.currentOffset) > BigInt(r.currentOffset)) return true
    } catch {
      continue
    }
  }
  return false
}

export const getRecordsNeedingRemoteSync = (
  local: readonly RecoveryHistoryRecord[],
  remote: readonly RecoveryHistoryRecord[],
  includeMissingSynced: boolean,
): RecoveryHistoryRecord[] => {
  const remoteById = new Map<string, RecoveryHistoryRecord>()
  for (const r of remote) remoteById.set(r.id, r)
  const out: RecoveryHistoryRecord[] = []
  for (const item of local) {
    const rem = remoteById.get(item.id)
    if (!rem) {
      if (item.source !== 'synced' || includeMissingSynced) out.push(item)
      continue
    }
    const localMs = Date.parse(item.updatedAt) || 0
    const remoteMs = Date.parse(rem.updatedAt) || 0
    const localAhead =
      hasAheadShardOffset(item, rem) ||
      statusRank(item.status) > statusRank(rem.status) ||
      item.testedCount > rem.testedCount ||
      item.elapsedMs > rem.elapsedMs ||
      item.matchCount > rem.matchCount ||
      (item.bsgsMeta?.giantStepsDone ?? 0) > (rem.bsgsMeta?.giantStepsDone ?? 0) ||
      (item.kangarooMeta?.dpCount ?? 0) > (rem.kangarooMeta?.dpCount ?? 0) ||
      (item.source !== 'synced' && localMs >= remoteMs) ||
      localMs > remoteMs
    if (localAhead) out.push(item)
  }
  return out
}

export const deleteRemoteRecoveryHistory = async (id: string): Promise<boolean> => {
  try {
    const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    return res.ok
  } catch {
    return false
  }
}

export const clearRemoteRecoveryHistory = async (): Promise<boolean> => {
  try {
    const res = await fetch(`${ENDPOINT}?all=1`, { method: 'DELETE' })
    return res.ok
  } catch {
    return false
  }
}

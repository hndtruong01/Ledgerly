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

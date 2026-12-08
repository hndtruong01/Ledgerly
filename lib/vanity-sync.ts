// lib/vanity-sync.ts — Client write-through, one-time local import, and offline cache sync for /api/vanity/presets, /api/vanity/runs, and /api/vanity/matches
import type { MatchSyncStatus } from '@/lib/autostart-manager'
import { sheetUpsertRuns } from '@/lib/sheets/client'
import { isRunDeletedInCache, markRunsDeletedInCache } from '@/lib/sheets/runs-client'
import { readStorageBackendMode } from '@/lib/storage-backend'
import {
  loadVanityHistory, loadVanityPresets, LOCAL_IMPORTED_FLAG_KEY, MAX_HISTORY_ENTRIES, MAX_SAVED_PRESETS,
  recoverInterruptedVanityRun, sanitizePatternListForStorage, saveVanityHistory, saveVanityPresets,
  type SavedVanityPreset, type VanityRunHistoryEntry, type VanitySyncStatus,
} from '@/lib/vanity-presets'
import { sanitizeTargetGroups } from '@/lib/vanity-target-groups'

export interface VanityMatchEntry {
  id: string; address: string; privateKey?: `0x${string}`; matchedPattern: string; matchedLabel?: string
  highlightRanges: Array<[number, number]>; attempts: number; elapsedMs: number; syncStatus?: MatchSyncStatus
  secretType?: 'key' | 'seed'; wordCount?: 12 | 24; seedPhrase?: string; derivationPath?: string; accountIndex?: number; runId?: string
  sourceAddress?: string; patternKind?: string; batchTag?: string
  targetGroupId?: string; targetGroupLabel?: string; matchedRuleCount?: number; totalGroupRules?: number; targetQualified?: boolean
  matchedPatternIds?: string[]; matchedLabels?: string[]
}

const mergeById = <T extends { id: string }>(remote: T[], local: T[], cap: number): T[] => {
  const seen = new Set<string>()
  const merged: T[] = []
  for (const item of [...remote, ...local]) {
    if (!item?.id || seen.has(item.id)) continue
    seen.add(item.id)
    merged.push(item)
    if (merged.length >= cap) break
  }
  return merged
}

export const hydrateAndSyncVanityPersistence = async (options?: {
  pushLocalPresets?: boolean
}): Promise<{
  presets: SavedVanityPreset[]
  runs: VanityRunHistoryEntry[]
  matches: VanityMatchEntry[]
  syncState: VanitySyncStatus
}> => {
  let localPresets = loadVanityPresets()
  let localRuns = loadVanityHistory()
  const recoveredInterrupted = recoverInterruptedVanityRun()
  if (recoveredInterrupted) {
    localRuns = saveVanityHistory([recoveredInterrupted, ...localRuns.filter((r) => r.id !== recoveredInterrupted.id)])
  }

  try {
    const alreadyImported = typeof window !== 'undefined' && window.localStorage.getItem(LOCAL_IMPORTED_FLAG_KEY) === '1'
    if (!alreadyImported) {
      if (localPresets.length > 0) {
        const resP = await fetch('/api/vanity/presets', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: localPresets }),
        })
        if (!resP.ok) throw new Error(`Presets import HTTP ${resP.status}`)
      }
      if (localRuns.length > 0) {
        const resR = await fetch('/api/vanity/runs', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: localRuns }),
        })
        if (!resR.ok) throw new Error(`Runs import HTTP ${resR.status}`)
      }
      if (typeof window !== 'undefined') {
        try { window.localStorage.setItem(LOCAL_IMPORTED_FLAG_KEY, '1') } catch { /* ignore */ }
      }
    } else if (recoveredInterrupted) {
      await fetch('/api/vanity/runs', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recoveredInterrupted),
      })
    }

    const [presetsRes, runsRes, matchesRes] = await Promise.all([
      fetch('/api/vanity/presets', { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } }),
      fetch('/api/vanity/runs', { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } }),
      fetch('/api/vanity/matches', { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } }),
    ])
    if (!presetsRes.ok || !runsRes.ok) throw new Error('Vanity MongoDB fetch failed')

    const presetsData: { presets?: SavedVanityPreset[] } = await presetsRes.json()
    const runsData: { runs?: VanityRunHistoryEntry[] } = await runsRes.json()
    const matchesData: { matches?: VanityMatchEntry[] } = matchesRes.ok ? await matchesRes.json() : { matches: [] }
    const remotePresets = Array.isArray(presetsData.presets) ? presetsData.presets : []
    const remoteRuns = (Array.isArray(runsData.runs) ? runsData.runs : []).filter((r) => !isRunDeletedInCache(r.id))
    const remoteMatches = Array.isArray(matchesData.matches) ? matchesData.matches : []

    if (options?.pushLocalPresets && localPresets.length > 0) {
      const remoteIds = new Set(remotePresets.map((p) => p.id))
      const unsynced = localPresets.filter((p) => p.patterns.length > 0 && !remoteIds.has(p.id))
      if (unsynced.length > 0) {
        const pushRes = await fetch('/api/vanity/presets', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: unsynced }),
        })
        if (!pushRes.ok) throw new Error(`Preset sync HTTP ${pushRes.status}`)
      }
    }

    localPresets = saveVanityPresets(mergeById(remotePresets, localPresets, MAX_SAVED_PRESETS))
    localRuns = saveVanityHistory(mergeById(remoteRuns, localRuns.filter((r) => !isRunDeletedInCache(r.id)), MAX_HISTORY_ENTRIES))

    return { presets: localPresets, runs: localRuns, matches: remoteMatches, syncState: 'synced' }
  } catch {
    return { presets: localPresets, runs: localRuns, matches: [], syncState: 'offline' }
  }
}

export const writeThroughSaveVanityMatch = async (match: VanityMatchEntry): Promise<boolean> => {
  if (readStorageBackendMode('vanity') === 'sheet') return true
  try {
    const res = await fetch('/api/vanity/matches', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(match),
    })
    return res.ok
  } catch { return false }
}

export const writeThroughClearVanityMatches = async (): Promise<boolean> => {
  try {
    const res = await fetch('/api/vanity/matches?all=1', {
      method: 'DELETE',
      credentials: 'same-origin',
    })
    return res.ok
  } catch {
    return false
  }
}

export const writeThroughCreatePresetResult = async (preset: SavedVanityPreset): Promise<{ ok: boolean; error?: string }> => {
  try {
    const clean = { ...preset, patterns: sanitizePatternListForStorage(preset.patterns), ...(preset.targetGroups?.length ? { targetGroups: sanitizeTargetGroups(preset.targetGroups) } : {}) }
    const res = await fetch('/api/vanity/presets', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(clean),
    })
    if (res.ok) return { ok: true }
    const raw: unknown = await res.json().catch(() => null)
    const err = raw && typeof raw === 'object' && 'error' in raw && typeof raw.error === 'string' ? raw.error : `HTTP ${res.status}`
    return { ok: false, error: err }
  } catch { return { ok: false, error: 'Network error' } }
}

export const writeThroughCreatePreset = async (preset: SavedVanityPreset): Promise<boolean> =>
  (await writeThroughCreatePresetResult(preset)).ok

export const writeThroughRenamePreset = async (id: string, name: string): Promise<boolean> => {
  try {
    const res = await fetch('/api/vanity/presets', {
      method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, name }),
    })
    return res.ok
  } catch { return false }
}

export const writeThroughDeletePreset = async (id: string): Promise<boolean> => {
  try {
    const res = await fetch(`/api/vanity/presets?id=${encodeURIComponent(id)}`, {
      method: 'DELETE', credentials: 'same-origin',
    })
    return res.ok
  } catch { return false }
}

export const writeThroughRecordRun = async (run: VanityRunHistoryEntry, keepalive = false): Promise<boolean> => {
  if (isRunDeletedInCache(run.id)) return false
  const sheetPromise = sheetUpsertRuns([{
    id: run.id, runId: run.id, source: run.source === 'wordlist' ? 'wordlist' : 'vanity', timestamp: run.timestamp, time: run.timestamp,
    patterns: run.patternSummary, patternSummary: run.patternSummary, mode: run.mode, workers: run.workerCount, workerCount: run.workerCount,
    attempts: run.attempts, durationMs: run.durationMs, durationSec: Number((run.durationMs / 1000).toFixed(2)), speed: run.speed,
    stopReason: run.stopReason, matchCount: run.matchCount, savedCount: run.savedCount ?? 0, ...(run.seedWordCount ? { seedWordCount: run.seedWordCount } : {}),
  }]).then((r) => r.ok).catch(() => false)
  try {
    const clean = { ...run, patterns: sanitizePatternListForStorage(run.patterns), ...(run.targetGroups?.length ? { targetGroups: sanitizeTargetGroups(run.targetGroups) } : {}) }
    const [res] = await Promise.all([
      fetch('/api/vanity/runs', { method: 'POST', credentials: 'same-origin', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(clean) }),
      sheetPromise,
    ])
    if (isRunDeletedInCache(run.id)) {
      await fetch(`/api/vanity/runs?id=${encodeURIComponent(run.id)}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => null)
      return false
    }
    return res.ok
  } catch { return false }
}

export const writeThroughDeleteRun = async (id: string): Promise<boolean> => {
  markRunsDeletedInCache([id])
  try { return (await fetch(`/api/vanity/runs?id=${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' })).ok } catch { return false }
}

export const writeThroughClearRuns = async (): Promise<boolean> => {
  try { return (await fetch('/api/vanity/runs?all=1', { method: 'DELETE', credentials: 'same-origin' })).ok } catch { return false }
}

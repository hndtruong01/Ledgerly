// lib/sheets/runs-mappers.ts — Payload mappers and MongoDB+Sheet merge helper for Sheet Runs
import { toVietnamIsoString } from '@/lib/time-vn'
import type { VanityPatternInput, VanityStopMode, VanityStopReason } from '@/lib/vanity-rules'
import type { VanityRunHistoryEntry } from '@/lib/vanity-presets'
import { parseOptionalVanitySeedWordCount } from '@/lib/vanity-seed-words'
import type { ChainFamily, PersistedBalanceSnapshot, WalletStorageOrigin } from '@/types/wallet'
import type { SheetRunItem } from './client'

export interface SheetRunPayload {
  runId: string; time: string; source: 'vanity' | 'wordlist'; patterns: string; mode: string; seedWordCount?: 12 | 24; workers: number
  attempts: number; durationSec: number; speed: number; stopReason: string; matchCount: number; savedCount: number
}

export interface MergedVanityRunEntry extends VanityRunHistoryEntry {
  source: 'vanity' | 'wordlist'; durationSec: number; savedCount: number; origin: 'mongodb' | 'sheet' | 'both'
}

export interface RunWalletPublicItem {
  id: string; walletId: string; label: string; address: string; chain: string; chainFamily: ChainFamily; type: 'watch' | 'seed' | 'key'
  derivationPath?: string; runId: string; source: string; pattern: string; specialScore: number; specialTier: string
  balance?: PersistedBalanceSnapshot | null; storageOrigin: WalletStorageOrigin; createdAt: string
}

const VALID_STOP_REASONS: readonly VanityStopReason[] = [
  'Target matches reached', 'Time limit reached', 'Attempts limit reached', 'User stop', 'Interrupted by reload',
]

const toVanityStopReason = (raw: string): VanityStopReason => {
  const found = VALID_STOP_REASONS.find((r) => r.toLowerCase() === raw.trim().toLowerCase())
  if (found) return found
  const lower = raw.toLowerCase()
  if (lower.includes('match') || lower.includes('target')) return 'Target matches reached'
  if (lower.includes('time') || lower.includes('duration')) return 'Time limit reached'
  if (lower.includes('attempt')) return 'Attempts limit reached'
  return lower.includes('interrupt') || lower.includes('reload') ? 'Interrupted by reload' : 'User stop'
}

export const toSheetRunPayload = (item: SheetRunItem): SheetRunPayload => {
  const runId = (item.runId ?? item.id).trim(), time = toVietnamIsoString(item.time ?? item.timestamp)
  const source: 'vanity' | 'wordlist' = item.source === 'wordlist' ? 'wordlist' : 'vanity'
  const patterns = (item.patterns ?? item.patternSummary ?? item.labelPrefix ?? '').trim() || (source === 'wordlist' ? 'Wordlist' : 'Vanity')
  const mode = item.mode.trim() || 'prefix', rawWorkers = typeof item.workers === 'number' && Number.isFinite(item.workers) ? item.workers : item.workerCount
  const workers = typeof rawWorkers === 'number' && Number.isFinite(rawWorkers) ? Math.max(1, Math.floor(rawWorkers)) : 1
  const attempts = Math.max(0, Math.floor(item.attempts || 0))
  const durationSec = typeof item.durationSec === 'number' && Number.isFinite(item.durationSec) ? Math.max(0, Number(item.durationSec.toFixed(2))) : Math.max(0, Number(((item.durationMs || 0) / 1000).toFixed(2)))
  const speed = typeof item.speed === 'number' && Number.isFinite(item.speed) ? Math.max(0, Math.round(item.speed)) : durationSec > 0 ? Math.max(0, Math.round(attempts / durationSec)) : 0
  const stopReason = (item.stopReason ?? 'User stop').trim() || 'User stop'
  const matchCount = Math.max(0, Math.floor(item.matchCount ?? item.valid ?? 0)), savedCount = Math.max(0, Math.floor(item.savedCount ?? 0))
  const seedWordCount = parseOptionalVanitySeedWordCount(item.seedWordCount)
  return { runId, time, source, patterns, mode, ...(seedWordCount ? { seedWordCount } : {}), workers, attempts, durationSec, speed, stopReason, matchCount, savedCount }
}

export const toSheetRunRecord = (r: Record<string, unknown>): SheetRunPayload | null => {
  const runId = typeof r.runId === 'string' && r.runId.trim() ? r.runId.trim() : typeof r.id === 'string' && r.id.trim() ? r.id.trim() : ''
  if (!runId) return null
  const time = typeof r.time === 'string' && r.time.trim() ? r.time.trim() : typeof r.timestamp === 'string' && r.timestamp.trim() ? r.timestamp.trim() : toVietnamIsoString()
  const rawSource = typeof r.source === 'string' ? r.source.trim().toLowerCase() : '', source: 'vanity' | 'wordlist' = rawSource === 'wordlist' || runId.startsWith('wl-run-') ? 'wordlist' : 'vanity'
  const patterns = typeof r.patterns === 'string' && r.patterns.trim() ? r.patterns.trim() : typeof r.patternSummary === 'string' && r.patternSummary.trim() ? r.patternSummary.trim() : source === 'wordlist' ? 'Wordlist' : 'Vanity'
  const mode = typeof r.mode === 'string' && r.mode.trim() ? r.mode.trim() : 'prefix', workers = Math.max(1, Math.floor(Number(r.workers ?? r.workerCount ?? 1) || 1))
  const seedWordCount = parseOptionalVanitySeedWordCount(r.seedWordCount)
  const attempts = Math.max(0, Math.floor(Number(r.attempts ?? 0) || 0))
  const durationSec = r.durationSec !== undefined ? Math.max(0, Number(Number(r.durationSec).toFixed(2)) || 0) : Math.max(0, Number(((Number(r.durationMs ?? 0) || 0) / 1000).toFixed(2)))
  const speed = Math.max(0, Math.round(Number(r.speed ?? (durationSec > 0 ? attempts / durationSec : 0)) || 0)), stopReason = typeof r.stopReason === 'string' && r.stopReason.trim() ? r.stopReason.trim() : 'User stop'
  const matchCount = Math.max(0, Math.floor(Number(r.matchCount ?? r.valid ?? 0) || 0)), savedCount = Math.max(0, Math.floor(Number(r.savedCount ?? 0) || 0))
  return { runId, time, source, patterns, mode, ...(seedWordCount ? { seedWordCount } : {}), workers, attempts, durationSec, speed, stopReason, matchCount, savedCount }
}

const buildFallbackPatterns = (summary: string, modeStr: string): VanityPatternInput[] => {
  const mode: VanityPatternInput['mode'] = modeStr === 'suffix' || modeStr === 'both' || modeStr === 'contains' ? modeStr : 'prefix'
  const hex = summary.replace(/^prefix:|^suffix:|^contains:/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, 8) || 'dead'
  return [{ id: 'pat-0', mode, prefix: mode === 'suffix' ? '' : hex, suffix: mode === 'suffix' ? hex : '' }]
}

export const mergeMongoAndSheetRuns = (
  mongoRuns: readonly VanityRunHistoryEntry[], sheetRuns: readonly SheetRunPayload[], localSavedByRunId: ReadonlyMap<string, number>, isDeletedFn: (runId: string) => boolean,
): MergedVanityRunEntry[] => {
  const map = new Map<string, MergedVanityRunEntry>()
  for (const m of mongoRuns) {
    if (isDeletedFn(m.id)) continue
    const source: 'vanity' | 'wordlist' = m.source === 'wordlist' || m.id.startsWith('wl-run-') || m.patternSummary.toLowerCase().startsWith('wordlist') ? 'wordlist' : 'vanity'
    map.set(m.id, { ...m, source, durationSec: Number((m.durationMs / 1000).toFixed(2)), savedCount: Math.max(m.savedCount ?? 0, localSavedByRunId.get(m.id) ?? 0), origin: 'mongodb' })
  }
  for (const s of sheetRuns) {
    if (isDeletedFn(s.runId)) continue
    const existing = map.get(s.runId), localSaved = localSavedByRunId.get(s.runId) ?? 0
    if (existing) {
      map.set(s.runId, { ...existing, ...(existing.seedWordCount ?? s.seedWordCount ? { seedWordCount: existing.seedWordCount ?? s.seedWordCount } : {}), attempts: Math.max(existing.attempts, s.attempts), matchCount: Math.max(existing.matchCount, s.matchCount), savedCount: Math.max(existing.savedCount, s.savedCount, localSaved), durationSec: existing.durationSec > 0 ? existing.durationSec : s.durationSec, origin: 'both' })
    } else {
      const stopMode: VanityStopMode = 'matches'
      map.set(s.runId, { id: s.runId, timestamp: s.time, source: s.source, patterns: buildFallbackPatterns(s.patterns, s.mode), patternSummary: s.patterns, mode: s.mode, ...(s.seedWordCount ? { seedWordCount: s.seedWordCount } : {}), workerCount: s.workers, stopMode, targetMatches: Math.max(1, s.matchCount || 1), targetSeconds: Math.max(1, Math.round(s.durationSec || 30)), maxRunMinutes: 10, maxAttemptsCap: Math.max(50_000_000, s.attempts), attempts: s.attempts, durationMs: Math.round(s.durationSec * 1000), durationSec: s.durationSec, speed: s.speed, stopReason: toVanityStopReason(s.stopReason), interrupted: s.stopReason === 'Interrupted by reload', matchCount: s.matchCount, savedCount: Math.max(s.savedCount, localSaved), origin: 'sheet' })
    }
  }
  return Array.from(map.values())
}

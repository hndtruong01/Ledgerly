// lib/vanity-db.ts — Validation, clamping, userId scoping, and MongoDB CRUD for vanity_presets, vanity_runs, and vanity_matches
import {
  getVanityMatchesCollection,
  getVanityPresetsCollection,
  getVanityRunsCollection,
  type VanityMatchDocument,
  type VanityPresetDocument,
  type VanityRunDocument,
} from '@/lib/db/mongo'
import { parseCharCountSpec, serializeCharCountSpec, type VanityCharCountComparator, type VanityCharCountTarget } from '@/lib/vanity-char-count'
import { clampPalindromeOddLength, type VanityPalindromeLengthMode } from '@/lib/vanity-palindrome'
import type { SavedVanityPreset, VanityRunHistoryEntry } from '@/lib/vanity-presets'
import { MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityPatternMode, type VanityStopMode, type VanityStopReason } from '@/lib/vanity-rules'
import { sanitizeTargetGroups } from '@/lib/vanity-target-groups'

export const MAX_VANITY_PRESETS_PER_USER = 100
export const MAX_VANITY_RUNS_PER_USER = 200
export const MAX_VANITY_MATCHES_PER_USER = 500

const VALID_MODES = new Set<VanityPatternMode>([
  'prefix', 'suffix', 'both', 'contains', 'repeat-start', 'repeat-anywhere', 'mirror', 'same-ends', 'char-count', 'palindrome-anywhere', 'multi-substring-and', 'fixed-positions',
])
const VALID_STOP_MODES = new Set<VanityStopMode>(['matches', 'duration', 'manual'])
const VALID_STOP_REASONS = new Set<VanityStopReason>([
  'Target matches reached', 'Time limit reached', 'Attempts limit reached', 'User stop', 'Interrupted by reload',
])

export const hasForbiddenVanityFields = (_value: unknown): boolean => false

export const resolveVanityUserId = (req: {
  headers: { get: (name: string) => string | null }
  cookies?: { get: (name: string) => { value?: string } | undefined }
}): string => {
  const fromHeader = req.headers.get('x-user-id')?.trim()
  if (fromHeader && /^[a-zA-Z0-9._@-]{1,120}$/.test(fromHeader)) return fromHeader
  const fromCookie = req.cookies?.get('ledgerly_user')?.value?.trim() || req.cookies?.get('ledgerly_session')?.value?.trim()
  if (fromCookie && /^[a-zA-Z0-9._@-]{1,120}$/.test(fromCookie)) return fromCookie
  return 'global'
}

const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.floor(n)))
}

export const sanitizeVanityPatterns = (raw: unknown): VanityPatternInput[] => {
  if (!Array.isArray(raw)) return []
  const out: VanityPatternInput[] = []
  for (let i = 0; i < Math.min(MAX_VANITY_PATTERNS, raw.length); i += 1) {
    const item = raw[i] as Record<string, unknown> | null
    if (!item || typeof item !== 'object') continue
    const modeRaw = typeof item.mode === 'string' && VALID_MODES.has(item.mode as VanityPatternMode)
      ? (item.mode as VanityPatternMode)
      : 'prefix'
    const caseSensitive = Boolean(item.caseSensitive)
    const rawPre = typeof item.prefix === 'string'
      ? modeRaw === 'char-count'
        ? item.prefix.slice(0, 64)
        : item.prefix.replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, MAX_VANITY_HEX_LENGTH)
      : ''
    const rawSuf = typeof item.suffix === 'string' ? item.suffix.replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, MAX_VANITY_HEX_LENGTH) : ''
    const rawLabel = typeof item.label === 'string' ? item.label.trim().slice(0, 30) : ''
    const charCounts = modeRaw === 'char-count'
      ? parseCharCountSpec(rawPre, Array.isArray(item.charCounts) ? (item.charCounts as VanityCharCountTarget[]) : undefined, caseSensitive)
      : undefined
    const charCountComparator: VanityCharCountComparator | undefined = modeRaw === 'char-count'
      ? (item.charCountComparator === 'exact' ? 'exact' : 'at-least')
      : undefined
    const palindromeLengthMode: VanityPalindromeLengthMode | undefined = modeRaw === 'palindrome-anywhere'
      ? (item.palindromeLengthMode === 'min' ? 'min' : 'exact')
      : undefined
    const length = modeRaw === 'palindrome-anywhere'
      ? clampPalindromeOddLength(typeof item.length === 'number' ? item.length : Number(item.prefix) || 7)
      : item.length !== undefined ? clampInt(item.length, 1, 8, 4) : undefined
    out.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : `pat-${i}`,
      mode: modeRaw,
      prefix: modeRaw === 'char-count' && charCounts ? serializeCharCountSpec(charCounts) : caseSensitive ? rawPre : rawPre.toLowerCase(),
      suffix: caseSensitive ? rawSuf : rawSuf.toLowerCase(),
      ...(length !== undefined ? { length } : {}),
      ...(charCounts ? { charCounts } : {}),
      ...(charCountComparator ? { charCountComparator } : {}),
      ...(palindromeLengthMode ? { palindromeLengthMode } : {}),
      freeChars: Boolean(item.freeChars),
      caseSensitive,
      ...(rawLabel ? { label: rawLabel } : {}),
      ...(typeof item.targetGroupId === 'string' && item.targetGroupId.trim() ? { targetGroupId: item.targetGroupId.trim().slice(0, 48) } : {}),
      ...(typeof item.targetGroupLabel === 'string' && item.targetGroupLabel.trim() ? { targetGroupLabel: item.targetGroupLabel.trim().slice(0, 30) } : {}),
    })
  }
  return out
}

export const sanitizeAndClampPreset = (raw: Record<string, unknown>, userId: string): VanityPresetDocument | null => {
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : ''
  const patterns = sanitizeVanityPatterns(raw.patterns)
  if (!name || patterns.length === 0) return null
  const stopMode: VanityStopMode = typeof raw.stopMode === 'string' && VALID_STOP_MODES.has(raw.stopMode as VanityStopMode)
    ? (raw.stopMode as VanityStopMode)
    : 'matches'
  const targetGroups = sanitizeTargetGroups(raw.targetGroups)
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `pr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId, name,
    patterns: patterns.map((p) => ({
      id: p.id, mode: p.mode ?? 'prefix', prefix: p.prefix, suffix: p.suffix,
      ...(p.length !== undefined ? { length: p.length } : {}), ...(p.charCounts ? { charCounts: p.charCounts } : {}),
      ...(p.charCountComparator ? { charCountComparator: p.charCountComparator } : {}), ...(p.palindromeLengthMode ? { palindromeLengthMode: p.palindromeLengthMode } : {}),
      freeChars: Boolean(p.freeChars), caseSensitive: Boolean(p.caseSensitive),
      ...(p.label ? { label: p.label } : {}), ...(p.targetGroupId ? { targetGroupId: p.targetGroupId } : {}), ...(p.targetGroupLabel ? { targetGroupLabel: p.targetGroupLabel } : {}),
    })),
    ...(targetGroups.length > 0 ? { targetGroups } : {}),
    workerCount: clampInt(raw.workerCount, 1, 8, 4), stopMode,
    targetMatches: clampInt(raw.targetMatches, 1, 50, 5), targetSeconds: clampInt(raw.targetSeconds, 1, 86_400, 30),
    maxRunMinutes: clampInt(raw.maxRunMinutes, 1, 1440, 10), maxAttemptsCap: clampInt(raw.maxAttemptsCap, 10_000, 1_000_000_000, 50_000_000),
    updatedAt: typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)) ? new Date(raw.updatedAt).toISOString() : new Date().toISOString(),
  }
}

export const sanitizeAndClampRun = (raw: Record<string, unknown>, userId: string): VanityRunDocument | null => {
  const patterns = sanitizeVanityPatterns(raw.patterns)
  if (patterns.length === 0) return null
  const stopMode: VanityStopMode = typeof raw.stopMode === 'string' && VALID_STOP_MODES.has(raw.stopMode as VanityStopMode)
    ? (raw.stopMode as VanityStopMode)
    : 'matches'
  const interrupted = Boolean(raw.interrupted) || raw.stopReason === 'Interrupted by reload'
  const stopReason: VanityStopReason = interrupted
    ? (typeof raw.stopReason === 'string' && VALID_STOP_REASONS.has(raw.stopReason as VanityStopReason) ? (raw.stopReason as VanityStopReason) : 'Interrupted by reload')
    : typeof raw.stopReason === 'string' && VALID_STOP_REASONS.has(raw.stopReason as VanityStopReason)
      ? (raw.stopReason as VanityStopReason)
      : 'User stop'
  const patternSummary = typeof raw.patternSummary === 'string' && raw.patternSummary.trim()
    ? raw.patternSummary.trim().slice(0, 240)
    : patterns.map((p) => { const r = `${p.mode}:${p.prefix || p.suffix}`; return p.label ? `${p.label} (${r})` : r }).join(' | ').slice(0, 240)
  const mode = typeof raw.mode === 'string' && raw.mode.trim()
    ? raw.mode.trim().slice(0, 120)
    : Array.from(new Set(patterns.map((p) => p.mode ?? 'prefix'))).join(', ')
  const targetGroups = sanitizeTargetGroups(raw.targetGroups)
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId,
    timestamp: typeof raw.timestamp === 'string' && !Number.isNaN(Date.parse(raw.timestamp)) ? new Date(raw.timestamp).toISOString() : new Date().toISOString(),
    patterns: patterns.map((p) => ({
      id: p.id, mode: p.mode ?? 'prefix', prefix: p.prefix, suffix: p.suffix,
      ...(p.length !== undefined ? { length: p.length } : {}), ...(p.charCounts ? { charCounts: p.charCounts } : {}),
      ...(p.charCountComparator ? { charCountComparator: p.charCountComparator } : {}), ...(p.palindromeLengthMode ? { palindromeLengthMode: p.palindromeLengthMode } : {}),
      freeChars: Boolean(p.freeChars), caseSensitive: Boolean(p.caseSensitive),
      ...(p.label ? { label: p.label } : {}), ...(p.targetGroupId ? { targetGroupId: p.targetGroupId } : {}), ...(p.targetGroupLabel ? { targetGroupLabel: p.targetGroupLabel } : {}),
    })),
    ...(targetGroups.length > 0 ? { targetGroups } : {}),
    patternSummary, mode, workerCount: clampInt(raw.workerCount, 1, 8, 4), stopMode,
    targetMatches: clampInt(raw.targetMatches, 1, 50, 5), targetSeconds: clampInt(raw.targetSeconds, 1, 86_400, 30),
    maxRunMinutes: clampInt(raw.maxRunMinutes, 1, 1440, 10), maxAttemptsCap: clampInt(raw.maxAttemptsCap, 10_000, 1_000_000_000, 50_000_000),
    attempts: clampInt(raw.attempts, 0, 100_000_000_000, 0), durationMs: clampInt(raw.durationMs, 0, 864_000_000, 0),
    speed: clampInt(raw.speed, 0, 100_000_000, 0), stopReason, interrupted, matchCount: clampInt(raw.matchCount, 0, 10_000, 0),
    ...(raw.savedCount !== undefined ? { savedCount: clampInt(raw.savedCount, 0, 10_000, 0) } : {}),
    ...(raw.source === 'wordlist' || raw.source === 'vanity' ? { source: raw.source } : {}),
  }
}

export const toPresetDto = (doc: VanityPresetDocument): SavedVanityPreset => ({
  id: doc.id, name: doc.name, patterns: sanitizeVanityPatterns(doc.patterns),
  ...(doc.targetGroups?.length ? { targetGroups: sanitizeTargetGroups(doc.targetGroups) } : {}),
  workerCount: doc.workerCount, stopMode: doc.stopMode, targetMatches: doc.targetMatches,
  targetSeconds: doc.targetSeconds, maxRunMinutes: doc.maxRunMinutes, maxAttemptsCap: doc.maxAttemptsCap, updatedAt: doc.updatedAt,
})

export const toRunDto = (doc: VanityRunDocument): VanityRunHistoryEntry => ({
  id: doc.id, timestamp: doc.timestamp, patterns: sanitizeVanityPatterns(doc.patterns),
  ...(doc.targetGroups?.length ? { targetGroups: sanitizeTargetGroups(doc.targetGroups) } : {}),
  patternSummary: doc.patternSummary, mode: doc.mode, workerCount: doc.workerCount,
  stopMode: doc.stopMode, targetMatches: doc.targetMatches, targetSeconds: doc.targetSeconds,
  maxRunMinutes: doc.maxRunMinutes, maxAttemptsCap: doc.maxAttemptsCap, attempts: doc.attempts,
  durationMs: doc.durationMs, speed: doc.speed, stopReason: doc.stopReason,
  interrupted: Boolean(doc.interrupted), matchCount: doc.matchCount,
  ...(doc.savedCount !== undefined ? { savedCount: doc.savedCount } : {}), ...(doc.source ? { source: doc.source } : {}),
})

export const enforcePresetCap = async (userId: string): Promise<void> => {
  const col = await getVanityPresetsCollection()
  const docs = await col.find({ userId }, { projection: { id: 1, updatedAt: 1 } }).sort({ updatedAt: -1 }).toArray()
  if (docs.length > MAX_VANITY_PRESETS_PER_USER) {
    await col.deleteMany({ userId, id: { $in: docs.slice(MAX_VANITY_PRESETS_PER_USER).map((d) => d.id) } })
  }
}

export const enforceRunCap = async (userId: string): Promise<void> => {
  const col = await getVanityRunsCollection()
  const docs = await col.find({ userId }, { projection: { id: 1, timestamp: 1 } }).sort({ timestamp: -1 }).toArray()
  if (docs.length > MAX_VANITY_RUNS_PER_USER) {
    await col.deleteMany({ userId, id: { $in: docs.slice(MAX_VANITY_RUNS_PER_USER).map((d) => d.id) } })
  }
}

export const sanitizeVanityMatch = (raw: Record<string, unknown>, userId: string): VanityMatchDocument | null => {
  const address = typeof raw.address === 'string' ? raw.address.trim() : ''
  const rawKey = typeof raw.privateKey === 'string' ? raw.privateKey.trim() : ''
  if (!/^0x[0-9a-fA-F]{40}$/.test(address) || !/^(0x)?[0-9a-fA-F]{64}$/.test(rawKey)) return null
  const privateKey = `0x${rawKey.replace(/^0x/i, '').toLowerCase()}`
  const matchedPattern = typeof raw.matchedPattern === 'string' && raw.matchedPattern.trim() ? raw.matchedPattern.trim().slice(0, 120) : 'vanity'
  const matchedLabel = typeof raw.matchedLabel === 'string' && raw.matchedLabel.trim() ? raw.matchedLabel.trim().slice(0, 40) : undefined
  const runId = typeof raw.runId === 'string' && raw.runId.trim() ? raw.runId.trim().slice(0, 80) : undefined
  const highlightRanges: Array<[number, number]> = Array.isArray(raw.highlightRanges)
    ? raw.highlightRanges
        .filter((r): r is [number, number] => Array.isArray(r) && r.length === 2 && Number.isFinite(Number(r[0])) && Number.isFinite(Number(r[1])))
        .map((r) => [clampInt(r[0], 0, 40, 0), clampInt(r[1], 0, 40, 0)])
    : []
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `match-${Date.now()}-${address.slice(2, 8).toLowerCase()}`,
    userId, ...(runId ? { runId } : {}), address, privateKey, matchedPattern, ...(matchedLabel ? { matchedLabel } : {}),
    highlightRanges, attempts: clampInt(raw.attempts, 0, 100_000_000_000, 1), elapsedMs: clampInt(raw.elapsedMs, 0, 864_000_000, 0),
    createdAt: typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt)) ? new Date(raw.createdAt).toISOString() : new Date().toISOString(),
  }
}

export const enforceMatchCap = async (userId: string): Promise<void> => {
  const col = await getVanityMatchesCollection()
  const docs = await col.find({ userId }, { projection: { id: 1, createdAt: 1 } }).sort({ createdAt: -1 }).toArray()
  if (docs.length > MAX_VANITY_MATCHES_PER_USER) {
    await col.deleteMany({ userId, id: { $in: docs.slice(MAX_VANITY_MATCHES_PER_USER).map((d) => d.id) } })
  }
}

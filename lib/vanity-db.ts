// lib/vanity-db.ts — Validation, clamping, userId scoping, and MongoDB CRUD for vanity_presets, vanity_runs, and vanity_matches
import {
  getVanityMatchesCollection,
  getVanityPresetsCollection,
  getVanityRunsCollection,
  type VanityMatchDocument,
  type VanityPresetDocument,
  type VanityRunDocument,
} from '@/lib/db/mongo'
import { toVietnamIsoString } from '@/lib/time-vn'
import type { SavedVanityPreset, VanityRunHistoryEntry } from '@/lib/vanity-presets'
import { sanitizeStoredVanityPatterns } from '@/lib/vanity-preset-db-helpers'
import type { VanityPatternInput, VanityStopMode, VanityStopReason } from '@/lib/vanity-rules'
import { parseOptionalGenerationMode, parseOptionalSeedScanMode, parseOptionalVanitySeedWordCount } from '@/lib/vanity-seed-words'
import { sanitizeTargetGroups } from '@/lib/vanity-target-groups'

export const MAX_VANITY_PRESETS_PER_USER = 100
export const MAX_VANITY_RUNS_PER_USER = 200
export const MAX_VANITY_MATCHES_PER_USER = 500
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

export const sanitizeVanityPatterns = (raw: unknown): VanityPatternInput[] => sanitizeStoredVanityPatterns(raw)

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
      id: p.id, mode: p.mode ?? 'prefix', ...(p.encoding ? { encoding: p.encoding } : {}), prefix: p.prefix, suffix: p.suffix,
      ...(p.length !== undefined ? { length: p.length } : {}), ...(p.charCounts ? { charCounts: p.charCounts } : {}),
      ...(p.charCountComparator ? { charCountComparator: p.charCountComparator } : {}), ...(p.palindromeLengthMode ? { palindromeLengthMode: p.palindromeLengthMode } : {}),
      ...(p.fixedPositions ? { fixedPositions: p.fixedPositions } : {}), ...(p.substrings ? { substrings: p.substrings } : {}),
      ...(p.targetMatches !== undefined ? { targetMatches: p.targetMatches } : {}), ...(p.patternKind ? { patternKind: p.patternKind } : {}),
      ...(p.batchTag ? { batchTag: p.batchTag } : {}), freeChars: Boolean(p.freeChars), caseSensitive: Boolean(p.caseSensitive),
      ...(p.label ? { label: p.label } : {}), ...(p.targetGroupId ? { targetGroupId: p.targetGroupId } : {}), ...(p.targetGroupLabel ? { targetGroupLabel: p.targetGroupLabel } : {}),
    })),
    ...(targetGroups.length > 0 ? { targetGroups } : {}),
    workerCount: clampInt(raw.workerCount, 1, 16, 4), stopMode,
    ...(parseOptionalGenerationMode(raw.generationMode) ? { generationMode: parseOptionalGenerationMode(raw.generationMode) } : {}),
    ...(parseOptionalSeedScanMode(raw.seedScanMode) ? { seedScanMode: parseOptionalSeedScanMode(raw.seedScanMode) } : {}),
    ...(parseOptionalVanitySeedWordCount(raw.seedWordCount) ? { seedWordCount: parseOptionalVanitySeedWordCount(raw.seedWordCount) } : {}),
    targetMatches: clampInt(raw.targetMatches, 1, 50, 5), targetSeconds: clampInt(raw.targetSeconds, 1, 86_400, 30),
    maxRunMinutes: clampInt(raw.maxRunMinutes, 1, 1440, 10), maxAttemptsCap: clampInt(raw.maxAttemptsCap, 0, 1_000_000_000, 50_000_000),
    updatedAt: typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)) ? toVietnamIsoString(raw.updatedAt) : toVietnamIsoString(),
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
    timestamp: typeof raw.timestamp === 'string' && !Number.isNaN(Date.parse(raw.timestamp)) ? toVietnamIsoString(raw.timestamp) : toVietnamIsoString(),
    patterns: patterns.map((p) => ({
      id: p.id, mode: p.mode ?? 'prefix', prefix: p.prefix, suffix: p.suffix,
      ...(p.length !== undefined ? { length: p.length } : {}), ...(p.charCounts ? { charCounts: p.charCounts } : {}),
      ...(p.charCountComparator ? { charCountComparator: p.charCountComparator } : {}), ...(p.palindromeLengthMode ? { palindromeLengthMode: p.palindromeLengthMode } : {}),
      freeChars: Boolean(p.freeChars), caseSensitive: Boolean(p.caseSensitive),
      ...(p.label ? { label: p.label } : {}), ...(p.targetGroupId ? { targetGroupId: p.targetGroupId } : {}), ...(p.targetGroupLabel ? { targetGroupLabel: p.targetGroupLabel } : {}),
    })),
    ...(targetGroups.length > 0 ? { targetGroups } : {}),
    patternSummary, mode, workerCount: clampInt(raw.workerCount, 1, 8, 4), stopMode,
    ...(parseOptionalGenerationMode(raw.generationMode) ? { generationMode: parseOptionalGenerationMode(raw.generationMode) } : {}),
    ...(parseOptionalSeedScanMode(raw.seedScanMode) ? { seedScanMode: parseOptionalSeedScanMode(raw.seedScanMode) } : {}),
    ...(parseOptionalVanitySeedWordCount(raw.seedWordCount) ? { seedWordCount: parseOptionalVanitySeedWordCount(raw.seedWordCount) } : {}),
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
  workerCount: doc.workerCount, stopMode: doc.stopMode,
  ...(doc.generationMode ? { generationMode: doc.generationMode } : {}),
  ...(doc.seedScanMode ? { seedScanMode: doc.seedScanMode } : {}),
  ...(doc.seedWordCount ? { seedWordCount: doc.seedWordCount } : {}),
  targetMatches: doc.targetMatches,
  targetSeconds: doc.targetSeconds, maxRunMinutes: doc.maxRunMinutes, maxAttemptsCap: doc.maxAttemptsCap, updatedAt: doc.updatedAt,
})

export const toRunDto = (doc: VanityRunDocument): VanityRunHistoryEntry => ({
  id: doc.id, timestamp: doc.timestamp, patterns: sanitizeVanityPatterns(doc.patterns),
  ...(doc.targetGroups?.length ? { targetGroups: sanitizeTargetGroups(doc.targetGroups) } : {}),
  patternSummary: doc.patternSummary, mode: doc.mode, workerCount: doc.workerCount,
  ...(doc.generationMode ? { generationMode: doc.generationMode } : {}),
  ...(doc.seedScanMode ? { seedScanMode: doc.seedScanMode } : {}),
  ...(doc.seedWordCount ? { seedWordCount: doc.seedWordCount } : {}),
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
  const matchedPatternIds = Array.isArray(raw.matchedPatternIds) ? raw.matchedPatternIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 64)).slice(0, 100) : undefined
  const matchedLabels = Array.isArray(raw.matchedLabels) ? raw.matchedLabels.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 64)).slice(0, 100) : undefined
  const wordCount = parseOptionalVanitySeedWordCount(raw.wordCount)
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `match-${Date.now()}-${address.slice(2, 8).toLowerCase()}`,
    userId, ...(runId ? { runId } : {}), address, privateKey, matchedPattern, ...(matchedLabel ? { matchedLabel } : {}),
    ...(matchedPatternIds?.length ? { matchedPatternIds } : {}), ...(matchedLabels?.length ? { matchedLabels } : {}), ...(wordCount ? { wordCount } : {}),
    highlightRanges, attempts: clampInt(raw.attempts, 0, 100_000_000_000, 1), elapsedMs: clampInt(raw.elapsedMs, 0, 864_000_000, 0),
    createdAt: typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt)) ? toVietnamIsoString(raw.createdAt) : toVietnamIsoString(),
  }
}

export const enforceMatchCap = async (userId: string): Promise<void> => {
  const col = await getVanityMatchesCollection()
  const docs = await col.find({ userId }, { projection: { id: 1, createdAt: 1 } }).sort({ createdAt: -1 }).toArray()
  if (docs.length > MAX_VANITY_MATCHES_PER_USER) {
    await col.deleteMany({ userId, id: { $in: docs.slice(MAX_VANITY_MATCHES_PER_USER).map((d) => d.id) } })
  }
}

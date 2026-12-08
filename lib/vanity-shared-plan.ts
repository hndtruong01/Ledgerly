// lib/vanity-shared-plan.ts — Schema sanitization, secret rejection, and inline-vs-MongoDB link selection for 30+ pattern Vanity plans
import { parseCharCountSpec, serializeCharCountSpec, type VanityCharCountComparator, type VanityCharCountTarget } from '@/lib/vanity-char-count'
import { parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { clampPalindromeOddLength, type VanityPalindromeLengthMode } from '@/lib/vanity-palindrome'
import type { VanityPlanRunMode } from '@/lib/vanity-plan'
import { MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityPatternMode, type VanityStopMode, type VanityTargetGroup } from '@/lib/vanity-rules'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-core'
import { normalizeVanitySeedWordCount, type VanitySeedWordCount } from '@/lib/vanity-seed-words'
import { sanitizeTargetGroups } from '@/lib/vanity-target-groups'

export const VANITY_SHARED_PLAN_TTL_DAYS = 30
export const VANITY_SHARED_PLAN_TTL_MS = VANITY_SHARED_PLAN_TTL_DAYS * 24 * 60 * 60 * 1000
export const VANITY_SHARED_PLAN_ID_RE = /^[A-Za-z0-9_-]{16,40}$/
export const INLINE_QUERY_MAX_PATTERNS = 5
export const INLINE_QUERY_MAX_QUERY_CHARS = 220

export interface VanitySharedPlanOptions {
  workerCount: number
  stopMode: VanityStopMode
  targetMatches: number
  targetSeconds: number
  maxRunMinutes: number
  maxAttemptsCap: number
  autoSaveMatches: boolean
  generationMode: 'raw-key' | 'seed-12'
  seedScanMode: VanitySeedScanMode; seedWordCount: VanitySeedWordCount
  planRunMode: VanityPlanRunMode
  dropFulfilledPatterns: boolean
  sort?: string
  histSort?: string
}

export interface VanitySharedPlanPayload {
  patterns: VanityPatternInput[]
  targetGroups: VanityTargetGroup[]
  options: VanitySharedPlanOptions
}
export interface VanitySharedPlanDto extends VanitySharedPlanPayload {
  id: string
  createdAt: string
  expiresAt: string
}

const VALID_MODES: ReadonlyArray<VanityPatternMode> = [
  'prefix', 'suffix', 'both', 'contains', 'repeat-start', 'repeat-anywhere',
  'mirror', 'same-ends', 'char-count', 'palindrome-anywhere', 'multi-substring-and', 'fixed-positions',
]
const INLINE_SAFE_MODES: ReadonlyArray<VanityPatternMode> = [
  'prefix', 'suffix', 'both', 'contains', 'repeat-start', 'repeat-anywhere', 'mirror', 'same-ends',
]
const FORBIDDEN_SECRET_KEYS = new Set<string>([
  'privatekey', 'private_key', 'privkey', 'seed', 'seeds', 'mnemonic', 'wif', 'xprv',
  'secret', 'secrets', 'passcode', 'password', 'token', 'session', 'phrase', 'passphrase',
  'passphrases', 'auth', 'bearer', 'apikey', 'api_key', 'keys', 'key',
])
const RAW_PRIVATE_KEY_RE = /^(?:0x)?[0-9a-fA-F]{64}$/
const MNEMONIC_WORD_LIST_RE = /^[a-z]+(?:\s+[a-z]+){11,23}$/

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : fallback
}
const readOptStr = (v: unknown, maxLen: number): string | undefined => {
  if (typeof v !== 'string') return undefined
  const trimmed = v.trim().slice(0, maxLen)
  return trimmed.length > 0 ? trimmed : undefined
}

export const hasSecretFieldsInPlanPayload = (raw: unknown, depth: number = 0): boolean => {
  if (depth > 6 || raw === null || raw === undefined) return false
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    return RAW_PRIVATE_KEY_RE.test(trimmed) || MNEMONIC_WORD_LIST_RE.test(trimmed)
  }
  if (Array.isArray(raw)) return raw.some((item) => hasSecretFieldsInPlanPayload(item, depth + 1))
  if (!isRecord(raw)) return false
  for (const [k, v] of Object.entries(raw)) {
    if (FORBIDDEN_SECRET_KEYS.has(k.toLowerCase()) || hasSecretFieldsInPlanPayload(v, depth + 1)) return true
  }
  return false
}

const sanitizeCharCounts = (raw: unknown): VanityCharCountTarget[] | undefined => {
  if (!Array.isArray(raw)) return undefined
  const out: VanityCharCountTarget[] = []
  for (const item of raw) {
    if (isRecord(item) && typeof item.char === 'string' && /^[0-9a-fA-F]$/.test(item.char) && typeof item.count === 'number' && Number.isFinite(item.count)) {
      out.push({ char: item.char, count: Math.max(1, Math.min(40, Math.floor(item.count))) })
    }
  }
  return out.length > 0 ? out : undefined
}

const sanitizeFixedPositions = (raw: unknown): Record<number, string> | undefined => {
  if (!isRecord(raw)) return undefined
  const map: Record<number, string> = {}
  for (const [k, v] of Object.entries(raw)) {
    const pos = Number.parseInt(k, 10)
    if (Number.isInteger(pos) && pos >= 0 && pos < 40 && typeof v === 'string' && /^[0-9a-fA-F]$/.test(v)) map[pos] = v
  }
  const normalized = parseFixedPositionsSpec(map)
  return Object.keys(normalized).length > 0 ? normalized : undefined
}

const sanitizePlanPattern = (raw: unknown, idx: number): VanityPatternInput | null => {
  if (!isRecord(raw)) return null
  const mode = (typeof raw.mode === 'string' ? VALID_MODES.find((m) => m === raw.mode) : undefined) ?? 'prefix'
  const id = readOptStr(raw.id, 64) ?? `pat-${idx}`
  const encoding = raw.encoding === 'base58' ? 'base58' : raw.encoding === 'evm' ? 'evm' : undefined
  const isB58Multi = mode === 'multi-substring-and' && encoding === 'base58'
  const caseSensitive = isB58Multi ? raw.caseSensitive !== false : Boolean(raw.caseSensitive)
  const rawPre = typeof raw.prefix === 'string' ? raw.prefix.slice(0, 64) : ''
  const rawSuf = typeof raw.suffix === 'string'
    ? (isB58Multi ? raw.suffix.replace(/[^1-9A-HJ-NP-Za-km-z]/g, '').slice(0, 24) : raw.suffix.replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, 12))
    : ''
  const charCounts = mode === 'char-count' ? parseCharCountSpec(rawPre, sanitizeCharCounts(raw.charCounts), caseSensitive) : undefined
  const charCountComparator: VanityCharCountComparator | undefined = mode === 'char-count' ? (raw.charCountComparator === 'exact' ? 'exact' : 'at-least') : undefined
  const palindromeLengthMode: VanityPalindromeLengthMode | undefined = mode === 'palindrome-anywhere' ? (raw.palindromeLengthMode === 'min' ? 'min' : 'exact') : undefined
  const length = mode === 'palindrome-anywhere'
    ? clampPalindromeOddLength(typeof raw.length === 'number' ? raw.length : Number(rawPre) || 7)
    : typeof raw.length === 'number' && Number.isFinite(raw.length) ? clampInt(raw.length, 1, 40, 4) : undefined
  const targetMatches = typeof raw.targetMatches === 'number' && Number.isFinite(raw.targetMatches) ? clampInt(raw.targetMatches, 1, 100, 1) : undefined
  const subRe = isB58Multi ? /^[1-9A-HJ-NP-Za-km-z]{1,24}$/ : /^[0-9a-fA-F]{1,12}$/
  const substrings = Array.isArray(raw.substrings)
    ? raw.substrings.filter((s): s is string => typeof s === 'string' && subRe.test(s)).slice(0, 8)
    : undefined
  const fixedPositions = sanitizeFixedPositions(raw.fixedPositions)
  const label = readOptStr(raw.label, MAX_VANITY_PATTERN_LABEL_LENGTH)
  const patternKind = readOptStr(raw.patternKind, 32)
  const batchTag = readOptStr(raw.batchTag, 48)
  const targetGroupId = readOptStr(raw.targetGroupId, 48)
  const targetGroupLabel = readOptStr(raw.targetGroupLabel, MAX_VANITY_PATTERN_LABEL_LENGTH)
  const prefix = mode === 'char-count' && charCounts ? serializeCharCountSpec(charCounts) : rawPre
  return {
    id, mode, ...(encoding ? { encoding } : {}), prefix, suffix: caseSensitive ? rawSuf : rawSuf.toLowerCase(),
    ...(length !== undefined ? { length } : {}),
    ...(typeof raw.freeChars === 'boolean' ? { freeChars: raw.freeChars } : {}),
    ...(caseSensitive ? { caseSensitive: true } : {}),
    ...(raw.disabled === true ? { disabled: true } : {}),
    ...(label ? { label } : {}),
    ...(targetMatches !== undefined ? { targetMatches } : {}),
    ...(charCounts && charCounts.length > 0 ? { charCounts } : {}),
    ...(charCountComparator ? { charCountComparator } : {}),
    ...(palindromeLengthMode ? { palindromeLengthMode } : {}),
    ...(substrings && substrings.length > 0 ? { substrings } : {}),
    ...(fixedPositions ? { fixedPositions } : {}),
    ...(patternKind ? { patternKind } : {}),
    ...(batchTag ? { batchTag } : {}),
    ...(targetGroupId ? { targetGroupId } : {}),
    ...(targetGroupLabel ? { targetGroupLabel } : {}),
  }
}

export const sanitizeVanitySharedPlanPayload = (
  raw: unknown
): { ok: true; payload: VanitySharedPlanPayload } | { ok: false; error: string } => {
  if (!isRecord(raw)) return { ok: false, error: 'Plan payload must be an object.' }
  if (hasSecretFieldsInPlanPayload(raw)) return { ok: false, error: 'Keys, seeds, tokens, and secrets are forbidden in shared plans.' }
  if (!Array.isArray(raw.patterns) || raw.patterns.length === 0) return { ok: false, error: 'Plan must include at least 1 pattern.' }
  if (raw.patterns.length > MAX_VANITY_PATTERNS) return { ok: false, error: `Maximum of ${MAX_VANITY_PATTERNS} patterns allowed per plan.` }
  const patterns: VanityPatternInput[] = []
  for (let i = 0; i < raw.patterns.length; i += 1) {
    const clean = sanitizePlanPattern(raw.patterns[i], i)
    if (clean) patterns.push(clean)
  }
  if (patterns.length === 0) return { ok: false, error: 'No valid patterns in plan payload.' }
  const targetGroups = sanitizeTargetGroups(raw.targetGroups)
  const optsRaw = isRecord(raw.options) ? raw.options : {}
  const stopMode: VanityStopMode = optsRaw.stopMode === 'duration' || optsRaw.stopMode === 'manual' ? optsRaw.stopMode : 'matches'
  const seedScanMode: VanitySeedScanMode = optsRaw.seedScanMode === 'fast' || optsRaw.seedScanMode === 'wide' ? optsRaw.seedScanMode : 'main'
  const planRunMode: VanityPlanRunMode = optsRaw.planRunMode === 'one-by-one' ? 'one-by-one' : 'together'
  const generationMode = optsRaw.generationMode === 'seed-12' ? 'seed-12' : 'raw-key'
  const seedWordCount = normalizeVanitySeedWordCount(optsRaw.seedWordCount)
  const sort = readOptStr(optsRaw.sort, 40), histSort = readOptStr(optsRaw.histSort, 40)
  const options: VanitySharedPlanOptions = {
    workerCount: clampInt(optsRaw.workerCount, 1, 16, 4), stopMode,
    targetMatches: clampInt(optsRaw.targetMatches, 1, 50, 5),
    targetSeconds: clampInt(optsRaw.targetSeconds, 1, 86_400, 30),
    maxRunMinutes: clampInt(optsRaw.maxRunMinutes, 1, 1440, 10),
    maxAttemptsCap: clampInt(optsRaw.maxAttemptsCap, 0, 1_000_000_000, 50_000_000),
    autoSaveMatches: Boolean(optsRaw.autoSaveMatches), generationMode, seedScanMode, seedWordCount,
    planRunMode, dropFulfilledPatterns: optsRaw.dropFulfilledPatterns !== false,
    ...(sort ? { sort } : {}), ...(histSort ? { histSort } : {}),
  }
  return { ok: true, payload: { patterns, targetGroups, options } }
}

export const canUseInlineVanityQuery = (
  state: { patterns: readonly VanityPatternInput[]; targetGroups?: readonly VanityTargetGroup[] },
  serializedQueryLength?: number
): boolean => {
  if (state.patterns.length === 0 || state.patterns.length > INLINE_QUERY_MAX_PATTERNS) return false
  if ((state.targetGroups?.length ?? 0) > 0) return false
  for (const p of state.patterns) {
    const mode = p.mode ?? 'prefix'
    if (!INLINE_SAFE_MODES.some((m) => m === mode)) return false
    if ((p.prefix?.length ?? 0) > 12 || (p.suffix?.length ?? 0) > 12 || (p.label?.trim().length ?? 0) > 20) return false
    if (p.disabled || p.targetGroupId || p.targetMatches !== undefined || p.fixedPositions || p.charCounts || p.substrings) return false
  }
  return serializedQueryLength === undefined || serializedQueryLength <= INLINE_QUERY_MAX_QUERY_CHARS
}

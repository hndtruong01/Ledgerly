// lib/vanity-preset-db-helpers.ts — Stable session userId resolution and lossless multi-mode pattern sanitization for Vanity presets/runs
import type { NextRequest } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { SESSION_COOKIE_NAME, SITE_OWNER_USER_ID } from '@/lib/auth/session'
import { parseCharCountSpec, serializeCharCountSpec, type VanityCharCountComparator, type VanityCharCountTarget } from '@/lib/vanity-char-count'
import { parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { clampPalindromeOddLength, type VanityPalindromeLengthMode } from '@/lib/vanity-palindrome'
import { MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityPatternMode } from '@/lib/vanity-rules'

const VALID_MODES: ReadonlyArray<VanityPatternMode> = [
  'prefix', 'suffix', 'both', 'contains', 'repeat-start', 'repeat-anywhere',
  'mirror', 'same-ends', 'char-count', 'palindrome-anywhere', 'multi-substring-and', 'fixed-positions',
]

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(val)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback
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

export const buildVanityPresetUserScope = (
  req: NextRequest,
  verifiedUserId: string,
): { writeUserId: string; readUserIds: string[] } => {
  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  const readIds: string[] = [verifiedUserId]
  if (verifiedUserId === SITE_OWNER_USER_ID) {
    readIds.push(SITE_OWNER_USER_ID, 'global')
  }
  if (rawToken && /^[a-zA-Z0-9._@-]{1,120}$/.test(rawToken)) {
    readIds.push(rawToken)
  }
  return { writeUserId: verifiedUserId, readUserIds: Array.from(new Set(readIds)) }
}

export const resolveVanityPresetUserScope = async (
  req: NextRequest,
  verifiedUserId?: string,
): Promise<{ writeUserId: string; readUserIds: string[] } | null> => {
  if (verifiedUserId && verifiedUserId.trim()) {
    return buildVanityPresetUserScope(req, verifiedUserId.trim())
  }
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return null
  return buildVanityPresetUserScope(req, auth.ctx.userId)
}

export const sanitizeStoredVanityPatterns = (raw: unknown): VanityPatternInput[] => {
  if (!Array.isArray(raw)) return []
  const out: VanityPatternInput[] = []
  for (let i = 0; i < Math.min(MAX_VANITY_PATTERNS, raw.length); i += 1) {
    const item = raw[i]
    if (!isRecord(item)) continue
    const mode = (typeof item.mode === 'string' ? VALID_MODES.find((m) => m === item.mode) : undefined) ?? 'prefix'
    const encoding = item.encoding === 'base58' ? 'base58' : item.encoding === 'evm' ? 'evm' : undefined
    const isB58Multi = mode === 'multi-substring-and' && encoding === 'base58'
    const caseSensitive = isB58Multi ? item.caseSensitive !== false : Boolean(item.caseSensitive)
    const rawPrefixMode = mode === 'char-count' || mode === 'fixed-positions' || mode === 'multi-substring-and'
    const rawPre = typeof item.prefix === 'string'
      ? rawPrefixMode
        ? item.prefix.slice(0, 64)
        : item.prefix.replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, MAX_VANITY_HEX_LENGTH)
      : ''
    const rawSuf = typeof item.suffix === 'string'
      ? isB58Multi
        ? item.suffix.replace(/[^1-9A-HJ-NP-Za-km-z]/g, '').slice(0, 24)
        : item.suffix.replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, MAX_VANITY_HEX_LENGTH)
      : ''
    const rawLabel = typeof item.label === 'string' ? item.label.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : ''
    const charCounts = mode === 'char-count'
      ? parseCharCountSpec(rawPre, sanitizeCharCounts(item.charCounts), caseSensitive)
      : undefined
    const charCountComparator: VanityCharCountComparator | undefined = mode === 'char-count'
      ? (item.charCountComparator === 'exact' ? 'exact' : 'at-least')
      : undefined
    const palindromeLengthMode: VanityPalindromeLengthMode | undefined = mode === 'palindrome-anywhere'
      ? (item.palindromeLengthMode === 'min' ? 'min' : 'exact')
      : undefined
    const length = mode === 'palindrome-anywhere'
      ? clampPalindromeOddLength(typeof item.length === 'number' ? item.length : Number(item.prefix) || 7)
      : item.length !== undefined ? clampInt(item.length, 1, 40, 4) : undefined
    const fixedPositions = sanitizeFixedPositions(item.fixedPositions)
    const subRe = isB58Multi ? /^[1-9A-HJ-NP-Za-km-z]{1,24}$/ : /^[0-9a-fA-F]{1,12}$/
    const substrings = Array.isArray(item.substrings)
      ? item.substrings.filter((s): s is string => typeof s === 'string' && subRe.test(s)).slice(0, 8)
      : undefined
    const targetMatches = typeof item.targetMatches === 'number' && Number.isFinite(item.targetMatches)
      ? clampInt(item.targetMatches, 1, 100, 1)
      : undefined
    const patternKind = typeof item.patternKind === 'string' && item.patternKind.trim() ? item.patternKind.trim().slice(0, 32) : undefined
    const batchTag = typeof item.batchTag === 'string' && item.batchTag.trim() ? item.batchTag.trim().slice(0, 48) : undefined
    out.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : `pat-${i}`,
      mode, ...(encoding ? { encoding } : {}),
      prefix: mode === 'char-count' && charCounts
        ? serializeCharCountSpec(charCounts)
        : rawPrefixMode || caseSensitive ? rawPre : rawPre.toLowerCase(),
      suffix: caseSensitive ? rawSuf : rawSuf.toLowerCase(),
      ...(length !== undefined ? { length } : {}),
      ...(charCounts && charCounts.length > 0 ? { charCounts } : {}),
      ...(charCountComparator ? { charCountComparator } : {}),
      ...(palindromeLengthMode ? { palindromeLengthMode } : {}),
      ...(fixedPositions ? { fixedPositions } : {}),
      ...(substrings && substrings.length > 0 ? { substrings } : {}),
      ...(targetMatches !== undefined ? { targetMatches } : {}),
      ...(patternKind ? { patternKind } : {}),
      ...(batchTag ? { batchTag } : {}),
      freeChars: Boolean(item.freeChars),
      caseSensitive,
      ...(item.disabled === true ? { disabled: true } : {}),
      ...(rawLabel ? { label: rawLabel } : {}),
      ...(typeof item.targetGroupId === 'string' && item.targetGroupId.trim() ? { targetGroupId: item.targetGroupId.trim().slice(0, 48) } : {}),
      ...(typeof item.targetGroupLabel === 'string' && item.targetGroupLabel.trim() ? { targetGroupLabel: item.targetGroupLabel.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) } : {}),
    })
  }
  return out
}

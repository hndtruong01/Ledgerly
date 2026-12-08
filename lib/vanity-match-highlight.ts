// lib/vanity-match-highlight.ts — Pure match-highlight range resolver (prefix, suffix, both, fixed-positions) for EVM (case-insensitive) & Base58 (case-sensitive)
import { parseCharCountSpec, verifyAddressCharCounts } from '@/lib/vanity-char-count'
import { parseFixedPositionsSpec, type FixedPositionMap } from '@/lib/vanity-fixed-positions'
import { checkMultiSubstringAndMatch, resolveMultiAndParts } from '@/lib/vanity-multi-and'
import { clampPalindromeOddLength, findPalindromeSubstring } from '@/lib/vanity-palindrome'
import type { VanityPatternInput } from '@/lib/vanity-rules'

export type HighlightEncoding = 'evm' | 'base58'
export type HighlightablePattern = Pick<
  VanityPatternInput,
  | 'mode' | 'encoding' | 'prefix' | 'suffix' | 'length' | 'freeChars' | 'caseSensitive'
  | 'fixedPositions' | 'substrings' | 'charCounts' | 'charCountComparator' | 'palindromeLengthMode'
>

export const normalizeHighlightRanges = (
  ranges: ReadonlyArray<readonly [number, number]>,
  maxLen: number
): Array<[number, number]> => {
  const limit = Math.max(0, Math.floor(maxLen))
  const valid: Array<[number, number]> = []
  for (const r of ranges) {
    const start = Math.max(0, Math.min(limit, Math.floor(r[0])))
    const end = Math.max(0, Math.min(limit, Math.floor(r[1])))
    if (end > start) valid.push([start, end])
  }
  if (valid.length <= 1) return valid
  valid.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: Array<[number, number]> = [valid[0]]
  for (let i = 1; i < valid.length; i += 1) {
    const prev = merged[merged.length - 1]
    const cur = valid[i]
    if (cur[0] <= prev[1]) prev[1] = Math.max(prev[1], cur[1])
    else merged.push([cur[0], cur[1]])
  }
  return merged
}

export const resolveMatchHighlightEncoding = (
  address: string,
  pattern?: Pick<HighlightablePattern, 'encoding'>,
  encodingOverride?: HighlightEncoding
): HighlightEncoding => {
  if (encodingOverride) return encodingOverride
  if (pattern?.encoding === 'base58') return 'base58'
  if (pattern?.encoding === 'evm') return 'evm'
  const trimmed = address.trim()
  if (trimmed.startsWith('0x') || trimmed.startsWith('0X')) return 'evm'
  if (/^[0-9a-fA-F]{40}$/.test(trimmed)) return 'evm'
  return 'base58'
}

const stripOptional0x = (val: string, stripHex: boolean): string => {
  const t = val.trim()
  return stripHex && (t.startsWith('0x') || t.startsWith('0X')) ? t.slice(2) : t
}

const parseRawFixedMap = (input: string | FixedPositionMap | undefined, maxLen: number): FixedPositionMap => {
  if (!input) return {}
  const out: FixedPositionMap = {}
  if (typeof input === 'object' && !Array.isArray(input)) {
    for (const [k, v] of Object.entries(input)) {
      const idx = Number.parseInt(k, 10)
      if (Number.isInteger(idx) && idx >= 0 && idx < maxLen && typeof v === 'string' && v.trim().length === 1) {
        out[idx] = v.trim()
      }
    }
    return out
  }
  if (typeof input === 'string') {
    for (const token of input.split(/[,;\s]+/).map((t) => t.trim()).filter(Boolean)) {
      const parts = token.split(/[:=]/)
      if (parts.length !== 2) continue
      const idx = Number.parseInt(parts[0], 10)
      const ch = parts[1].trim()
      if (Number.isInteger(idx) && idx >= 0 && idx < maxLen && ch.length === 1) out[idx] = ch
    }
  }
  return out
}

export const computePatternHighlightRanges = (
  address: string,
  pattern: HighlightablePattern,
  encodingOverride?: HighlightEncoding
): Array<[number, number]> => {
  const encoding = resolveMatchHighlightEncoding(address, pattern, encodingOverride)
  const rawTrimmed = address.trim()
  const target = encoding === 'evm' ? stripOptional0x(rawTrimmed, true) : rawTrimmed
  if (!target) return []

  const caseSensitive = encoding === 'base58' ? pattern.caseSensitive !== false : Boolean(pattern.caseSensitive)
  const norm = (s: string): string => (caseSensitive ? s : s.toLowerCase())
  const hay = norm(target)
  const mode = pattern.mode ?? 'prefix'
  const pre = norm(stripOptional0x(pattern.prefix || '', encoding === 'evm'))
  const suf = norm(stripOptional0x(pattern.suffix || '', encoding === 'evm'))

  if (mode === 'prefix') {
    return pre && hay.startsWith(pre) ? [[0, pre.length]] : []
  }
  if (mode === 'suffix') {
    return suf && hay.endsWith(suf) ? [[target.length - suf.length, target.length]] : []
  }
  if (mode === 'both') {
    if (!pre || !suf || !hay.startsWith(pre) || !hay.endsWith(suf)) return []
    return normalizeHighlightRanges([[0, pre.length], [target.length - suf.length, target.length]], target.length)
  }
  if (mode === 'fixed-positions') {
    const posMap = encoding === 'evm'
      ? (pattern.fixedPositions ?? parseFixedPositionsSpec(pattern.prefix))
      : parseRawFixedMap(pattern.fixedPositions ?? pattern.prefix, target.length)
    const keys = Object.keys(posMap).map((k) => Number.parseInt(k, 10)).filter((k) => Number.isInteger(k))
    if (keys.length === 0) return []
    const hits: Array<[number, number]> = []
    for (const idx of keys) {
      if (idx < 0 || idx >= target.length) return []
      const expected = norm(posMap[idx] ?? '')
      if (!expected || hay[idx] !== expected) return []
      hits.push([idx, idx + 1])
    }
    return normalizeHighlightRanges(hits, target.length)
  }
  if (mode === 'contains') {
    if (!pre) return []
    const idx = hay.indexOf(pre)
    return idx === -1 ? [] : [[idx, idx + pre.length]]
  }
  if (mode === 'multi-substring-and') {
    const parts = resolveMultiAndParts({ prefix: pattern.prefix, suffix: pattern.suffix, substrings: pattern.substrings, encoding })
    const res = checkMultiSubstringAndMatch(target, parts.substrings, caseSensitive, { prefix: parts.cleanPrefix, suffix: parts.cleanSuffix, encoding })
    return res.matches ? normalizeHighlightRanges(res.highlightRanges, target.length) : []
  }
  if (mode === 'char-count') {
    const targets = parseCharCountSpec(pattern.prefix, pattern.charCounts, caseSensitive)
    const res = verifyAddressCharCounts(target, targets, pattern.charCountComparator ?? 'at-least', caseSensitive)
    return res.matches ? normalizeHighlightRanges(res.highlightRanges, target.length) : []
  }
  if (mode === 'palindrome-anywhere') {
    const hit = findPalindromeSubstring(target, clampPalindromeOddLength(pattern.length || Number(pattern.prefix) || 7), pattern.palindromeLengthMode ?? 'exact')
    return hit ? [[hit.start, hit.end]] : []
  }
  return []
}

export const computeMatchHighlightRanges = (
  address: string,
  patterns: readonly HighlightablePattern[],
  encodingOverride?: HighlightEncoding
): Array<[number, number]> => {
  const all: Array<[number, number]> = []
  let maxLen = address.trim().length
  for (const pat of patterns) {
    const enc = resolveMatchHighlightEncoding(address, pat, encodingOverride)
    const curLen = enc === 'evm' ? stripOptional0x(address.trim(), true).length : address.trim().length
    if (curLen > maxLen) maxLen = curLen
    const ranges = computePatternHighlightRanges(address, pat, enc)
    for (const r of ranges) all.push(r)
  }
  return normalizeHighlightRanges(all, maxLen)
}

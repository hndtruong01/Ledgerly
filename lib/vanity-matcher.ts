// lib/vanity-matcher.ts — Multi-pattern vanity matcher (tests all patterns per candidate, merges hits & per-pattern counters)
import { parseCharCountSpec, verifyAddressCharCounts } from '@/lib/vanity-char-count'
import { checkFixedPositionsMatch, parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { checkMultiSubstringAndMatch, resolveMultiAndParts } from '@/lib/vanity-multi-and'
import { clampPalindromeOddLength, findPalindromeSubstring } from '@/lib/vanity-palindrome'
import {
  getCachedIndexedPatternLookup,
  matchIndexedAddressPatterns,
  type MatchablePattern,
} from '@/lib/vanity-indexed-matcher'
import type { VanityPatternMatchResult, VanityPerPatternCounters } from '@/lib/vanity-rules'
import { evaluateTargetGroupsAndStandalone, hasAnyTargetGroup } from '@/lib/vanity-target-matcher'

export { scoreCandidatePrefix } from '@/lib/vanity-prefix-scorer'
export type { MatchablePattern }

const isRun = (body: string, start: number, len: number, fixedCh: string): boolean => {
  const ch = body[start]
  if (fixedCh && ch !== fixedCh) return false
  for (let i = 1; i < len; i += 1) if (body[start + i] !== ch) return false
  return true
}

const checkSinglePattern = (
  body: string,
  pat: MatchablePattern,
  useLower: boolean
): { label: string; highlightRanges: Array<[number, number]> } | null => {
  const p = useLower ? pat.cleanPrefix.toLowerCase() : pat.cleanPrefix
  const s = useLower ? pat.cleanSuffix.toLowerCase() : pat.cleanSuffix
  const len = pat.length || 4
  const mode = pat.mode

  if (mode === 'fixed-positions') {
    const posMap = pat.fixedPositions ?? parseFixedPositionsSpec(pat.cleanPrefix)
    const res = checkFixedPositionsMatch(body, posMap, !useLower)
    if (!res.matches) return null
    return { label: pat.label, highlightRanges: res.highlightRanges }
  }
  if (mode === 'multi-substring-and') {
    const parts = resolveMultiAndParts({ prefix: pat.cleanPrefix, suffix: pat.cleanSuffix, substrings: pat.substrings, encoding: pat.encoding })
    const cs = parts.encoding === 'base58' ? pat.caseSensitive !== false : !useLower
    const res = checkMultiSubstringAndMatch(body, parts.substrings, cs, {
      prefix: parts.cleanPrefix, suffix: parts.cleanSuffix, encoding: parts.encoding,
    })
    if (!res.matches) return null
    return { label: pat.label, highlightRanges: res.highlightRanges }
  }
  if (mode === 'char-count') {
    const targets = parseCharCountSpec(pat.cleanPrefix, pat.charCounts, !useLower)
    if (targets.length === 0) return null
    const res = verifyAddressCharCounts(body, targets, pat.charCountComparator ?? 'at-least', !useLower)
    if (!res.matches) return null
    return { label: pat.label, highlightRanges: res.highlightRanges }
  }
  if (mode === 'palindrome-anywhere') {
    const oddLen = clampPalindromeOddLength(pat.length || Number(pat.cleanPrefix) || 7)
    const hit = findPalindromeSubstring(body, oddLen, pat.palindromeLengthMode ?? 'exact')
    if (!hit) return null
    return { label: `${pat.label} ("${hit.substring}")`, highlightRanges: [[hit.start, hit.end]] }
  }
  if (mode === 'prefix') {
    if (p && body.startsWith(p)) return { label: pat.label, highlightRanges: [[0, p.length]] }
    return null
  }
  if (mode === 'suffix') {
    if (s && body.endsWith(s)) return { label: pat.label, highlightRanges: [[40 - s.length, 40]] }
    return null
  }
  if (mode === 'both') {
    if (p && s && body.startsWith(p) && body.endsWith(s)) {
      return { label: pat.label, highlightRanges: [[0, p.length], [40 - s.length, 40]] }
    }
    return null
  }
  if (mode === 'contains') {
    if (!p) return null
    const idx = body.indexOf(p)
    if (idx !== -1) return { label: pat.label, highlightRanges: [[idx, idx + p.length]] }
    return null
  }
  if (mode === 'repeat-start') {
    const fixedCh = !pat.freeChars && p ? p[0] : ''
    if (isRun(body, 0, len, fixedCh)) return { label: `${pat.label} ('${body[0]}')`, highlightRanges: [[0, len]] }
    return null
  }
  if (mode === 'repeat-anywhere') {
    const fixedCh = !pat.freeChars && p ? p[0] : ''
    for (let start = 0; start <= 40 - len; start += 1) {
      if (isRun(body, start, len, fixedCh)) return { label: `${pat.label} ('${body[start]}')`, highlightRanges: [[start, start + len]] }
    }
    return null
  }
  if (mode === 'mirror') {
    if (pat.freeChars) {
      for (let j = 0; j < len; j += 1) if (body[j] !== body[39 - j]) return null
      return { label: `${pat.label} (0x${body.slice(0, len)}…${body.slice(40 - len)})`, highlightRanges: [[0, len], [40 - len, 40]] }
    }
    if (p && s && body.startsWith(p) && body.endsWith(s)) return { label: pat.label, highlightRanges: [[0, p.length], [40 - s.length, 40]] }
    return null
  }
  if (mode === 'same-ends') {
    if (pat.freeChars) {
      for (let j = 0; j < len; j += 1) if (body[j] !== body[40 - len + j]) return null
      return { label: `${pat.label} (0x${body.slice(0, len)}…${body.slice(40 - len)})`, highlightRanges: [[0, len], [40 - len, 40]] }
    }
    if (p && body.startsWith(p) && body.endsWith(p)) return { label: pat.label, highlightRanges: [[0, p.length], [40 - p.length, 40]] }
    return null
  }
  return null
}

export const createPatternCounters = (patterns: Array<Pick<MatchablePattern, 'id'>>): VanityPerPatternCounters => {
  const out: VanityPerPatternCounters = {}
  for (let i = 0; i < patterns.length; i += 1) out[patterns[i].id || `pat-${i}`] = { tested: 0, hits: 0 }
  return out
}

export const matchAddressAgainstRulesNaive = (
  addrBodyOrFull: string,
  patterns: MatchablePattern[],
  getEip55Body?: () => string,
  counters?: VanityPerPatternCounters
): VanityPatternMatchResult | null => {
  const raw = addrBodyOrFull.startsWith('0x') || addrBodyOrFull.startsWith('0X') ? addrBodyOrFull.slice(2) : addrBodyOrFull
  const addrBodyLower = raw.toLowerCase()
  let cachedEip55: string | null = null
  const evalPat = (pat: MatchablePattern): { label: string; highlightRanges: Array<[number, number]> } | null => {
    if (pat.encoding === 'base58') return checkSinglePattern(addrBodyOrFull, pat, pat.caseSensitive === false)
    const lowerHit = checkSinglePattern(addrBodyLower, pat, true)
    if (!lowerHit) return null
    if (!pat.caseSensitive) return lowerHit
    if (cachedEip55 === null) cachedEip55 = getEip55Body ? getEip55Body() : raw
    return checkSinglePattern(cachedEip55, pat, false)
  }
  if (hasAnyTargetGroup(patterns)) return evaluateTargetGroupsAndStandalone(patterns, evalPat, counters)

  let hasCustomLabel = false
  let firstSourceAddress: string | undefined, firstPatternKind: string | undefined, firstBatchTag: string | undefined
  const matchedPatternIds: string[] = [], matchedLabels: string[] = [], matchedCustomLabels: string[] = []
  const highlightRanges: Array<[number, number]> = []

  for (let i = 0; i < patterns.length; i += 1) {
    const pat = patterns[i], patId = pat.id || `pat-${i}`
    if (counters) { if (!counters[patId]) counters[patId] = { tested: 0, hits: 0 }; counters[patId].tested += 1 }
    const confirmedHit = evalPat(pat)
    if (!confirmedHit) continue
    if (counters) counters[patId].hits += 1
    matchedPatternIds.push(patId); matchedLabels.push(confirmedHit.label)
    if (!firstSourceAddress && pat.sourceAddress) firstSourceAddress = pat.sourceAddress
    if (!firstPatternKind) firstPatternKind = pat.patternKind ?? pat.mode
    if (!firstBatchTag && pat.batchTag) firstBatchTag = pat.batchTag
    const cleanCustom = pat.customLabel?.trim()
    if (cleanCustom) { hasCustomLabel = true; matchedCustomLabels.push(cleanCustom) }
    else matchedCustomLabels.push(confirmedHit.label)
    for (const r of confirmedHit.highlightRanges) highlightRanges.push(r)
  }

  if (matchedPatternIds.length === 0) return null
  return {
    label: matchedLabels.join(' + '),
    ...(hasCustomLabel ? { customLabel: matchedCustomLabels.join(' + ') } : {}),
    matchedPatternIds, matchedLabels, matchedCustomLabels, highlightRanges,
    ...(firstSourceAddress ? { sourceAddress: firstSourceAddress } : {}),
    ...(firstPatternKind ? { patternKind: firstPatternKind } : {}),
    ...(firstBatchTag ? { batchTag: firstBatchTag } : {}),
  }
}

export const matchAddressAgainstRules = (
  addrBodyOrFull: string,
  patterns: MatchablePattern[],
  getEip55Body?: () => string,
  counters?: VanityPerPatternCounters
): VanityPatternMatchResult | null => {
  if (patterns.length === 0) return null
  const raw = addrBodyOrFull.startsWith('0x') || addrBodyOrFull.startsWith('0X') ? addrBodyOrFull.slice(2) : addrBodyOrFull
  const addrBodyLower = raw.toLowerCase()
  if (hasAnyTargetGroup(patterns)) {
    let cachedEip55: string | null = null
    return evaluateTargetGroupsAndStandalone(patterns, (pat) => {
      if (pat.encoding === 'base58') return checkSinglePattern(addrBodyOrFull, pat, pat.caseSensitive === false)
      const lowerHit = checkSinglePattern(addrBodyLower, pat, true)
      if (!lowerHit) return null
      if (!pat.caseSensitive) return lowerHit
      if (cachedEip55 === null) cachedEip55 = getEip55Body ? getEip55Body() : raw
      return checkSinglePattern(cachedEip55, pat, false)
    }, counters)
  }
  const lookup = getCachedIndexedPatternLookup(patterns)
  return matchIndexedAddressPatterns(addrBodyLower, lookup, checkSinglePattern, getEip55Body, counters, addrBodyOrFull.startsWith('0x') || addrBodyOrFull.startsWith('0X') ? raw : addrBodyOrFull)
}

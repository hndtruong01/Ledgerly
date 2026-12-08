// lib/vanity-byte-matcher.ts — Precomputed byte/nibble mask matcher on 32-byte Keccak digests (cheapest pattern first)
import { getAddress } from 'viem'
import type { ActiveWorkerPattern, VanityPatternMatchResult, VanityPerPatternCounters } from '@/lib/vanity'
import { parseCharCountSpec } from '@/lib/vanity-char-count'
import { parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import {
  buildDigestLengthIndex,
  checkDigestLengthIndex,
  type DigestLengthIndex,
} from '@/lib/vanity-digest-index'
import { matchAddressAgainstRules } from '@/lib/vanity-matcher'
import { resolveMultiAndParts } from '@/lib/vanity-multi-and'
import { clampPalindromeOddLength } from '@/lib/vanity-palindrome'
import { scoreDigestNibblePrefix } from '@/lib/vanity-prefix-scorer'
import { hasAnyTargetGroup, shouldCheckDigestCandidateWithTargets } from '@/lib/vanity-target-matcher'

export { scoreDigestNibblePrefix }

const HEX_TABLE: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
const SCRATCH_NIBBLE_COUNTS = new Uint8Array(16)

export interface CompiledNibblePattern {
  raw: ActiveWorkerPattern; id: string; patternIndex: number; costScore: number
  prefixNibbles: Uint8Array; suffixNibbles: Uint8Array
  maskIndices: Uint8Array; maskValues: Uint8Array; maskTargets: Uint8Array
  hasByteMask: boolean; length: number; fixedNibble: number
  charCountNibbles: Uint8Array; charCountMinima: Uint8Array; charCountExact: boolean
}

const hexToNibbles = (hex: string): Uint8Array => {
  const clean = hex.toLowerCase().replace(/[^0-9a-f]/g, '')
  const out = new Uint8Array(clean.length)
  for (let i = 0; i < clean.length; i += 1) {
    const code = clean.charCodeAt(i)
    out[i] = code >= 97 ? code - 87 : code - 48
  }
  return out
}

const finalizeByteMaskMap = (maskMap: Map<number, { mask: number; target: number }>) => {
  const entries = Array.from(maskMap.entries()).sort((a, b) => b[1].mask - a[1].mask || a[0] - b[0])
  const maskIndices = new Uint8Array(entries.length), maskValues = new Uint8Array(entries.length), maskTargets = new Uint8Array(entries.length)
  for (let i = 0; i < entries.length; i += 1) {
    maskIndices[i] = entries[i][0]; maskValues[i] = entries[i][1].mask; maskTargets[i] = entries[i][1].target
  }
  return { maskIndices, maskValues, maskTargets }
}

const setNibbleInMaskMap = (maskMap: Map<number, { mask: number; target: number }>, nibblePos: number, nibbleVal: number): void => {
  const byteIdx = 12 + (nibblePos >> 1), isHigh = (nibblePos & 1) === 0
  const m = isHigh ? 0xf0 : 0x0f, t = isHigh ? (nibbleVal & 0x0f) << 4 : nibbleVal & 0x0f
  const prev = maskMap.get(byteIdx) ?? { mask: 0, target: 0 }
  maskMap.set(byteIdx, { mask: prev.mask | m, target: (prev.target & ~m) | t })
}

const buildByteMasks = (prefixNibs: Uint8Array, suffixNibs: Uint8Array) => {
  const maskMap = new Map<number, { mask: number; target: number }>()
  for (let i = 0; i < prefixNibs.length; i += 1) setNibbleInMaskMap(maskMap, i, prefixNibs[i])
  const suffixStart = 40 - suffixNibs.length
  for (let i = 0; i < suffixNibs.length; i += 1) setNibbleInMaskMap(maskMap, suffixStart + i, suffixNibs[i])
  return finalizeByteMaskMap(maskMap)
}

const buildFixedPositionMasks = (positions: Record<number, string>) => {
  const maskMap = new Map<number, { mask: number; target: number }>()
  for (const [posStr, ch] of Object.entries(positions)) {
    const pos = Number.parseInt(posStr, 10)
    if (pos >= 0 && pos < 40) {
      const code = ch.toLowerCase().charCodeAt(0)
      setNibbleInMaskMap(maskMap, pos, code >= 97 ? code - 87 : code - 48)
    }
  }
  return finalizeByteMaskMap(maskMap)
}

export const getDigestNibble = (digest: Uint8Array, nibbleIdx: number): number => {
  const byteVal = digest[12 + (nibbleIdx >> 1)]
  return (nibbleIdx & 1) === 0 ? byteVal >> 4 : byteVal & 0x0f
}

export const digestToAddressLowerBody = (digest: Uint8Array): string => {
  let s = ''
  for (let i = 12; i < 32; i += 1) s += HEX_TABLE[digest[i]]
  return s
}

export const compileNibblePatterns = (patterns: ActiveWorkerPattern[]): CompiledNibblePattern[] => {
  const list = patterns.map((p, idx): CompiledNibblePattern => {
    const isSpecial = p.mode === 'char-count' || p.mode === 'palindrome-anywhere' || p.mode === 'fixed-positions' || p.mode === 'multi-substring-and'
    const pNib = isSpecial ? new Uint8Array(0) : hexToNibbles(p.cleanPrefix)
    let sNib = isSpecial ? new Uint8Array(0) : hexToNibbles(p.cleanSuffix)
    if (p.mode === 'same-ends' && !p.freeChars && sNib.length === 0) sNib = pNib
    if (p.mode === 'mirror' && !p.freeChars && sNib.length === 0) sNib = hexToNibbles(p.cleanPrefix.split('').reverse().join(''))
    const len = p.mode === 'palindrome-anywhere' ? clampPalindromeOddLength(p.length || Number(p.cleanPrefix) || 7) : (p.length || 4)
    const fixedNibble = !p.freeChars && pNib.length > 0 ? pNib[0] : -1
    const hasByteMask = p.mode === 'prefix' || p.mode === 'suffix' || p.mode === 'both' || p.mode === 'fixed-positions' || ((p.mode === 'mirror' || p.mode === 'same-ends') && !p.freeChars)
    const { maskIndices, maskValues, maskTargets } = p.mode === 'fixed-positions'
      ? buildFixedPositionMasks(p.fixedPositions ?? parseFixedPositionsSpec(p.cleanPrefix))
      : hasByteMask
        ? buildByteMasks(p.mode === 'suffix' ? new Uint8Array(0) : pNib, p.mode === 'prefix' ? new Uint8Array(0) : sNib)
        : { maskIndices: new Uint8Array(0), maskValues: new Uint8Array(0), maskTargets: new Uint8Array(0) }

    const ccTargets = p.mode === 'char-count' ? parseCharCountSpec(p.cleanPrefix, p.charCounts, false) : []
    const charCountNibbles = new Uint8Array(ccTargets.length), charCountMinima = new Uint8Array(ccTargets.length)
    for (let i = 0; i < ccTargets.length; i += 1) {
      const code = ccTargets[i].char.toLowerCase().charCodeAt(0)
      charCountNibbles[i] = code >= 97 ? code - 87 : code - 48
      charCountMinima[i] = ccTargets[i].count
    }
    const charCountExact = p.charCountComparator === 'exact' && !p.caseSensitive
    const costScore = hasByteMask ? 10 + maskIndices.length : p.mode === 'repeat-start' ? 30 + len : p.mode === 'mirror' || p.mode === 'same-ends' ? 50 + len : p.mode === 'char-count' ? 75 + ccTargets.length : 100 + len
    return {
      raw: p, id: p.id || `pat-${idx}`, patternIndex: idx, costScore, prefixNibbles: pNib, suffixNibbles: sNib,
      maskIndices, maskValues, maskTargets, hasByteMask, length: len, fixedNibble,
      charCountNibbles, charCountMinima, charCountExact,
    }
  })
  return list.sort((a, b) => a.costScore - b.costScore)
}

const isNibbleRun = (digest: Uint8Array, start: number, len: number, fixedNib: number): boolean => {
  const first = getDigestNibble(digest, start)
  if (fixedNib >= 0 && first !== fixedNib) return false
  for (let i = 1; i < len; i += 1) if (getDigestNibble(digest, start + i) !== first) return false
  return true
}

const isNibblePalindrome = (digest: Uint8Array, start: number, len: number): boolean => {
  const half = len >> 1
  for (let i = 0; i < half; i += 1) if (getDigestNibble(digest, start + i) !== getDigestNibble(digest, start + len - 1 - i)) return false
  return true
}

export const checkDigestSinglePattern = (digest: Uint8Array, pat: CompiledNibblePattern): boolean => {
  if (pat.hasByteMask) {
    const idxArr = pat.maskIndices, mArr = pat.maskValues, tArr = pat.maskTargets
    if (idxArr.length === 0) return false
    for (let i = 0; i < idxArr.length; i += 1) if ((digest[idxArr[i]] & mArr[i]) !== tArr[i]) return false
    return true
  }
  const mode = pat.raw.mode
  if (mode === 'char-count') {
    const nibs = pat.charCountNibbles, mins = pat.charCountMinima
    if (nibs.length === 0) return false
    SCRATCH_NIBBLE_COUNTS.fill(0)
    for (let b = 12; b < 32; b += 1) {
      const byteVal = digest[b]
      SCRATCH_NIBBLE_COUNTS[byteVal >> 4] += 1; SCRATCH_NIBBLE_COUNTS[byteVal & 0x0f] += 1
    }
    for (let i = 0; i < nibs.length; i += 1) {
      const c = SCRATCH_NIBBLE_COUNTS[nibs[i]]
      if (pat.charCountExact ? c !== mins[i] : c < mins[i]) return false
    }
    return true
  }
  if (mode === 'multi-substring-and') {
    if (pat.raw.encoding === 'base58') return false
    const parts = resolveMultiAndParts({
      prefix: pat.raw.cleanPrefix,
      suffix: pat.raw.cleanSuffix,
      substrings: pat.raw.substrings,
      encoding: pat.raw.encoding,
    })
    if (!parts.cleanPrefix && !parts.cleanSuffix && parts.substrings.length === 0) return false
    if (parts.cleanPrefix) {
      const pNib = hexToNibbles(parts.cleanPrefix)
      if (pNib.length === 0 || pNib.length > 40) return false
      for (let i = 0; i < pNib.length; i += 1) if (getDigestNibble(digest, i) !== pNib[i]) return false
    }
    if (parts.cleanSuffix) {
      const sNib = hexToNibbles(parts.cleanSuffix)
      if (sNib.length === 0 || sNib.length > 40) return false
      const start = 40 - sNib.length
      for (let i = 0; i < sNib.length; i += 1) if (getDigestNibble(digest, start + i) !== sNib[i]) return false
    }
    for (const sub of parts.substrings) {
      const nibs = hexToNibbles(sub)
      if (nibs.length === 0) continue
      let found = false
      for (let st = 0; st <= 40 - nibs.length; st += 1) {
        if (getDigestNibble(digest, st) !== nibs[0]) continue
        let ok = true
        for (let k = 1; k < nibs.length; k += 1) if (getDigestNibble(digest, st + k) !== nibs[k]) { ok = false; break }
        if (ok) { found = true; break }
      }
      if (!found) return false
    }
    return true
  }
  if (mode === 'palindrome-anywhere') {
    for (let st = 0; st <= 40 - pat.length; st += 1) if (isNibblePalindrome(digest, st, pat.length)) return true
    return false
  }
  if (mode === 'repeat-start') return isNibbleRun(digest, 0, pat.length, pat.fixedNibble)
  if (mode === 'repeat-anywhere') {
    for (let st = 0; st <= 40 - pat.length; st += 1) if (isNibbleRun(digest, st, pat.length, pat.fixedNibble)) return true
    return false
  }
  if (mode === 'contains') {
    const nibs = pat.prefixNibbles
    if (nibs.length === 0) return false
    for (let st = 0; st <= 40 - nibs.length; st += 1) {
      if (getDigestNibble(digest, st) !== nibs[0]) continue
      let ok = true
      for (let k = 1; k < nibs.length; k += 1) if (getDigestNibble(digest, st + k) !== nibs[k]) { ok = false; break }
      if (ok) return true
    }
    return false
  }
  if (mode === 'mirror') {
    for (let j = 0; j < pat.length; j += 1) if (getDigestNibble(digest, j) !== getDigestNibble(digest, 39 - j)) return false
    return true
  }
  if (mode === 'same-ends') {
    const s = 40 - pat.length
    for (let j = 0; j < pat.length; j += 1) if (getDigestNibble(digest, j) !== getDigestNibble(digest, s + j)) return false
    return true
  }
  return false
}

const DIGEST_INDEX_CACHE = new WeakMap<readonly CompiledNibblePattern[], DigestLengthIndex<CompiledNibblePattern>>()

export const getCachedDigestLengthIndex = (compiled: readonly CompiledNibblePattern[]): DigestLengthIndex<CompiledNibblePattern> => {
  const cached = DIGEST_INDEX_CACHE.get(compiled)
  if (cached && cached.len === compiled.length) return cached
  const built = buildDigestLengthIndex(compiled)
  DIGEST_INDEX_CACHE.set(compiled, built)
  return built
}

export const checkDigestIndexed = (digest: Uint8Array, index: DigestLengthIndex<CompiledNibblePattern>): boolean =>
  checkDigestLengthIndex(digest, index, checkDigestSinglePattern)

export const verifyDigestRulesMatch = (
  digest: Uint8Array, rawPatterns: ActiveWorkerPattern[], counters: VanityPerPatternCounters
): { hit: VanityPatternMatchResult; bodyLower: string } | null => {
  const bodyLower = digestToAddressLowerBody(digest)
  const hit = matchAddressAgainstRules(bodyLower, rawPatterns, () => getAddress(`0x${bodyLower}`).slice(2))
  if (!hit) return null
  for (const id of hit.matchedPatternIds) if (counters[id]) counters[id].hits += 1
  return { hit, bodyLower }
}

export const matchDigestAgainstCompiled = (
  digest: Uint8Array, compiled: CompiledNibblePattern[], rawPatterns: ActiveWorkerPattern[], counters: VanityPerPatternCounters
): { hit: VanityPatternMatchResult; bodyLower: string } | null => {
  let anyMatchedLower = false
  if (hasAnyTargetGroup(rawPatterns)) {
    anyMatchedLower = shouldCheckDigestCandidateWithTargets(compiled, (cp) => checkDigestSinglePattern(digest, cp), counters)
  } else {
    for (let i = 0; i < compiled.length; i += 1) {
      const cp = compiled[i]
      let entry = counters[cp.id]
      if (!entry) { entry = { tested: 0, hits: 0 }; counters[cp.id] = entry }
      entry.tested += 1
    }
    anyMatchedLower = checkDigestIndexed(digest, getCachedDigestLengthIndex(compiled))
  }
  if (!anyMatchedLower) return null
  return verifyDigestRulesMatch(digest, rawPatterns, counters)
}

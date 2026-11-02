// lib/vanity-byte-matcher.ts — Precomputed byte/nibble mask matcher on 32-byte Keccak digests (cheapest pattern first)
import { getAddress } from 'viem'
import type { ActiveWorkerPattern, VanityPatternMatchResult, VanityPerPatternCounters } from '@/lib/vanity'
import { parseCharCountSpec } from '@/lib/vanity-char-count'
import { parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { matchAddressAgainstRules } from '@/lib/vanity-matcher'
import { parseMultiSubstrings } from '@/lib/vanity-multi-and'
import { clampPalindromeOddLength } from '@/lib/vanity-palindrome'

const HEX_TABLE: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
const SCRATCH_NIBBLE_COUNTS = new Uint8Array(16)

export interface CompiledNibblePattern {
  raw: ActiveWorkerPattern; id: string; costScore: number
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

const buildByteMasks = (prefixNibs: Uint8Array, suffixNibs: Uint8Array) => {
  const maskMap = new Map<number, { mask: number; target: number }>()
  const applyNibble = (nibblePos: number, nibbleVal: number): void => {
    const byteIdx = 12 + (nibblePos >> 1), isHigh = (nibblePos & 1) === 0
    const m = isHigh ? 0xf0 : 0x0f, t = isHigh ? (nibbleVal & 0x0f) << 4 : nibbleVal & 0x0f
    const prev = maskMap.get(byteIdx) ?? { mask: 0, target: 0 }
    maskMap.set(byteIdx, { mask: prev.mask | m, target: (prev.target & ~m) | t })
  }
  for (let i = 0; i < prefixNibs.length; i += 1) applyNibble(i, prefixNibs[i])
  const suffixStart = 40 - suffixNibs.length
  for (let i = 0; i < suffixNibs.length; i += 1) applyNibble(suffixStart + i, suffixNibs[i])
  const entries = Array.from(maskMap.entries()).sort((a, b) => b[1].mask - a[1].mask || a[0] - b[0])
  const maskIndices = new Uint8Array(entries.length), maskValues = new Uint8Array(entries.length), maskTargets = new Uint8Array(entries.length)
  for (let i = 0; i < entries.length; i += 1) {
    maskIndices[i] = entries[i][0]; maskValues[i] = entries[i][1].mask; maskTargets[i] = entries[i][1].target
  }
  return { maskIndices, maskValues, maskTargets }
}

const buildFixedPositionMasks = (positions: Record<number, string>) => {
  const maskMap = new Map<number, { mask: number; target: number }>()
  for (const [posStr, ch] of Object.entries(positions)) {
    const pos = Number.parseInt(posStr, 10)
    if (pos >= 0 && pos < 40) {
      const code = ch.toLowerCase().charCodeAt(0)
      const val = code >= 97 ? code - 87 : code - 48
      const byteIdx = 12 + (pos >> 1), isHigh = (pos & 1) === 0
      const m = isHigh ? 0xf0 : 0x0f, t = isHigh ? (val & 0x0f) << 4 : val & 0x0f
      const prev = maskMap.get(byteIdx) ?? { mask: 0, target: 0 }
      maskMap.set(byteIdx, { mask: prev.mask | m, target: (prev.target & ~m) | t })
    }
  }
  const entries = Array.from(maskMap.entries()).sort((a, b) => b[1].mask - a[1].mask || a[0] - b[0])
  const maskIndices = new Uint8Array(entries.length), maskValues = new Uint8Array(entries.length), maskTargets = new Uint8Array(entries.length)
  for (let i = 0; i < entries.length; i += 1) {
    maskIndices[i] = entries[i][0]; maskValues[i] = entries[i][1].mask; maskTargets[i] = entries[i][1].target
  }
  return { maskIndices, maskValues, maskTargets }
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
      raw: p, id: p.id || `pat-${idx}`, costScore, prefixNibbles: pNib, suffixNibbles: sNib,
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
  for (let i = 0; i < half; i += 1) {
    if (getDigestNibble(digest, start + i) !== getDigestNibble(digest, start + len - 1 - i)) return false
  }
  return true
}

export const checkDigestSinglePattern = (digest: Uint8Array, pat: CompiledNibblePattern): boolean => {
  if (pat.hasByteMask) {
    const idxArr = pat.maskIndices, mArr = pat.maskValues, tArr = pat.maskTargets
    if (idxArr.length === 0) return false
    for (let i = 0; i < idxArr.length; i += 1) {
      if ((digest[idxArr[i]] & mArr[i]) !== tArr[i]) return false
    }
    return true
  }
  const mode = pat.raw.mode
  if (mode === 'char-count') {
    const nibs = pat.charCountNibbles, mins = pat.charCountMinima
    if (nibs.length === 0) return false
    SCRATCH_NIBBLE_COUNTS.fill(0)
    for (let b = 12; b < 32; b += 1) {
      const byteVal = digest[b]
      SCRATCH_NIBBLE_COUNTS[byteVal >> 4] += 1
      SCRATCH_NIBBLE_COUNTS[byteVal & 0x0f] += 1
    }
    for (let i = 0; i < nibs.length; i += 1) {
      const c = SCRATCH_NIBBLE_COUNTS[nibs[i]]
      if (pat.charCountExact ? c !== mins[i] : c < mins[i]) return false
    }
    return true
  }
  if (mode === 'multi-substring-and') {
    const subs = pat.raw.substrings ?? parseMultiSubstrings(pat.raw.cleanPrefix)
    for (const sub of subs) {
      const nibs = hexToNibbles(sub)
      if (nibs.length === 0) continue
      let found = false
      for (let st = 0; st <= 40 - nibs.length; st += 1) {
        if (getDigestNibble(digest, st) !== nibs[0]) continue
        let ok = true
        for (let k = 1; k < nibs.length; k += 1) {
          if (getDigestNibble(digest, st + k) !== nibs[k]) { ok = false; break }
        }
        if (ok) { found = true; break }
      }
      if (!found) return false
    }
    return true
  }
  if (mode === 'palindrome-anywhere') {
    const len = pat.length
    for (let st = 0; st <= 40 - len; st += 1) if (isNibblePalindrome(digest, st, len)) return true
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

export const matchDigestAgainstCompiled = (
  digest: Uint8Array, compiled: CompiledNibblePattern[], rawPatterns: ActiveWorkerPattern[], counters: VanityPerPatternCounters
): { hit: VanityPatternMatchResult; bodyLower: string } | null => {
  let anyMatchedLower = false
  for (let i = 0; i < compiled.length; i += 1) {
    const cp = compiled[i]
    let entry = counters[cp.id]
    if (!entry) { entry = { tested: 0, hits: 0 }; counters[cp.id] = entry }
    entry.tested += 1
    if (checkDigestSinglePattern(digest, cp)) anyMatchedLower = true
  }
  if (!anyMatchedLower) return null
  const bodyLower = digestToAddressLowerBody(digest)
  const hit = matchAddressAgainstRules(bodyLower, rawPatterns, () => getAddress(`0x${bodyLower}`).slice(2), {})
  if (!hit) return null
  for (const id of hit.matchedPatternIds) if (counters[id]) counters[id].hits += 1
  return { hit, bodyLower }
}

export const scoreDigestNibblePrefix = (digest: Uint8Array, compiled: CompiledNibblePattern[]) => {
  let bestLen = 0, bestTarget = 4
  for (let i = 0; i < compiled.length; i += 1) {
    const cp = compiled[i]
    const nibs = cp.prefixNibbles.length > 0 ? cp.prefixNibbles : cp.suffixNibbles
    if (nibs.length === 0) continue
    let m = 0
    if (cp.raw.mode === 'suffix') {
      while (m < nibs.length && getDigestNibble(digest, 39 - m) === nibs[nibs.length - 1 - m]) m += 1
    } else {
      while (m < nibs.length && getDigestNibble(digest, m) === nibs[m]) m += 1
    }
    if (m > bestLen || (m === bestLen && nibs.length < bestTarget)) { bestLen = m; bestTarget = nibs.length }
  }
  return { matchedPrefixLen: bestLen, targetLen: bestTarget, isNearMiss: bestTarget >= 2 && bestLen >= bestTarget - 1 }
}

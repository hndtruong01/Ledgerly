// lib/vanity-prefix-scorer.ts — Per-pattern candidate & near-miss scorer with exact 0..40 body highlight ranges and matched pattern metadata
import { parseCharCountSpec } from '@/lib/vanity-char-count'
import { parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import type { MatchablePattern } from '@/lib/vanity-matcher'
import { parseMultiSubstrings } from '@/lib/vanity-multi-and'
import { clampPalindromeOddLength, findPalindromeSubstring } from '@/lib/vanity-palindrome'

export interface CandidateScoreResult {
  matchedPrefixLen: number; targetLen: number; isNearMiss: boolean
  highlightRange: [number, number]; highlightRanges: Array<[number, number]>
  matchedPatternId?: string; matchedPatternLabel?: string; matchedPatternIndex?: number
}

export interface ScorableCompiledNibblePattern {
  id: string; patternIndex?: number
  raw: { id?: string; mode: string; label: string; customLabel?: string; freeChars?: boolean; caseSensitive?: boolean }
  prefixNibbles: Uint8Array; suffixNibbles: Uint8Array; length: number; fixedNibble: number
}

const getNibble = (digest: Uint8Array, nibbleIdx: number): number => {
  const byteVal = digest[12 + (nibbleIdx >> 1)]
  return (nibbleIdx & 1) === 0 ? byteVal >> 4 : byteVal & 0x0f
}

const formatScorableLabel = (raw: { label: string; customLabel?: string }): string =>
  raw.customLabel?.trim() ? `${raw.customLabel.trim()} (${raw.label})` : raw.label

export const scoreDigestNibblePrefix = (digest: Uint8Array, compiled: ScorableCompiledNibblePattern[]): CandidateScoreResult => {
  let bestLen = 0, bestTarget = 4, bestRange: [number, number] = [0, 0], bestRanges: Array<[number, number]> = []
  let bestPatternId: string | undefined, bestPatternLabel: string | undefined, bestPatternIndex: number | undefined

  for (let i = 0; i < compiled.length; i += 1) {
    const cp = compiled[i], mode = cp.raw.mode, patIdx = cp.patternIndex ?? i, patLabel = formatScorableLabel(cp.raw)
    let m = 0, tLen = 0, primaryRange: [number, number] = [0, 0], ranges: Array<[number, number]> = []

    if (mode === 'both' || ((mode === 'mirror' || mode === 'same-ends') && !cp.raw.freeChars)) {
      const pNibs = cp.prefixNibbles, sNibs = cp.suffixNibbles
      tLen = pNibs.length + sNibs.length
      if (tLen === 0) continue
      let mp = 0, ms = 0
      while (mp < pNibs.length && getNibble(digest, mp) === pNibs[mp]) mp += 1
      while (ms < sNibs.length && getNibble(digest, 39 - ms) === sNibs[sNibs.length - 1 - ms]) ms += 1
      m = mp + ms
      if (mp > 0) ranges.push([0, mp])
      if (ms > 0) ranges.push([40 - ms, 40])
      primaryRange = mp >= ms ? [0, mp] : [40 - ms, 40]
    } else if (mode === 'suffix') {
      const sNibs = cp.suffixNibbles; tLen = sNibs.length
      if (tLen === 0) continue
      while (m < tLen && getNibble(digest, 39 - m) === sNibs[tLen - 1 - m]) m += 1
      primaryRange = [40 - m, 40]; if (m > 0) ranges = [[40 - m, 40]]
    } else if (mode === 'contains') {
      const pNibs = cp.prefixNibbles; tLen = pNibs.length
      if (tLen === 0) continue
      for (let st = 0; st <= 40 - tLen; st += 1) {
        let cur = 0
        while (cur < tLen && getNibble(digest, st + cur) === pNibs[cur]) cur += 1
        if (cur > m) { m = cur; primaryRange = [st, st + cur] }
      }
      if (m > 0) ranges = [primaryRange]
    } else if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
      tLen = cp.length || 4
      const first = getNibble(digest, 0)
      if (cp.fixedNibble < 0 || first === cp.fixedNibble) {
        m = 1; while (m < tLen && getNibble(digest, m) === first) m += 1
      }
      primaryRange = [0, m]; if (m > 0) ranges = [[0, m]]
    } else if ((mode === 'mirror' || mode === 'same-ends') && cp.raw.freeChars) {
      tLen = cp.length || 4
      while (m < tLen && getNibble(digest, m) === getNibble(digest, mode === 'mirror' ? 39 - m : 40 - tLen + m)) m += 1
      primaryRange = [0, m]; if (m > 0) ranges = [[0, m], mode === 'mirror' ? [40 - m, 40] : [40 - tLen, 40 - tLen + m]]
    } else {
      const nibs = cp.prefixNibbles.length > 0 ? cp.prefixNibbles : cp.suffixNibbles; tLen = nibs.length
      if (tLen === 0) continue
      while (m < tLen && getNibble(digest, m) === nibs[m]) m += 1
      primaryRange = [0, m]; if (m > 0) ranges = [[0, m]]
    }

    if (m > bestLen || (m === bestLen && tLen < bestTarget) || bestPatternIndex === undefined) {
      bestLen = m; bestTarget = tLen; bestRange = primaryRange; bestRanges = ranges
      bestPatternId = cp.id; bestPatternLabel = patLabel; bestPatternIndex = patIdx
    }
  }

  return {
    matchedPrefixLen: bestLen, targetLen: bestTarget, isNearMiss: bestTarget >= 2 && bestLen >= bestTarget - 1,
    highlightRange: bestRange, highlightRanges: bestRanges,
    ...(bestPatternId ? { matchedPatternId: bestPatternId } : {}),
    ...(bestPatternLabel ? { matchedPatternLabel: bestPatternLabel } : {}),
    ...(bestPatternIndex !== undefined ? { matchedPatternIndex: bestPatternIndex } : {}),
  }
}

export const scoreCandidatePrefix = (
  addrBodyLower: string,
  patterns: Array<Pick<MatchablePattern, 'id' | 'mode' | 'label' | 'customLabel' | 'cleanPrefix' | 'cleanSuffix' | 'length' | 'freeChars' | 'charCounts' | 'fixedPositions' | 'substrings'>>
): CandidateScoreResult => {
  let bestLen = 0, bestTarget = 4, bestRange: [number, number] = [0, 0], bestRanges: Array<[number, number]> = []
  let bestPatternId: string | undefined, bestPatternLabel: string | undefined, bestPatternIndex: number | undefined

  for (let i = 0; i < patterns.length; i += 1) {
    const pat = patterns[i], mode = pat.mode
    const patLabel = pat.customLabel?.trim() ? `${pat.customLabel.trim()} (${pat.label ?? mode})` : (pat.label ?? mode)
    let m = 0, tLen = 0, primaryRange: [number, number] = [0, 0], ranges: Array<[number, number]> = []

    if (mode === 'fixed-positions') {
      const posMap = pat.fixedPositions ?? parseFixedPositionsSpec(pat.cleanPrefix), keys = Object.keys(posMap).map((k) => Number.parseInt(k, 10))
      tLen = Math.max(1, keys.length)
      for (const k of keys) if (addrBodyLower[k] === posMap[k].toLowerCase()) { m += 1; ranges.push([k, k + 1]) }
      primaryRange = ranges[0] ?? [0, 0]
    } else if (mode === 'multi-substring-and') {
      const subs = pat.substrings ?? parseMultiSubstrings(pat.cleanPrefix)
      for (const sub of subs) {
        const low = sub.toLowerCase(); tLen += low.length
        const idx = addrBodyLower.indexOf(low)
        if (idx !== -1) { m += low.length; ranges.push([idx, idx + low.length]) }
      }
      tLen = Math.max(1, tLen); primaryRange = ranges[0] ?? [0, 0]
    } else if (mode === 'char-count') {
      const targets = parseCharCountSpec(pat.cleanPrefix, pat.charCounts, false)
      tLen = targets.reduce((acc, t) => acc + t.count, 0)
      if (tLen === 0) continue
      for (const t of targets) {
        let cnt = 0
        for (let k = 0; k < addrBodyLower.length; k += 1) if (addrBodyLower[k] === t.char) cnt += 1
        m += Math.min(t.count, cnt)
      }
      primaryRange = [0, Math.min(40, m)]; if (m > 0) ranges = [primaryRange]
    } else if (mode === 'palindrome-anywhere') {
      tLen = clampPalindromeOddLength(pat.length || Number(pat.cleanPrefix) || 7)
      const hit = findPalindromeSubstring(addrBodyLower, 3, 'min')
      m = hit ? Math.min(tLen, hit.length) : 1
      primaryRange = hit ? [hit.start, hit.end] : [0, 1]; ranges = [primaryRange]
    } else if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
      tLen = pat.length || 4; m = 1
      while (m < tLen && addrBodyLower[m] === addrBodyLower[0]) m += 1
      primaryRange = [0, m]; ranges = [[0, m]]
    } else if ((mode === 'mirror' || mode === 'same-ends') && pat.freeChars) {
      tLen = pat.length || 4
      while (m < tLen && addrBodyLower[m] === (mode === 'mirror' ? addrBodyLower[39 - m] : addrBodyLower[40 - tLen + m])) m += 1
      primaryRange = [0, m]; if (m > 0) ranges = [[0, m], mode === 'mirror' ? [40 - m, 40] : [40 - tLen, 40 - tLen + m]]
    } else if (mode === 'both' || ((mode === 'mirror' || mode === 'same-ends') && !pat.freeChars)) {
      const p = pat.cleanPrefix.toLowerCase(), s = (pat.cleanSuffix || (mode === 'mirror' ? p.split('').reverse().join('') : p)).toLowerCase()
      tLen = p.length + s.length
      if (tLen === 0) continue
      let mp = 0, ms = 0
      while (mp < p.length && addrBodyLower[mp] === p[mp]) mp += 1
      while (ms < s.length && addrBodyLower[39 - ms] === s[s.length - 1 - ms]) ms += 1
      m = mp + ms
      if (mp > 0) ranges.push([0, mp])
      if (ms > 0) ranges.push([40 - ms, 40])
      primaryRange = mp >= ms ? [0, mp] : [40 - ms, 40]
    } else {
      const tok = (pat.cleanPrefix || pat.cleanSuffix).toLowerCase()
      if (!tok) continue
      tLen = tok.length
      if (mode === 'suffix') {
        while (m < tLen && addrBodyLower[39 - m] === tok[tLen - 1 - m]) m += 1
        primaryRange = [40 - m, 40]; if (m > 0) ranges = [primaryRange]
      } else if (mode === 'contains') {
        for (let st = 0; st <= 40 - tLen; st += 1) {
          let cur = 0
          while (cur < tLen && addrBodyLower[st + cur] === tok[cur]) cur += 1
          if (cur > m) { m = cur; primaryRange = [st, st + cur] }
        }
        if (m > 0) ranges = [primaryRange]
      } else {
        while (m < tLen && addrBodyLower[m] === tok[m]) m += 1
        primaryRange = [0, m]; if (m > 0) ranges = [primaryRange]
      }
    }

    if (m > bestLen || (m === bestLen && tLen < bestTarget) || bestPatternIndex === undefined) {
      bestLen = m; bestTarget = tLen; bestRange = primaryRange; bestRanges = ranges
      bestPatternId = pat.id ?? `pat-${i}`; bestPatternLabel = patLabel; bestPatternIndex = i
    }
  }

  return {
    matchedPrefixLen: bestLen, targetLen: bestTarget, isNearMiss: bestTarget >= 2 && bestLen >= bestTarget - 1,
    highlightRange: bestRange, highlightRanges: bestRanges,
    ...(bestPatternId ? { matchedPatternId: bestPatternId } : {}),
    ...(bestPatternLabel ? { matchedPatternLabel: bestPatternLabel } : {}),
    ...(bestPatternIndex !== undefined ? { matchedPatternIndex: bestPatternIndex } : {}),
  }
}

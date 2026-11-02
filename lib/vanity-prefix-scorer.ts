// lib/vanity-prefix-scorer.ts — Candidate prefix and near-miss scoring across vanity modes
import { parseCharCountSpec } from '@/lib/vanity-char-count'
import { parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import type { MatchablePattern } from '@/lib/vanity-matcher'
import { parseMultiSubstrings } from '@/lib/vanity-multi-and'
import { clampPalindromeOddLength, findPalindromeSubstring } from '@/lib/vanity-palindrome'

export const scoreCandidatePrefix = (
  addrBodyLower: string,
  patterns: Array<Pick<MatchablePattern, 'mode' | 'cleanPrefix' | 'cleanSuffix' | 'length' | 'freeChars' | 'charCounts' | 'fixedPositions' | 'substrings'>>
): { matchedPrefixLen: number; targetLen: number; isNearMiss: boolean; highlightRange: [number, number] } => {
  let bestLen = 0
  let bestTarget = 4
  let bestRange: [number, number] = [0, 0]

  for (let i = 0; i < patterns.length; i += 1) {
    const pat = patterns[i]
    const mode = pat.mode

    if (mode === 'fixed-positions') {
      const posMap = pat.fixedPositions ?? parseFixedPositionsSpec(pat.cleanPrefix)
      const keys = Object.keys(posMap).map((k) => Number.parseInt(k, 10))
      let matchedCount = 0
      for (const k of keys) {
        if (addrBodyLower[k] === posMap[k].toLowerCase()) matchedCount += 1
      }
      if (matchedCount > bestLen) {
        bestLen = matchedCount
        bestTarget = Math.max(1, keys.length)
        bestRange = [0, Math.min(40, matchedCount)]
      }
      continue
    }

    if (mode === 'multi-substring-and') {
      const subs = pat.substrings ?? parseMultiSubstrings(pat.cleanPrefix)
      let matchedCount = 0
      let totalSubLen = 0
      for (const sub of subs) {
        totalSubLen += sub.length
        if (addrBodyLower.includes(sub.toLowerCase())) matchedCount += sub.length
      }
      if (matchedCount > bestLen) {
        bestLen = matchedCount
        bestTarget = Math.max(1, totalSubLen)
        bestRange = [0, Math.min(40, matchedCount)]
      }
      continue
    }

    if (mode === 'char-count') {
      const targets = parseCharCountSpec(pat.cleanPrefix, pat.charCounts, false)
      const tLen = targets.reduce((acc, t) => acc + t.count, 0)
      if (tLen === 0) continue
      let matchedTotal = 0
      for (const t of targets) {
        let cnt = 0
        for (let k = 0; k < addrBodyLower.length; k += 1) {
          if (addrBodyLower[k] === t.char) cnt += 1
        }
        matchedTotal += Math.min(t.count, cnt)
      }
      if (matchedTotal > bestLen) {
        bestLen = matchedTotal
        bestTarget = tLen
        bestRange = [0, Math.min(40, matchedTotal)]
      }
      continue
    }

    if (mode === 'palindrome-anywhere') {
      const tLen = clampPalindromeOddLength(pat.length || Number(pat.cleanPrefix) || 7)
      const hit = findPalindromeSubstring(addrBodyLower, 3, 'min')
      const m = hit ? Math.min(tLen, hit.length) : 1
      if (m > bestLen) {
        bestLen = m
        bestTarget = tLen
        bestRange = hit ? [hit.start, hit.end] : [0, 1]
      }
      continue
    }

    if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
      const tLen = pat.length || 4
      let run = 1
      while (run < tLen && addrBodyLower[run] === addrBodyLower[0]) run += 1
      if (run > bestLen) {
        bestLen = run
        bestTarget = tLen
        bestRange = [0, run]
      }
      continue
    }

    if ((mode === 'mirror' || mode === 'same-ends') && pat.freeChars) {
      const tLen = pat.length || 4
      let m = 0
      while (m < tLen && addrBodyLower[m] === (mode === 'mirror' ? addrBodyLower[39 - m] : addrBodyLower[40 - tLen + m])) m += 1
      if (m > bestLen) {
        bestLen = m
        bestTarget = tLen
        bestRange = [0, m]
      }
      continue
    }

    if (mode === 'both' || ((mode === 'mirror' || mode === 'same-ends') && !pat.freeChars)) {
      const p = pat.cleanPrefix.toLowerCase()
      const s = (pat.cleanSuffix || (mode === 'mirror' ? p.split('').reverse().join('') : p)).toLowerCase()
      const tLen = p.length + s.length
      if (tLen === 0) continue
      let mp = 0
      let ms = 0
      while (mp < p.length && addrBodyLower[mp] === p[mp]) mp += 1
      while (ms < s.length && addrBodyLower[39 - ms] === s[s.length - 1 - ms]) ms += 1
      const m = mp + ms
      if (m > bestLen || (m === bestLen && tLen < bestTarget)) {
        bestLen = m
        bestTarget = tLen
        bestRange = mp >= ms ? [0, mp] : [40 - ms, 40]
      }
      continue
    }

    const tok = (pat.cleanPrefix || pat.cleanSuffix).toLowerCase()
    if (!tok) continue
    let m = 0
    let range: [number, number] = [0, 0]
    if (mode === 'suffix') {
      while (m < tok.length && addrBodyLower[39 - m] === tok[tok.length - 1 - m]) m += 1
      range = [40 - m, 40]
    } else if (mode === 'contains') {
      for (let st = 0; st <= 40 - tok.length; st += 1) {
        let cur = 0
        while (cur < tok.length && addrBodyLower[st + cur] === tok[cur]) cur += 1
        if (cur > m) {
          m = cur
          range = [st, st + cur]
        }
      }
    } else {
      while (m < tok.length && addrBodyLower[m] === tok[m]) m += 1
      range = [0, m]
    }
    if (m > bestLen || (m === bestLen && tok.length < bestTarget)) {
      bestLen = m
      bestTarget = tok.length
      bestRange = range
    }
  }

  return {
    matchedPrefixLen: bestLen,
    targetLen: bestTarget,
    isNearMiss: bestTarget >= 2 && bestLen >= bestTarget - 1,
    highlightRange: bestRange,
  }
}

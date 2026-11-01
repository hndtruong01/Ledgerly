// lib/vanity-matcher.ts — Multi-pattern vanity matcher (tests all patterns per candidate, merges multi-pattern hits & per-pattern counters)
import { parseCharCountSpec, verifyAddressCharCounts } from '@/lib/vanity-char-count'
import { clampPalindromeOddLength, findPalindromeSubstring } from '@/lib/vanity-palindrome'
import type { CompiledVanityPattern, VanityPatternMatchResult, VanityPerPatternCounters } from '@/lib/vanity-rules'

export type MatchablePattern = Pick<
  CompiledVanityPattern,
  'id' | 'mode' | 'label' | 'customLabel' | 'cleanPrefix' | 'cleanSuffix' | 'length' | 'freeChars' | 'caseSensitive' | 'charCounts' | 'charCountComparator' | 'palindromeLengthMode'
>

const isRun = (body: string, start: number, len: number, fixedCh: string): boolean => {
  const ch = body[start]
  if (fixedCh && ch !== fixedCh) return false
  for (let i = 1; i < len; i += 1) if (body[start + i] !== ch) return false
  return true
}

const checkSinglePattern = (
  body: string,
  pat: Pick<MatchablePattern, 'mode' | 'label' | 'cleanPrefix' | 'cleanSuffix' | 'length' | 'freeChars' | 'charCounts' | 'charCountComparator' | 'palindromeLengthMode'>,
  useLower: boolean
): { label: string; highlightRanges: Array<[number, number]> } | null => {
  const p = useLower ? pat.cleanPrefix.toLowerCase() : pat.cleanPrefix
  const s = useLower ? pat.cleanSuffix.toLowerCase() : pat.cleanSuffix
  const len = pat.length || 4
  const mode = pat.mode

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

export const createPatternCounters = (patterns: Array<Pick<CompiledVanityPattern, 'id'>>): VanityPerPatternCounters => {
  const out: VanityPerPatternCounters = {}
  for (let i = 0; i < patterns.length; i += 1) out[patterns[i].id || `pat-${i}`] = { tested: 0, hits: 0 }
  return out
}

export const matchAddressAgainstRules = (
  addrBodyOrFull: string,
  patterns: MatchablePattern[],
  getEip55Body?: () => string,
  counters?: VanityPerPatternCounters
): VanityPatternMatchResult | null => {
  const addrBodyLower = addrBodyOrFull.startsWith('0x') || addrBodyOrFull.startsWith('0X') ? addrBodyOrFull.slice(2).toLowerCase() : addrBodyOrFull
  let cachedEip55: string | null = null, hasCustomLabel = false
  const matchedPatternIds: string[] = [], matchedLabels: string[] = [], matchedCustomLabels: string[] = [], highlightRanges: Array<[number, number]> = []

  for (let i = 0; i < patterns.length; i += 1) {
    const pat = patterns[i], patId = pat.id || `pat-${i}`
    if (counters) {
      if (!counters[patId]) counters[patId] = { tested: 0, hits: 0 }
      counters[patId].tested += 1
    }
    const lowerHit = checkSinglePattern(addrBodyLower, pat, true)
    if (!lowerHit) continue
    let confirmedHit = lowerHit
    if (pat.caseSensitive) {
      if (cachedEip55 === null) cachedEip55 = getEip55Body ? getEip55Body() : addrBodyLower
      const caseHit = checkSinglePattern(cachedEip55, pat, false)
      if (!caseHit) continue
      confirmedHit = caseHit
    }
    if (counters) counters[patId].hits += 1
    matchedPatternIds.push(patId)
    matchedLabels.push(confirmedHit.label)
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
  }
}

export const scoreCandidatePrefix = (
  addrBodyLower: string,
  patterns: Array<Pick<MatchablePattern, 'mode' | 'cleanPrefix' | 'cleanSuffix' | 'length' | 'freeChars' | 'charCounts'>>
): { matchedPrefixLen: number; targetLen: number; isNearMiss: boolean; highlightRange: [number, number] } => {
  let bestLen = 0, bestTarget = 4, bestRange: [number, number] = [0, 0]

  for (let i = 0; i < patterns.length; i += 1) {
    const pat = patterns[i], mode = pat.mode
    if (mode === 'char-count') {
      const targets = parseCharCountSpec(pat.cleanPrefix, pat.charCounts, false)
      const tLen = targets.reduce((acc, t) => acc + t.count, 0)
      if (tLen === 0) continue
      let matchedTotal = 0
      for (const t of targets) {
        let cnt = 0
        for (let k = 0; k < addrBodyLower.length; k += 1) if (addrBodyLower[k] === t.char) cnt += 1
        matchedTotal += Math.min(t.count, cnt)
      }
      if (matchedTotal > bestLen) { bestLen = matchedTotal; bestTarget = tLen; bestRange = [0, Math.min(40, matchedTotal)] }
      continue
    }
    if (mode === 'palindrome-anywhere') {
      const tLen = clampPalindromeOddLength(pat.length || Number(pat.cleanPrefix) || 7)
      const hit = findPalindromeSubstring(addrBodyLower, 3, 'min')
      const m = hit ? Math.min(tLen, hit.length) : 1
      if (m > bestLen) { bestLen = m; bestTarget = tLen; bestRange = hit ? [hit.start, hit.end] : [0, 1] }
      continue
    }
    if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
      const tLen = pat.length || 4
      let run = 1
      while (run < tLen && addrBodyLower[run] === addrBodyLower[0]) run += 1
      if (run > bestLen) { bestLen = run; bestTarget = tLen; bestRange = [0, run] }
      continue
    }
    if ((mode === 'mirror' || mode === 'same-ends') && pat.freeChars) {
      const tLen = pat.length || 4
      let m = 0
      while (m < tLen && addrBodyLower[m] === (mode === 'mirror' ? addrBodyLower[39 - m] : addrBodyLower[40 - tLen + m])) m += 1
      if (m > bestLen) { bestLen = m; bestTarget = tLen; bestRange = [0, m] }
      continue
    }
    if (mode === 'both' || ((mode === 'mirror' || mode === 'same-ends') && !pat.freeChars)) {
      const p = pat.cleanPrefix.toLowerCase(), s = (pat.cleanSuffix || (mode === 'mirror' ? p.split('').reverse().join('') : p)).toLowerCase()
      const tLen = p.length + s.length
      if (tLen === 0) continue
      let mp = 0, ms = 0
      while (mp < p.length && addrBodyLower[mp] === p[mp]) mp += 1
      while (ms < s.length && addrBodyLower[39 - ms] === s[s.length - 1 - ms]) ms += 1
      const m = mp + ms
      if (m > bestLen || (m === bestLen && tLen < bestTarget)) {
        bestLen = m; bestTarget = tLen; bestRange = mp >= ms ? [0, mp] : [40 - ms, 40]
      }
      continue
    }
    const tok = (pat.cleanPrefix || pat.cleanSuffix).toLowerCase()
    if (!tok) continue
    let m = 0, range: [number, number] = [0, 0]
    if (mode === 'suffix') {
      while (m < tok.length && addrBodyLower[39 - m] === tok[tok.length - 1 - m]) m += 1
      range = [40 - m, 40]
    } else if (mode === 'contains') {
      for (let st = 0; st <= 40 - tok.length; st += 1) {
        let cur = 0
        while (cur < tok.length && addrBodyLower[st + cur] === tok[cur]) cur += 1
        if (cur > m) { m = cur; range = [st, st + cur] }
      }
    } else {
      while (m < tok.length && addrBodyLower[m] === tok[m]) m += 1
      range = [0, m]
    }
    if (m > bestLen || (m === bestLen && tok.length < bestTarget)) {
      bestLen = m; bestTarget = tok.length; bestRange = range
    }
  }
  return { matchedPrefixLen: bestLen, targetLen: bestTarget, isNearMiss: bestTarget >= 2 && bestLen >= bestTarget - 1, highlightRange: bestRange }
}

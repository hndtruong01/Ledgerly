// lib/vanity-rules.ts — Vanity match modes, multi-pattern compiler, repeating chars, prefix scoring, and highlight helpers
export const WARN_VANITY_HEX_LENGTH = 8
export const MAX_VANITY_HEX_LENGTH = 12
export const MAX_VANITY_PATTERNS = 10

export type VanityMatchMode = 'prefix' | 'suffix' | 'either' | 'both'
export type VanityStopMode = 'matches' | 'duration' | 'manual'

export interface VanityPatternInput {
  id?: string
  prefix: string
  suffix: string
}

export interface VanityRepeatingConfig {
  enabled: boolean
  length: number
}

export interface CompiledVanityPattern {
  id: string
  label: string
  cleanPrefix: string
  cleanSuffix: string
  combinedHexChars: number
  probability: number
  oddsOneIn: number
}

export interface VanitySearchConfigValidation {
  valid: boolean
  mode: VanityMatchMode
  compiledPatterns: CompiledVanityPattern[]
  repeating: VanityRepeatingConfig
  repeatingProbability: number
  repeatingOddsOneIn: number
  combinedProbability: number
  combinedExpectedAttempts: number
  maxHexChars: number
  exceedsWarningThreshold: boolean
  error: string | null
}

const stripHex = (val: string): string => {
  const t = val.trim().toLowerCase()
  return t.startsWith('0x') ? t.slice(2) : t
}

export const formatDurationEta = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '< 0.1s'
  if (seconds < 1) return `${Math.max(0.1, seconds).toFixed(1)}s`
  if (seconds < 60) return `~${Math.ceil(seconds)}s`
  if (seconds < 3600) return `~${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
  if (seconds < 86400) return `~${(seconds / 3600).toFixed(1)} hrs`
  if (seconds < 86400 * 365 * 100) return `~${Math.round(seconds / 86400).toLocaleString()} days`
  return '> 100 yrs'
}

export const compileVanityConfig = (params: {
  mode: VanityMatchMode
  patterns: VanityPatternInput[]
  repeating?: VanityRepeatingConfig
}): VanitySearchConfigValidation => {
  const { mode, patterns, repeating = { enabled: false, length: 5 } } = params
  const safeRepLen = Math.max(2, Math.min(MAX_VANITY_HEX_LENGTH, Math.floor(repeating.length || 5)))
  const normRep: VanityRepeatingConfig = { enabled: Boolean(repeating.enabled), length: safeRepLen }

  if (patterns.length > MAX_VANITY_PATTERNS) {
    return {
      valid: false, mode, compiledPatterns: [], repeating: normRep, repeatingProbability: 0, repeatingOddsOneIn: 0,
      combinedProbability: 0, combinedExpectedAttempts: 1, maxHexChars: 0, exceedsWarningThreshold: false,
      error: `Maximum of ${MAX_VANITY_PATTERNS} patterns allowed at once.`,
    }
  }

  const compiled: CompiledVanityPattern[] = []
  let maxHexChars = normRep.enabled ? (mode === 'both' ? safeRepLen * 2 : safeRepLen) : 0

  for (let i = 0; i < patterns.length; i += 1) {
    const rawP = stripHex(patterns[i].prefix)
    const rawS = stripHex(patterns[i].suffix)
    if (!rawP && !rawS) continue
    if (!/^[0-9a-f]*$/.test(rawP) || !/^[0-9a-f]*$/.test(rawS)) {
      return {
        valid: false, mode, compiledPatterns: [], repeating: normRep, repeatingProbability: 0, repeatingOddsOneIn: 0,
        combinedProbability: 0, combinedExpectedAttempts: 1, maxHexChars, exceedsWarningThreshold: false,
        error: `Pattern #${i + 1} may only contain hexadecimal characters (0-9, a-f).`,
      }
    }

    const p = mode === 'suffix' ? '' : rawP || (mode === 'prefix' ? rawS : '')
    const s = mode === 'prefix' ? '' : rawS || (mode === 'suffix' ? rawP : '')
    if (!p && !s) continue

    let prob = 0
    let combinedChars = 0
    let label = ''
    if (mode === 'prefix') {
      combinedChars = p.length; prob = Math.pow(16, -p.length); label = `Prefix 0x${p}`
    } else if (mode === 'suffix') {
      combinedChars = s.length; prob = Math.pow(16, -s.length); label = `Suffix …${s}`
    } else if (mode === 'either') {
      if (p && s && p !== s) {
        combinedChars = Math.max(p.length, s.length)
        prob = Math.pow(16, -p.length) + Math.pow(16, -s.length) - Math.pow(16, -(p.length + s.length))
        label = `Either 0x${p} | …${s}`
      } else {
        const tok = p || s
        combinedChars = tok.length
        prob = 2 * Math.pow(16, -tok.length) - Math.pow(16, -2 * tok.length)
        label = `Either 0x${tok} / …${tok}`
      }
    } else {
      combinedChars = p.length + s.length
      prob = Math.pow(16, -combinedChars)
      label = p && s ? `Both 0x${p}…${s}` : p ? `Prefix 0x${p}` : `Suffix …${s}`
    }

    if (combinedChars > maxHexChars) maxHexChars = combinedChars
    compiled.push({
      id: patterns[i].id || `pat-${i}`, label, cleanPrefix: p, cleanSuffix: s,
      combinedHexChars: combinedChars, probability: prob, oddsOneIn: Math.max(1, Math.round(1 / prob)),
    })
  }

  let repProb = 0
  if (normRep.enabled) {
    const singleSide = Math.pow(16, -(safeRepLen - 1))
    repProb = mode === 'either' ? 2 * singleSide - singleSide * singleSide : mode === 'both' ? singleSide * singleSide : singleSide
  }

  if (compiled.length === 0 && !normRep.enabled) {
    return {
      valid: false, mode, compiledPatterns: [], repeating: normRep, repeatingProbability: 0, repeatingOddsOneIn: 0,
      combinedProbability: 0, combinedExpectedAttempts: 1, maxHexChars: 0, exceedsWarningThreshold: false,
      error: 'Add at least 1 hex pattern or enable repeating characters.',
    }
  }

  const sumProb = Math.min(1, compiled.reduce((acc, c) => acc + c.probability, 0) + repProb)
  return {
    valid: true, mode, compiledPatterns: compiled, repeating: normRep,
    repeatingProbability: repProb, repeatingOddsOneIn: repProb > 0 ? Math.max(1, Math.round(1 / repProb)) : 0,
    combinedProbability: sumProb, combinedExpectedAttempts: Math.max(1, Math.round(1 / sumProb)),
    maxHexChars, exceedsWarningThreshold: maxHexChars > WARN_VANITY_HEX_LENGTH, error: null,
  }
}

const isRun = (body: string, start: number, len: number): boolean => {
  const ch = body[start]
  for (let i = 1; i < len; i += 1) if (body[start + i] !== ch) return false
  return true
}

export const matchAddressAgainstRules = (
  addrBody: string, mode: VanityMatchMode,
  patterns: Array<{ label: string; cleanPrefix: string; cleanSuffix: string }>,
  repeating: VanityRepeatingConfig
): string | null => {
  for (let i = 0; i < patterns.length; i += 1) {
    const { label, cleanPrefix: p, cleanSuffix: s } = patterns[i]
    if (mode === 'prefix' && p && addrBody.startsWith(p)) return label
    if (mode === 'suffix' && s && addrBody.endsWith(s)) return label
    if (mode === 'either') {
      const tok = p || s
      if (p && s ? addrBody.startsWith(p) || addrBody.endsWith(s) : Boolean(tok && (addrBody.startsWith(tok) || addrBody.endsWith(tok)))) return label
    }
    if (mode === 'both' && (!p || addrBody.startsWith(p)) && (!s || addrBody.endsWith(s))) return label
  }
  if (repeating.enabled) {
    const len = repeating.length
    const pMatch = isRun(addrBody, 0, len)
    const sMatch = isRun(addrBody, 40 - len, len)
    if (mode === 'prefix' && pMatch) return `Repeating ${len}× '${addrBody[0]}' (prefix)`
    if (mode === 'suffix' && sMatch) return `Repeating ${len}× '${addrBody[39]}' (suffix)`
    if (mode === 'either' && (pMatch || sMatch)) return `Repeating ${len}× '${pMatch ? addrBody[0] : addrBody[39]}'`
    if (mode === 'both' && pMatch && sMatch) return `Repeating ${len}× '${addrBody[0]}'…'${addrBody[39]}'`
  }
  return null
}

export const scoreCandidatePrefix = (
  addrBody: string,
  patterns: Array<{ cleanPrefix: string; cleanSuffix: string }>,
  repeating: VanityRepeatingConfig
): { matchedPrefixLen: number; targetLen: number; isNearMiss: boolean } => {
  let bestLen = 0
  let bestTarget = 4
  for (let i = 0; i < patterns.length; i += 1) {
    const pat = patterns[i].cleanPrefix || patterns[i].cleanSuffix
    if (!pat) continue
    let m = 0
    while (m < pat.length && addrBody[m] === pat[m]) m += 1
    if (m > bestLen || (m === bestLen && pat.length < bestTarget)) {
      bestLen = m
      bestTarget = pat.length
    }
  }
  if (repeating.enabled) {
    let run = 1
    while (run < repeating.length && addrBody[run] === addrBody[0]) run += 1
    if (run > bestLen) { bestLen = run; bestTarget = repeating.length }
  }
  const isNearMiss = bestTarget >= 2 && bestLen >= bestTarget - 1
  return { matchedPrefixLen: bestLen, targetLen: bestTarget, isNearMiss }
}

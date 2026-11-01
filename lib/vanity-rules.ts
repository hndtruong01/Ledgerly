// lib/vanity-rules.ts — Per-pattern vanity modes (including char-count and palindrome-anywhere), EIP-55 odds, and probability helpers
import {
  parseCharCountSpec,
  serializeCharCountSpec,
  validateCharCountTargets,
  type VanityCharCountComparator,
  type VanityCharCountTarget,
} from '@/lib/vanity-char-count'
import {
  computePalindromeAnywhereProbability,
  DEFAULT_PALINDROME_ODD_LENGTH,
  validatePalindromeOddLength,
  type VanityPalindromeLengthMode,
} from '@/lib/vanity-palindrome'

export type { VanityCharCountComparator, VanityCharCountTarget, VanityPalindromeLengthMode }

export const WARN_VANITY_HEX_LENGTH = 8
export const WARN_EXPECTED_SECONDS = 36_000
export const CONFIRM_EXPECTED_SECONDS = 86_400
export const MAX_ALLOWED_EXPECTED_SECONDS = 2_592_000
export const MAX_VANITY_HEX_LENGTH = 12
export const MAX_VANITY_PATTERNS = 30
export const MAX_VANITY_PATTERN_LABEL_LENGTH = 30

export type VanityPatternMode =
  | 'prefix'
  | 'suffix'
  | 'both'
  | 'contains'
  | 'repeat-start'
  | 'repeat-anywhere'
  | 'mirror'
  | 'same-ends'
  | 'char-count'
  | 'palindrome-anywhere'
export type VanityMatchMode = VanityPatternMode | 'either'
export type VanityStopMode = 'matches' | 'duration' | 'manual'
export type VanityStopReason =
  | 'Target matches reached'
  | 'Time limit reached'
  | 'Attempts limit reached'
  | 'User stop'
  | 'Interrupted by reload'

export interface VanityPatternInput {
  id: string; mode?: VanityPatternMode; prefix: string; suffix: string; length?: number; freeChars?: boolean; caseSensitive?: boolean; label?: string
  charCounts?: VanityCharCountTarget[]; charCountComparator?: VanityCharCountComparator
  palindromeLengthMode?: VanityPalindromeLengthMode
}

export interface CompiledVanityPattern {
  id: string; mode: VanityPatternMode; label: string; customLabel?: string; cleanPrefix: string; cleanSuffix: string
  length: number; freeChars: boolean; caseSensitive: boolean; alphaCount: number; effectiveHexChars: number; probability: number; oddsOneIn: number
  charCounts?: VanityCharCountTarget[]; charCountComparator?: VanityCharCountComparator
  palindromeLengthMode?: VanityPalindromeLengthMode; warning?: string | null
}

export interface VanityPatternCounter { tested: number; hits: number }
export type VanityPerPatternCounters = Record<string, VanityPatternCounter>

export interface VanityPatternMatchResult {
  label: string; customLabel?: string; matchedPatternIds: string[]; matchedLabels: string[]; matchedCustomLabels?: string[]; highlightRanges: Array<[number, number]>
}

export interface VanitySearchConfigValidation {
  valid: boolean; compiledPatterns: CompiledVanityPattern[]; combinedProbability: number
  combinedExpectedAttempts: number; maxHexChars: number; exceedsWarningThreshold: boolean
  nearImpossibleWarnings?: string[]; error: string | null
}

const stripHexKeepCase = (val: string): string => {
  const t = val.trim()
  return t.startsWith('0x') || t.startsWith('0X') ? t.slice(2) : t
}

const countAlpha = (s: string): number => (s.match(/[a-fA-F]/g) || []).length

export const formatDurationEta = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '< 0.1s'
  if (seconds < 1) return `${Math.max(0.1, seconds).toFixed(1)}s`
  if (seconds < 60) return `~${Math.ceil(seconds)}s`
  if (seconds < 3600) return `~${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
  if (seconds < 86400) return `~${(seconds / 3600).toFixed(1)} hrs`
  if (seconds < 86400 * 365 * 100) return `~${(seconds / 86400).toFixed(1)} days`
  return '> 100 yrs'
}

export const formatProbabilityReadout = (attempts: number, expectedAttempts: number): { text: string; barPct: number } => {
  if (attempts <= 0 || expectedAttempts <= 0) return { text: '0.000%', barPct: 0 }
  const prob = 1 - Math.exp(-attempts / expectedAttempts)
  const pct = prob * 100
  const barPct = Math.min(100, Math.max(0, pct))
  if (pct <= 0) return { text: '0.000%', barPct: 0 }
  if (pct < 0.001) return { text: `${pct.toExponential(3)}%`, barPct }
  return { text: `${Math.min(99.999, pct).toFixed(3)}%`, barPct }
}

export const compileVanityConfig = (params: {
  patterns: VanityPatternInput[]
  defaultMode?: VanityPatternMode
}): VanitySearchConfigValidation => {
  const { patterns, defaultMode = 'prefix' } = params
  if (patterns.length > MAX_VANITY_PATTERNS) {
    return {
      valid: false, compiledPatterns: [], combinedProbability: 0, combinedExpectedAttempts: 1,
      maxHexChars: 0, exceedsWarningThreshold: false, error: `Maximum of ${MAX_VANITY_PATTERNS} patterns allowed.`,
    }
  }
  const compiled: CompiledVanityPattern[] = []
  const nearImpossibleWarnings: string[] = []
  let maxHexChars = 0

  for (let i = 0; i < patterns.length; i += 1) {
    const pat = patterns[i]
    const mode: VanityPatternMode = pat.mode ?? defaultMode
    const caseSensitive = Boolean(pat.caseSensitive)
    const freeChars = Boolean(pat.freeChars)
    const customLabel = typeof pat.label === 'string' && pat.label.trim() ? pat.label.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : undefined

    if (mode === 'char-count') {
      const comparator: VanityCharCountComparator = pat.charCountComparator === 'exact' ? 'exact' : 'at-least'
      const rawTargets = Array.isArray(pat.charCounts) && pat.charCounts.length > 0
        ? pat.charCounts
        : parseCharCountSpec(pat.prefix, undefined, caseSensitive)
      const val = validateCharCountTargets(rawTargets, comparator, caseSensitive)
      if (!val.valid) {
        return {
          valid: false, compiledPatterns: [], combinedProbability: 0, combinedExpectedAttempts: 0,
          maxHexChars: 0, exceedsWarningThreshold: false, error: `Pattern #${i + 1}: ${val.error ?? 'Invalid character count rule.'}`,
        }
      }
      if (val.warning) nearImpossibleWarnings.push(`Pattern #${i + 1}: ${val.warning}`)
      if (val.effectiveHexChars > maxHexChars) maxHexChars = val.effectiveHexChars
      const specText = rawTargets.map((t) => `${comparator === 'exact' ? '=' : '≥'}${t.count}×'${t.char}'`).join(' & ')
      compiled.push({
        id: pat.id || `pat-${i}`, mode, label: `Char count (${specText})`, ...(customLabel ? { customLabel } : {}),
        cleanPrefix: serializeCharCountSpec(rawTargets), cleanSuffix: '', length: val.totalRequestedPositions,
        freeChars: false, caseSensitive, alphaCount: rawTargets.reduce((acc, t) => acc + (/[a-fA-F]/.test(t.char) ? t.count : 0), 0),
        effectiveHexChars: val.effectiveHexChars, probability: val.probability, oddsOneIn: val.oddsOneIn,
        charCounts: rawTargets, charCountComparator: comparator, warning: val.warning,
      })
      continue
    }

    if (mode === 'palindrome-anywhere') {
      const rawPin = stripHexKeepCase(pat.prefix || '')
      if (rawPin && !/^[0-9a-fA-F]+$/.test(rawPin)) {
        return {
          valid: false, compiledPatterns: [], combinedProbability: 0, combinedExpectedAttempts: 0,
          maxHexChars: 0, exceedsWarningThreshold: false, error: `Pattern #${i + 1} (Palindrome) contains invalid character(s) outside 0–9, a–f.`,
        }
      }
      const lengthMode: VanityPalindromeLengthMode = pat.palindromeLengthMode === 'min' ? 'min' : 'exact'
      const pVal = validatePalindromeOddLength(pat.length ?? DEFAULT_PALINDROME_ODD_LENGTH)
      if (!pVal.valid) {
        return {
          valid: false, compiledPatterns: [], combinedProbability: 0, combinedExpectedAttempts: 0,
          maxHexChars: 0, exceedsWarningThreshold: false, error: `Pattern #${i + 1}: ${pVal.error ?? 'Invalid palindrome length.'}`,
        }
      }
      if (pVal.warning) nearImpossibleWarnings.push(`Pattern #${i + 1}: ${pVal.warning}`)
      const oddLen = pVal.oddLength
      const prob = computePalindromeAnywhereProbability(oddLen, caseSensitive)
      const effHex = Number((Math.log(1 / prob) / Math.log(16)).toFixed(2))
      if (effHex > maxHexChars) maxHexChars = effHex
      compiled.push({
        id: pat.id || `pat-${i}`, mode,
        label: `Palindrome (${lengthMode === 'min' ? `≥${oddLen}` : `${oddLen}`} chars anywhere${caseSensitive ? ', EIP-55' : ''})`,
        ...(customLabel ? { customLabel } : {}),
        cleanPrefix: String(oddLen), cleanSuffix: '', length: oddLen,
        freeChars: true, caseSensitive, alphaCount: 0, effectiveHexChars: effHex,
        probability: prob, oddsOneIn: Math.max(1, Math.round(1 / prob)),
        palindromeLengthMode: lengthMode, warning: pVal.warning,
      })
      continue
    }

    const rawP = stripHexKeepCase(pat.prefix)
    const rawS = stripHexKeepCase(pat.suffix)
    if (!/^[0-9a-fA-F]*$/.test(rawP) || !/^[0-9a-fA-F]*$/.test(rawS)) {
      return {
        valid: false, compiledPatterns: [], combinedProbability: 0, combinedExpectedAttempts: 0,
        maxHexChars: 0, exceedsWarningThreshold: false, error: `Pattern #${i + 1} may only contain hex characters (0-9, a-f). Odds calculation halted.`,
      }
    }
    const p = caseSensitive ? rawP : rawP.toLowerCase()
    const s = caseSensitive ? rawS : rawS.toLowerCase()
    const repLen = Math.max(4, Math.min(8, Math.floor(pat.length || 4)))
    const endLen = Math.max(1, Math.min(8, Math.floor(pat.length || 4)))

    let prob = 0, effHex = 0, alpha = 0, label = '', cleanP = p, cleanS = s, len = repLen
    if (mode === 'prefix') {
      if (!p) continue
      alpha = caseSensitive ? countAlpha(p) : 0
      effHex = p.length + alpha * 0.25
      prob = Math.pow(16, -p.length) * Math.pow(2, -alpha)
      label = `Prefix 0x${p}${caseSensitive && alpha ? ' (EIP-55)' : ''}`
    } else if (mode === 'suffix') {
      const tok = s || p
      if (!tok) continue
      cleanS = tok; cleanP = ''
      alpha = caseSensitive ? countAlpha(tok) : 0
      effHex = tok.length + alpha * 0.25
      prob = Math.pow(16, -tok.length) * Math.pow(2, -alpha)
      label = `Suffix …${tok}${caseSensitive && alpha ? ' (EIP-55)' : ''}`
    } else if (mode === 'both') {
      if (!p || !s) continue
      alpha = caseSensitive ? countAlpha(p) + countAlpha(s) : 0
      effHex = p.length + s.length + alpha * 0.25
      prob = Math.pow(16, -(p.length + s.length)) * Math.pow(2, -alpha)
      label = `Both 0x${p}…${s}${caseSensitive && alpha ? ' (EIP-55)' : ''}`
    } else if (mode === 'contains') {
      const tok = p || s
      if (!tok) continue
      cleanP = tok; cleanS = ''
      alpha = caseSensitive ? countAlpha(tok) : 0
      effHex = tok.length + alpha * 0.25
      prob = Math.min(1, Math.max(1, 40 - tok.length + 1) * Math.pow(16, -tok.length) * Math.pow(2, -alpha))
      label = `Contains "${tok}"${caseSensitive && alpha ? ' (EIP-55)' : ''}`
    } else if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
      const fixedCh = !freeChars && p.length > 0 ? p[0] : ''
      cleanP = fixedCh
      alpha = caseSensitive && fixedCh && /[a-fA-F]/.test(fixedCh) ? repLen : 0
      const baseHex = fixedCh ? repLen : repLen - 1
      effHex = baseHex + alpha * 0.25
      const windows = mode === 'repeat-anywhere' ? 40 - repLen + 1 : 1
      prob = Math.min(1, windows * Math.pow(16, -baseHex) * Math.pow(2, -alpha))
      label = `Repeat ${repLen}× ${fixedCh ? `'${fixedCh}'` : 'any'} (${mode === 'repeat-start' ? 'start' : 'anywhere'})`
    } else if (mode === 'mirror' || mode === 'same-ends') {
      len = endLen
      if (freeChars) {
        effHex = endLen; prob = Math.pow(16, -endLen)
        label = `${mode === 'mirror' ? 'Mirror' : 'Same ends'} (free ${endLen} chars)`
      } else {
        if (!p) continue
        cleanS = mode === 'mirror' ? p.split('').reverse().join('') : p
        alpha = caseSensitive ? countAlpha(p) * 2 : 0
        effHex = p.length * 2 + alpha * 0.25
        prob = Math.pow(16, -(p.length * 2)) * Math.pow(2, -alpha)
        label = `${mode === 'mirror' ? 'Mirror' : 'Same ends'} 0x${p}…${cleanS}${caseSensitive && alpha ? ' (EIP-55)' : ''}`
      }
    }
    if (effHex > maxHexChars) maxHexChars = effHex
    compiled.push({
      id: pat.id || `pat-${i}`, mode, label, ...(customLabel ? { customLabel } : {}),
      cleanPrefix: cleanP, cleanSuffix: cleanS, length: len,
      freeChars, caseSensitive, alphaCount: alpha, effectiveHexChars: effHex,
      probability: prob, oddsOneIn: Math.max(1, Math.round(1 / prob)),
    })
  }
  if (compiled.length === 0) {
    return {
      valid: false, compiledPatterns: [], combinedProbability: 0, combinedExpectedAttempts: 0,
      maxHexChars: 0, exceedsWarningThreshold: false, error: 'Configure at least 1 valid pattern.',
    }
  }
  const sumProb = Math.min(1, compiled.reduce((acc, c) => acc + c.probability, 0))
  return {
    valid: true, compiledPatterns: compiled, combinedProbability: sumProb,
    combinedExpectedAttempts: Math.max(1, Math.round(1 / sumProb)),
    maxHexChars, exceedsWarningThreshold: maxHexChars > WARN_VANITY_HEX_LENGTH || nearImpossibleWarnings.length > 0,
    ...(nearImpossibleWarnings.length > 0 ? { nearImpossibleWarnings } : {}),
    error: null,
  }
}

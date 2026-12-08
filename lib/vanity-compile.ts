// lib/vanity-compile.ts — Pattern validation, difficulty thresholds, 2^160 address-space count, and composite probability compiler for all vanity modes
import { computeEvmAddressSpaceCount } from '@/lib/vanity-address-space'
import {
  parseCharCountSpec,
  serializeCharCountSpec,
  validateCharCountTargets,
  type VanityCharCountComparator,
} from '@/lib/vanity-char-count'
import {
  parseFixedPositionsSpec,
  serializeFixedPositionsSpec,
  validateFixedPositions,
} from '@/lib/vanity-fixed-positions'
import {
  resolveMultiAndParts,
  validateMultiSubstrings,
} from '@/lib/vanity-multi-and'
import {
  computePalindromeAnywhereProbability,
  DEFAULT_PALINDROME_ODD_LENGTH,
  validatePalindromeOddLength,
  type VanityPalindromeLengthMode,
} from '@/lib/vanity-palindrome'
import {
  MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, resolvePatternSource, WARN_VANITY_HEX_LENGTH,
  type CompiledVanityPattern, type VanityPatternInput, type VanityPatternMode,
  type VanitySearchConfigValidation, type VanityTargetGroup,
} from '@/lib/vanity-rules'
import { compileTargetGroups } from '@/lib/vanity-target-groups'

const stripHexKeepCase = (val: string): string => {
  const t = val.trim()
  return t.startsWith('0x') || t.startsWith('0X') ? t.slice(2) : t
}

const countAlpha = (s: string): number => (s.match(/[a-fA-F]/g) || []).length

export const compileVanityConfig = (params: {
  patterns: VanityPatternInput[]; defaultMode?: VanityPatternMode; targetGroups?: readonly VanityTargetGroup[]
}): VanitySearchConfigValidation => {
  const { patterns, defaultMode = 'prefix', targetGroups } = params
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
    if (pat.disabled) continue
    const mode: VanityPatternMode = pat.mode ?? defaultMode
    const caseSensitive = Boolean(pat.caseSensitive)
    const freeChars = Boolean(pat.freeChars)
    const targetMatches = typeof pat.targetMatches === 'number' && pat.targetMatches > 0 ? pat.targetMatches : undefined
    const customLabel = typeof pat.label === 'string' && pat.label.trim() ? pat.label.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : undefined
    const srcMeta = {
      source: pat.source ?? resolvePatternSource(pat),
      ...(pat.sourceAddress ? { sourceAddress: pat.sourceAddress } : {}),
      ...(pat.patternKind ? { patternKind: pat.patternKind } : {}),
      ...(pat.batchTag ? { batchTag: pat.batchTag } : {}),
      ...(pat.targetGroupId ? { targetGroupId: pat.targetGroupId } : {}),
      ...(pat.targetGroupLabel ? { targetGroupLabel: pat.targetGroupLabel } : {}),
    }

    if (mode === 'fixed-positions') {
      const posMap = pat.fixedPositions ?? parseFixedPositionsSpec(pat.prefix)
      const val = validateFixedPositions(posMap, caseSensitive)
      if (!val.valid) {
        return {
          valid: false, compiledPatterns: [], combinedProbability: 0, combinedExpectedAttempts: 0,
          maxHexChars: 0, exceedsWarningThreshold: false, error: `Pattern #${i + 1} (Fixed positions): ${val.error ?? 'Invalid fixed positions.'}`,
        }
      }
      if (val.warning) nearImpossibleWarnings.push(`Pattern #${i + 1}: ${val.warning}`)
      if (val.effectiveHexChars > maxHexChars) maxHexChars = val.effectiveHexChars
      const summary = Object.entries(val.positions).slice(0, 4).map(([k, v]) => `[${k}]=${v}`).join(' ')
      compiled.push({
        id: pat.id || `pat-${i}`, mode,
        label: `Fixed Positions (${val.count} slot${val.count > 1 ? 's' : ''}: ${summary}${val.count > 4 ? '…' : ''})`,
        ...(customLabel ? { customLabel } : {}),
        cleanPrefix: serializeFixedPositionsSpec(val.positions), cleanSuffix: '', length: val.count,
        freeChars: false, caseSensitive, alphaCount: val.alphaCount, effectiveHexChars: val.effectiveHexChars,
        probability: val.probability, oddsOneIn: val.oddsOneIn,
        matchingSpaceCount: computeEvmAddressSpaceCount({ probability: val.probability, oddsOneIn: val.oddsOneIn }),
        fixedPositions: val.positions, ...(targetMatches ? { targetMatches } : {}), warning: val.warning, ...srcMeta,
      })
      continue
    }

    if (mode === 'multi-substring-and') {
      const parts = resolveMultiAndParts(pat)
      const effectiveCs = parts.encoding === 'base58' ? pat.caseSensitive !== false : caseSensitive
      const val = validateMultiSubstrings(parts.substrings, effectiveCs, { prefix: parts.cleanPrefix, suffix: parts.cleanSuffix, encoding: parts.encoding })
      if (!val.valid) {
        return {
          valid: false, compiledPatterns: [], combinedProbability: 0, combinedExpectedAttempts: 0,
          maxHexChars: 0, exceedsWarningThreshold: false, error: `Pattern #${i + 1} (Multi-substring AND): ${val.error ?? 'Invalid multi-substring specification.'}`,
        }
      }
      if (val.warning) nearImpossibleWarnings.push(`Pattern #${i + 1}: ${val.warning}`)
      if (Math.max(val.effectiveHexChars, val.totalLen) > maxHexChars) maxHexChars = Math.max(val.effectiveHexChars, val.totalLen)
      const summaryTokens = [val.cleanPrefix ? `${val.encoding === 'base58' ? '' : '0x'}${val.cleanPrefix}…` : '', val.substrings.join(' & '), val.cleanSuffix ? `…${val.cleanSuffix}` : ''].filter(Boolean).join(' + ')
      compiled.push({
        id: pat.id || `pat-${i}`, mode, encoding: val.encoding,
        label: `Multi-AND (${val.encoding === 'base58' ? 'B58: ' : ''}${summaryTokens})`,
        ...(customLabel ? { customLabel } : {}),
        cleanPrefix: val.cleanPrefix, cleanSuffix: val.cleanSuffix, length: val.totalLen,
        freeChars: false, caseSensitive: effectiveCs, alphaCount: val.alphaCount, effectiveHexChars: val.effectiveHexChars,
        probability: val.probability, oddsOneIn: val.oddsOneIn,
        matchingSpaceCount: computeEvmAddressSpaceCount({ probability: val.probability, oddsOneIn: val.oddsOneIn }),
        substrings: val.substrings, ...(targetMatches ? { targetMatches } : {}), warning: val.warning, ...srcMeta,
      })
      continue
    }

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
        matchingSpaceCount: computeEvmAddressSpaceCount({ probability: val.probability, oddsOneIn: val.oddsOneIn }),
        charCounts: rawTargets, charCountComparator: comparator, ...(targetMatches ? { targetMatches } : {}), warning: val.warning, ...srcMeta,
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
      const oddsOneIn = Math.max(1, Math.round(1 / prob))
      if (effHex > maxHexChars) maxHexChars = effHex
      compiled.push({
        id: pat.id || `pat-${i}`, mode,
        label: `Palindrome (${lengthMode === 'min' ? `≥${oddLen}` : `${oddLen}`} chars anywhere${caseSensitive ? ', EIP-55' : ''})`,
        ...(customLabel ? { customLabel } : {}),
        cleanPrefix: String(oddLen), cleanSuffix: '', length: oddLen,
        freeChars: true, caseSensitive, alphaCount: 0, effectiveHexChars: effHex,
        probability: prob, oddsOneIn,
        matchingSpaceCount: computeEvmAddressSpaceCount({ probability: prob, oddsOneIn }),
        palindromeLengthMode: lengthMode, ...(targetMatches ? { targetMatches } : {}), warning: pVal.warning, ...srcMeta,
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
      len = p.length; alpha = caseSensitive ? countAlpha(p) : 0; effHex = p.length + alpha * 0.25
      prob = Math.pow(16, -p.length) * Math.pow(2, -alpha); label = `Prefix 0x${p}${caseSensitive && alpha ? ' (EIP-55)' : ''}`
    } else if (mode === 'suffix') {
      const tok = s || p
      if (!tok) continue
      cleanS = tok; cleanP = ''; len = tok.length; alpha = caseSensitive ? countAlpha(tok) : 0; effHex = tok.length + alpha * 0.25
      prob = Math.pow(16, -tok.length) * Math.pow(2, -alpha); label = `Suffix …${tok}${caseSensitive && alpha ? ' (EIP-55)' : ''}`
    } else if (mode === 'both') {
      if (!p || !s) continue
      len = p.length + s.length; alpha = caseSensitive ? countAlpha(p) + countAlpha(s) : 0; effHex = len + alpha * 0.25
      prob = Math.pow(16, -len) * Math.pow(2, -alpha); label = `Both 0x${p}…${s}${caseSensitive && alpha ? ' (EIP-55)' : ''}`
    } else if (mode === 'contains') {
      const tok = p || s
      if (!tok) continue
      cleanP = tok; cleanS = ''; len = tok.length; alpha = caseSensitive ? countAlpha(tok) : 0; effHex = tok.length + alpha * 0.25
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
        alpha = caseSensitive ? countAlpha(p) * 2 : 0; effHex = p.length * 2 + alpha * 0.25
        prob = Math.pow(16, -(p.length * 2)) * Math.pow(2, -alpha)
        label = `${mode === 'mirror' ? 'Mirror' : 'Same ends'} 0x${p}…${cleanS}${caseSensitive && alpha ? ' (EIP-55)' : ''}`
      }
    }
    if (Math.max(effHex, len) > maxHexChars) maxHexChars = Math.max(effHex, len)
    const oddsOneIn = Math.max(1, Math.round(1 / prob))
    compiled.push({
      id: pat.id || `pat-${i}`, mode, label, ...(customLabel ? { customLabel } : {}),
      cleanPrefix: cleanP, cleanSuffix: cleanS, length: len,
      freeChars, caseSensitive, alphaCount: alpha, effectiveHexChars: effHex,
      probability: prob, oddsOneIn,
      matchingSpaceCount: computeEvmAddressSpaceCount({ probability: prob, oddsOneIn }),
      ...(targetMatches ? { targetMatches } : {}), ...srcMeta,
    })
  }

  if (compiled.length === 0) {
    const allDisabled = patterns.length > 0 && patterns.every((p) => Boolean(p.disabled))
    return {
      valid: false, compiledPatterns: [], combinedProbability: 0, combinedExpectedAttempts: 0, maxHexChars: 0,
      exceedsWarningThreshold: false, error: allDisabled ? 'Enable at least 1 pattern row to start.' : 'Configure at least 1 valid pattern.',
    }
  }
  const groupRes = compileTargetGroups(compiled, targetGroups)
  const effectiveMaxHex = Math.max(maxHexChars, groupRes.maxGroupHexChars)
  const allWarnings = [...nearImpossibleWarnings, ...groupRes.warnings]
  if (groupRes.conflictError) {
    return {
      valid: false, compiledPatterns: groupRes.compiledPatterns, combinedProbability: 0, combinedExpectedAttempts: 0,
      maxHexChars: effectiveMaxHex, exceedsWarningThreshold: true, targetGroupSummaries: groupRes.summaries, error: groupRes.conflictError,
    }
  }
  const sumProb = groupRes.summaries.length > 0 ? groupRes.combinedProbability : Math.min(1, compiled.reduce((acc, c) => acc + c.probability, 0))
  const combinedExpectedAttempts = Math.max(1, Math.round(1 / Math.max(1e-30, sumProb)))
  return {
    valid: true, compiledPatterns: groupRes.compiledPatterns, combinedProbability: sumProb, combinedExpectedAttempts,
    combinedSpaceCount: computeEvmAddressSpaceCount({ probability: sumProb, oddsOneIn: combinedExpectedAttempts }),
    maxHexChars: effectiveMaxHex, exceedsWarningThreshold: effectiveMaxHex > WARN_VANITY_HEX_LENGTH || allWarnings.length > 0,
    ...(allWarnings.length > 0 ? { nearImpossibleWarnings: allWarnings } : {}),
    ...(groupRes.summaries.length > 0 ? { targetGroupSummaries: groupRes.summaries } : {}), error: null,
  }
}

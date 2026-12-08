// lib/vanity-pattern-row-validate.ts — Pure per-row empty detection and strict validation across all Vanity pattern modes
import { parseCharCountSpec, validateCharCountTargets, type VanityCharCountComparator } from '@/lib/vanity-char-count'
import { parseFixedPositionsSpec, validateFixedPositions } from '@/lib/vanity-fixed-positions'
import { validateStrictHexInput } from '@/lib/vanity-hex-words'
import { resolveMultiAndParts, validateMultiSubstrings } from '@/lib/vanity-multi-and'
import { DEFAULT_PALINDROME_ODD_LENGTH, validatePalindromeOddLength } from '@/lib/vanity-palindrome'
import { MAX_VANITY_HEX_LENGTH, type VanityPatternInput, type VanityPatternMode } from '@/lib/vanity-rules'

const strip0x = (raw: string): string => raw.trim().replace(/^0x/i, '')

export const isPatternRowEmpty = (pattern: VanityPatternInput): boolean => {
  const mode: VanityPatternMode = pattern.mode ?? 'prefix'
  if (mode === 'palindrome-anywhere') return false
  if (mode === 'fixed-positions') {
    const posMap = pattern.fixedPositions ?? parseFixedPositionsSpec(pattern.prefix)
    return Object.keys(posMap).length === 0
  }
  if (mode === 'multi-substring-and') {
    const parts = resolveMultiAndParts(pattern)
    return !parts.cleanPrefix && !parts.cleanSuffix && parts.substrings.length === 0
  }
  if (mode === 'char-count') {
    const targets = Array.isArray(pattern.charCounts) && pattern.charCounts.length > 0
      ? pattern.charCounts
      : parseCharCountSpec(pattern.prefix, undefined, Boolean(pattern.caseSensitive))
    return targets.length === 0
  }
  const cleanP = strip0x(pattern.prefix)
  const cleanS = strip0x(pattern.suffix)
  if (mode === 'both') return cleanP.length === 0 || cleanS.length === 0
  if (mode === 'suffix' || mode === 'contains') return cleanP.length === 0 && cleanS.length === 0
  if (mode === 'mirror' || mode === 'same-ends' || mode === 'repeat-start' || mode === 'repeat-anywhere') {
    return !pattern.freeChars && cleanP.length === 0
  }
  return cleanP.length === 0
}

export const getPatternRowError = (pattern: VanityPatternInput, index: number): string | null => {
  const mode: VanityPatternMode = pattern.mode ?? 'prefix'
  const cs = Boolean(pattern.caseSensitive)
  if (mode === 'fixed-positions') {
    const res = validateFixedPositions(pattern.fixedPositions ?? parseFixedPositionsSpec(pattern.prefix), cs)
    return res.valid ? null : `Pattern #${index + 1} (Fixed positions): ${res.error ?? 'Invalid fixed positions.'}`
  }
  if (mode === 'multi-substring-and') {
    const parts = resolveMultiAndParts(pattern)
    const effectiveCs = parts.encoding === 'base58' ? pattern.caseSensitive !== false : cs
    const res = validateMultiSubstrings(parts.substrings, effectiveCs, { prefix: parts.cleanPrefix, suffix: parts.cleanSuffix, encoding: parts.encoding })
    return res.valid ? null : `Pattern #${index + 1} (Multi-substring AND): ${res.error ?? 'Invalid substrings.'}`
  }
  if (mode === 'char-count') {
    const cmp: VanityCharCountComparator = pattern.charCountComparator === 'exact' ? 'exact' : 'at-least'
    const targets = Array.isArray(pattern.charCounts) && pattern.charCounts.length > 0
      ? pattern.charCounts
      : parseCharCountSpec(pattern.prefix, undefined, cs)
    const res = validateCharCountTargets(targets, cmp, cs)
    return res.valid ? null : `Pattern #${index + 1}: ${res.error ?? 'Invalid character count rule.'}`
  }
  if (mode === 'palindrome-anywhere') {
    const rawPin = strip0x(pattern.prefix || '')
    if (rawPin && !/^[0-9a-fA-F]+$/.test(rawPin)) {
      return `Pattern #${index + 1} (Palindrome) contains invalid character(s) outside 0-9, a-f.`
    }
    const res = validatePalindromeOddLength(pattern.length ?? DEFAULT_PALINDROME_ODD_LENGTH)
    return res.valid ? null : `Pattern #${index + 1}: ${res.error ?? 'Invalid palindrome length.'}`
  }
  const isRepeat = mode === 'repeat-start' || mode === 'repeat-anywhere'
  const isMirrorOrSame = mode === 'mirror' || mode === 'same-ends'
  const pMax = isRepeat ? 1 : isMirrorOrSame ? 8 : MAX_VANITY_HEX_LENGTH
  const pCheck = validateStrictHexInput(pattern.prefix, { maxLength: pMax, fieldName: `Pattern #${index + 1} prefix` })
  if (pCheck.error) return pCheck.error
  if (mode === 'suffix' || mode === 'both') {
    const sCheck = validateStrictHexInput(pattern.suffix, {
      maxLength: MAX_VANITY_HEX_LENGTH,
      fieldName: `Pattern #${index + 1} suffix`,
    })
    if (sCheck.error) return sCheck.error
  }
  return null
}

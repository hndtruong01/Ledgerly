// lib/vanity-multi-and.ts — Multi-substring AND mode (optional prefix + suffix + AND substrings) with EVM case and Base58 rules
import { findInvalidBase58Chars } from '@/lib/vanity-base58'
import type { VanityMultiAndEncoding } from '@/lib/vanity-rules'

export interface MultiSubstringAndValidation {
  valid: boolean; encoding: VanityMultiAndEncoding; cleanPrefix: string; cleanSuffix: string; substrings: string[]
  totalLen: number; alphaCount: number; effectiveHexChars: number; probability: number; oddsOneIn: number
  error: string | null; warning: string | null
}

const strip0xForEncoding = (s: string, encoding: VanityMultiAndEncoding): string =>
  encoding === 'base58' ? s.trim() : s.trim().replace(/^0x/i, '')

export const parseMultiSubstrings = (input: string | string[] | undefined, encoding: VanityMultiAndEncoding = 'evm'): string[] => {
  if (!input) return []
  if (Array.isArray(input)) return input.map((s) => strip0xForEncoding(s, encoding)).filter(Boolean)
  return input.split(/[,+&;\s]+/).map((s) => strip0xForEncoding(s, encoding)).filter(Boolean)
}

export const serializeMultiSubstrings = (substrings: string[]): string => substrings.join('+')

export const resolveMultiAndParts = (pat: {
  prefix?: string; suffix?: string; substrings?: string[]; encoding?: VanityMultiAndEncoding
}): { encoding: VanityMultiAndEncoding; cleanPrefix: string; cleanSuffix: string; substrings: string[] } => {
  const encoding: VanityMultiAndEncoding = pat.encoding === 'base58' ? 'base58' : 'evm'
  const rawPrefix = strip0xForEncoding(pat.prefix ?? '', encoding)
  const cleanSuffix = strip0xForEncoding(pat.suffix ?? '', encoding)
  if (Array.isArray(pat.substrings) && pat.substrings.length > 0) {
    const substrings = pat.substrings.map((s) => strip0xForEncoding(s, encoding)).filter(Boolean)
    const legacySerialized = serializeMultiSubstrings(substrings).toLowerCase()
    const isLegacyPrefix = rawPrefix.toLowerCase() === legacySerialized && (substrings.length >= 2 || rawPrefix.includes('+'))
    return { encoding, cleanPrefix: isLegacyPrefix ? '' : rawPrefix, cleanSuffix, substrings }
  }
  const hasDelimiter = /[,+&;\s]/.test(rawPrefix)
  if (!rawPrefix) return { encoding, cleanPrefix: '', cleanSuffix, substrings: [] }
  if (!hasDelimiter && cleanSuffix) return { encoding, cleanPrefix: rawPrefix, cleanSuffix, substrings: [] }
  return { encoding, cleanPrefix: '', cleanSuffix, substrings: parseMultiSubstrings(rawPrefix, encoding) }
}

const factorial = (n: number): number => { let res = 1; for (let i = 2; i <= n; i += 1) res *= i; return res }
const nChooseK = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0
  if (k === 0 || k === n) return 1
  let c = 1; for (let i = 1; i <= k; i += 1) c = (c * (n - (k - i))) / i
  return c
}

export const computeMultiSubstringAndProbability = (
  substrings: string[], caseSensitive: boolean = false,
  options?: { prefixLen?: number; suffixLen?: number; encoding?: VanityMultiAndEncoding; cleanPrefix?: string; cleanSuffix?: string }
): { probability: number; oddsOneIn: number; effectiveHexChars: number } => {
  const encoding = options?.encoding === 'base58' ? 'base58' : 'evm'
  const pLen = options?.prefixLen ?? options?.cleanPrefix?.length ?? 0
  const sLen = options?.suffixLen ?? options?.cleanSuffix?.length ?? 0
  const subTotal = substrings.reduce((sum, s) => sum + s.length, 0)
  const totalLen = pLen + sLen + subTotal
  if (totalLen === 0) return { probability: 0, oddsOneIn: 0, effectiveHexChars: 0 }
  const maxSlots = encoding === 'base58' ? 44 : 40
  if (totalLen > maxSlots) return { probability: 0, oddsOneIn: Number.POSITIVE_INFINITY, effectiveHexChars: maxSlots }

  let alphaCount = 0
  if (encoding === 'evm' && caseSensitive) {
    for (const part of [options?.cleanPrefix ?? '', options?.cleanSuffix ?? '', ...substrings]) {
      for (let i = 0; i < part.length; i += 1) if (/[a-fA-F]/.test(part[i])) alphaCount += 1
    }
  }
  const base = encoding === 'base58' ? (caseSensitive ? 58 : 34) : 16
  const fixedProb = Math.pow(base, -(pLen + sLen))
  const k = substrings.length
  const freeSlots = Math.max(0, maxSlots - totalLen)
  const ways = k > 0 ? factorial(k) * nChooseK(freeSlots + k, k) : 1
  const subProb = ways * Math.pow(base, -subTotal)
  const prob = Math.min(1, Math.max(1e-18, fixedProb * subProb * Math.pow(2, -alphaCount)))
  const oddsOneIn = Math.max(1, Math.round(1 / prob))
  const effHex = Number((Math.log(1 / prob) / Math.log(16)).toFixed(2))
  return { probability: prob, oddsOneIn, effectiveHexChars: effHex }
}

export const validateMultiSubstrings = (
  input: string | string[], caseSensitive: boolean = false,
  options?: { prefix?: string; suffix?: string; encoding?: VanityMultiAndEncoding }
): MultiSubstringAndValidation => {
  const encoding: VanityMultiAndEncoding = options?.encoding === 'base58' ? 'base58' : 'evm'
  const effectiveCs = encoding === 'base58' ? caseSensitive !== false : caseSensitive
  const rawSubs = parseMultiSubstrings(input, encoding)
  const rawPrefix = strip0xForEncoding(options?.prefix ?? '', encoding)
  const rawSuffix = strip0xForEncoding(options?.suffix ?? '', encoding)
  const hasAnchor = rawPrefix.length > 0 || rawSuffix.length > 0
  const fail = (error: string): MultiSubstringAndValidation => ({
    valid: false, encoding, cleanPrefix: '', cleanSuffix: '', substrings: [],
    totalLen: 0, alphaCount: 0, effectiveHexChars: 0, probability: 0, oddsOneIn: 0, error, warning: null,
  })

  if (rawSubs.length === 0) return fail('Multi-AND requires at least 1 AND substring (or 2+ without prefix/suffix).')
  if (!hasAnchor && rawSubs.length < 2) return fail('Multi-substring AND requires at least 2 substrings (or add a prefix/suffix).')

  const validateToken = (tok: string, label: string): string | null => {
    if (encoding === 'base58') {
      const bad = findInvalidBase58Chars(tok)
      if (bad.length > 0) return `${label} "${tok}" contains invalid Base58 char(s) (${bad.join(', ')}; excludes 0, O, I, l).`
      return null
    }
    return /^[0-9a-fA-F]+$/.test(tok) ? null : `${label} "${tok}" contains non-hex characters outside 0–9, a–f.`
  }

  if (rawPrefix) { const e = validateToken(rawPrefix, 'Prefix'); if (e) return fail(e) }
  if (rawSuffix) { const e = validateToken(rawSuffix, 'Suffix'); if (e) return fail(e) }
  const fold = (s: string): string => (effectiveCs ? s : s.toLowerCase())
  const cleanPrefix = fold(rawPrefix), cleanSuffix = fold(rawSuffix), cleanList: string[] = []
  let totalLen = cleanPrefix.length + cleanSuffix.length, alphaCount = 0

  for (let i = 0; i < rawSubs.length; i += 1) {
    const e = validateToken(rawSubs[i], `Substring #${i + 1}`)
    if (e) return fail(e)
    const sub = fold(rawSubs[i])
    cleanList.push(sub); totalLen += sub.length
  }
  if (encoding === 'evm' && effectiveCs) {
    for (const part of [cleanPrefix, cleanSuffix, ...cleanList]) {
      for (let i = 0; i < part.length; i += 1) if (/[a-fA-F]/.test(part[i])) alphaCount += 1
    }
  }
  const maxLen = encoding === 'base58' ? 44 : 40
  if (totalLen > maxLen) return fail(`Total combined Multi-AND length (${totalLen}) exceeds ${maxLen} chars.`)

  const { probability, oddsOneIn, effectiveHexChars } = computeMultiSubstringAndProbability(cleanList, effectiveCs, {
    prefixLen: cleanPrefix.length, suffixLen: cleanSuffix.length, encoding, cleanPrefix, cleanSuffix,
  })
  const warning = effectiveHexChars >= 8
    ? `Multi-AND (${[cleanPrefix ? `${cleanPrefix}*` : '', ...cleanList, cleanSuffix ? `*${cleanSuffix}` : ''].filter(Boolean).join(' & ')}) has high difficulty (1 in ${oddsOneIn.toLocaleString()}).`
    : null
  return { valid: true, encoding, cleanPrefix, cleanSuffix, substrings: cleanList, totalLen, alphaCount, effectiveHexChars, probability, oddsOneIn, error: null, warning }
}

export const checkMultiSubstringAndMatch = (
  addressOrBody: string, substrings: string[], caseSensitive: boolean = false,
  options?: { prefix?: string; suffix?: string; encoding?: VanityMultiAndEncoding }
): { matches: boolean; highlightRanges: Array<[number, number]> } => {
  const encoding: VanityMultiAndEncoding = options?.encoding === 'base58' ? 'base58' : 'evm'
  const body = encoding === 'base58'
    ? addressOrBody.trim()
    : (addressOrBody.startsWith('0x') || addressOrBody.startsWith('0X') ? addressOrBody.slice(2) : addressOrBody)
  const text = caseSensitive ? body : body.toLowerCase()
  const highlightRanges: Array<[number, number]> = []

  const cleanPre = strip0xForEncoding(options?.prefix ?? '', encoding)
  if (cleanPre) {
    const targetPre = caseSensitive ? cleanPre : cleanPre.toLowerCase()
    if (!text.startsWith(targetPre)) return { matches: false, highlightRanges: [] }
    highlightRanges.push([0, targetPre.length])
  }
  const cleanSuf = strip0xForEncoding(options?.suffix ?? '', encoding)
  if (cleanSuf) {
    const targetSuf = caseSensitive ? cleanSuf : cleanSuf.toLowerCase()
    if (!text.endsWith(targetSuf)) return { matches: false, highlightRanges: [] }
    highlightRanges.push([text.length - targetSuf.length, text.length])
  }
  for (const rawSub of substrings) {
    const s = strip0xForEncoding(rawSub, encoding)
    if (!s) continue
    const target = caseSensitive ? s : s.toLowerCase()
    const idx = text.indexOf(target)
    if (idx === -1) return { matches: false, highlightRanges: [] }
    highlightRanges.push([idx, idx + target.length])
  }
  if (!cleanPre && !cleanSuf && substrings.length === 0) return { matches: false, highlightRanges: [] }
  return { matches: true, highlightRanges }
}

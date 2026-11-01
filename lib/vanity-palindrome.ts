// lib/vanity-palindrome.ts — Palindrome substring (anywhere) matcher, odd-length validator, and probability calculator
export type VanityPalindromeLengthMode = 'exact' | 'min'

export const DEFAULT_PALINDROME_ODD_LENGTH = 7
export const MIN_PALINDROME_ODD_LENGTH = 3
export const MAX_PALINDROME_ODD_LENGTH = 39

export const clampPalindromeOddLength = (raw?: number): number => {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_PALINDROME_ODD_LENGTH
  const clamped = Math.min(MAX_PALINDROME_ODD_LENGTH, Math.max(MIN_PALINDROME_ODD_LENGTH, Math.round(raw)))
  return clamped % 2 === 0 ? Math.min(MAX_PALINDROME_ODD_LENGTH, clamped + 1) : clamped
}

export const validatePalindromeOddLength = (
  rawLength?: number
): { valid: boolean; oddLength: number; error: string | null; warning: string | null } => {
  const n = typeof rawLength === 'number' && Number.isFinite(rawLength) ? Math.floor(rawLength) : DEFAULT_PALINDROME_ODD_LENGTH
  if (n < MIN_PALINDROME_ODD_LENGTH || n > MAX_PALINDROME_ODD_LENGTH) {
    return {
      valid: false,
      oddLength: clampPalindromeOddLength(n),
      error: `Palindrome length must be an odd integer between ${MIN_PALINDROME_ODD_LENGTH} and ${MAX_PALINDROME_ODD_LENGTH}.`,
      warning: null,
    }
  }
  if (n % 2 === 0) {
    return {
      valid: false,
      oddLength: clampPalindromeOddLength(n),
      error: `Palindrome length (${n}) must be odd (3, 5, 7, 9, 11, …) because even-length palindromes have two center characters.`,
      warning: null,
    }
  }
  const warning =
    n >= 15
      ? `Length ${n} requires ${Math.floor((n - 1) / 2)} mirrored hex pairs — statistically very rare (1 in ${Math.round(1 / computePalindromeAnywhereProbability(n, false)).toLocaleString()}).`
      : null
  return { valid: true, oddLength: n, error: null, warning }
}

/**
 * Computes the probability of an odd-length L palindrome occurring anywhere in a 40-char hex address:
 * (1/16)^floor((L-1)/2) per fixed position * (40 - L + 1) valid start positions.
 */
export const computePalindromeAnywhereProbability = (
  oddLength: number,
  caseSensitive: boolean = false
): number => {
  const L = clampPalindromeOddLength(oddLength)
  const constrainedPairs = Math.floor((L - 1) / 2)
  const validPositions = Math.max(1, 40 - L + 1)
  const perPositionProb = Math.pow(16, -constrainedPairs)
  const caseFactor = caseSensitive ? Math.pow(0.75, constrainedPairs) : 1
  return Math.min(1, Math.max(1e-30, validPositions * perPositionProb * caseFactor))
}

const isRangePalindrome = (str: string, start: number, len: number): boolean => {
  const half = len >> 1
  for (let i = 0; i < half; i += 1) {
    if (str.charCodeAt(start + i) !== str.charCodeAt(start + len - 1 - i)) return false
  }
  return true
}

export interface PalindromeMatchResult {
  start: number
  end: number
  substring: string
  length: number
}

/**
 * Finds a contiguous palindrome substring in a 40-char hex body (without 0x).
 * - 'exact': looks for a palindrome of exact odd length L.
 * - 'min': finds the longest palindrome of odd length >= L.
 */
export const findPalindromeSubstring = (
  body: string,
  targetOddLen: number,
  lengthMode: VanityPalindromeLengthMode = 'exact'
): PalindromeMatchResult | null => {
  const L = clampPalindromeOddLength(targetOddLen)
  const n = body.length
  if (n < L) return null

  if (lengthMode === 'exact') {
    const maxStart = n - L
    for (let s = 0; s <= maxStart; s += 1) {
      if (isRangePalindrome(body, s, L)) {
        return { start: s, end: s + L, substring: body.slice(s, s + L), length: L }
      }
    }
    return null
  }

  let best: PalindromeMatchResult | null = null
  const maxOdd = n % 2 === 1 ? n : n - 1
  for (let candLen = maxOdd; candLen >= L; candLen -= 2) {
    const maxStart = n - candLen
    for (let s = 0; s <= maxStart; s += 1) {
      if (isRangePalindrome(body, s, candLen)) {
        best = { start: s, end: s + candLen, substring: body.slice(s, s + candLen), length: candLen }
        return best
      }
    }
  }
  return best
}

export const verifyAddressPalindrome = (
  address: string,
  targetOddLen: number,
  lengthMode: VanityPalindromeLengthMode = 'exact',
  caseSensitive: boolean = false
): PalindromeMatchResult | null => {
  const rawBody = address.trim().replace(/^0x/i, '')
  if (rawBody.length !== 40) return null
  const body = caseSensitive ? rawBody : rawBody.toLowerCase()
  return findPalindromeSubstring(body, targetOddLen, lengthMode)
}

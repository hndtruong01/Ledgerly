// lib/vanity-multi-and.ts — Multi-substring AND mode parser, validator, overlap-aware probability, and matcher
export interface MultiSubstringAndValidation {
  valid: boolean
  substrings: string[]
  totalLen: number
  alphaCount: number
  effectiveHexChars: number
  probability: number
  oddsOneIn: number
  error: string | null
  warning: string | null
}

export const parseMultiSubstrings = (input: string | string[] | undefined): string[] => {
  if (!input) return []
  if (Array.isArray(input)) {
    return input.map((s) => s.trim().replace(/^0x/i, '')).filter(Boolean)
  }
  return input
    .split(/[,+&;\s]+/)
    .map((s) => s.trim().replace(/^0x/i, ''))
    .filter(Boolean)
}

export const serializeMultiSubstrings = (substrings: string[]): string => {
  return substrings.join('+')
}

// Factorial helper for small k
const factorial = (n: number): number => {
  let res = 1
  for (let i = 2; i <= n; i += 1) res *= i
  return res
}

// Combinations n choose k
const nChooseK = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0
  if (k === 0 || k === n) return 1
  let c = 1
  for (let i = 1; i <= k; i += 1) {
    c = (c * (n - (k - i))) / i
  }
  return c
}

export const computeMultiSubstringAndProbability = (
  substrings: string[],
  caseSensitive: boolean = false
): { probability: number; oddsOneIn: number; effectiveHexChars: number } => {
  if (substrings.length === 0) return { probability: 0, oddsOneIn: 0, effectiveHexChars: 0 }

  const totalLen = substrings.reduce((sum, s) => sum + s.length, 0)
  if (totalLen > 40) return { probability: 0, oddsOneIn: Number.POSITIVE_INFINITY, effectiveHexChars: 40 }

  let alphaCount = 0
  if (caseSensitive) {
    for (const sub of substrings) {
      for (let i = 0; i < sub.length; i += 1) {
        if (/[a-fA-F]/.test(sub[i])) alphaCount += 1
      }
    }
  }

  // Exact combinatorial arrangements for k non-overlapping substrings in 40 positions:
  // k substrings of lengths L_1, ..., L_k: total constrained length L = sum(L_i).
  // Remaining free slots = 40 - L.
  // Number of ordered non-overlapping ways to place k substrings:
  // ways = k! * C(40 - L + k, k).
  // Probability = min(1, ways * (1/16)^L * (1/2)^alphaCount)
  const k = substrings.length
  const freeSlots = 40 - totalLen
  const arrangements = factorial(k) * nChooseK(freeSlots + k, k)
  const probBase = arrangements * Math.pow(16, -totalLen) * Math.pow(2, -alphaCount)
  const prob = Math.min(1, Math.max(1e-15, probBase))
  const oddsOneIn = Math.max(1, Math.round(1 / prob))
  const effHex = Number((Math.log(1 / prob) / Math.log(16)).toFixed(2))

  return { probability: prob, oddsOneIn, effectiveHexChars: effHex }
}

export const validateMultiSubstrings = (
  input: string | string[],
  caseSensitive: boolean = false
): MultiSubstringAndValidation => {
  const rawList = parseMultiSubstrings(input)
  if (rawList.length < 2) {
    return {
      valid: false,
      substrings: [],
      totalLen: 0,
      alphaCount: 0,
      effectiveHexChars: 0,
      probability: 0,
      oddsOneIn: 0,
      error: 'Multi-substring AND requires at least 2 substrings (e.g. "cafe+babe").',
      warning: null,
    }
  }

  const cleanList: string[] = []
  let totalLen = 0
  let alphaCount = 0

  for (let i = 0; i < rawList.length; i += 1) {
    const s = rawList[i]
    if (!/^[0-9a-fA-F]+$/.test(s)) {
      return {
        valid: false,
        substrings: [],
        totalLen: 0,
        alphaCount: 0,
        effectiveHexChars: 0,
        probability: 0,
        oddsOneIn: 0,
        error: `Substring #${i + 1} "${s}" contains non-hex characters outside 0–9, a–f.`,
        warning: null,
      }
    }
    const cleanSub = caseSensitive ? s : s.toLowerCase()
    cleanList.push(cleanSub)
    totalLen += cleanSub.length
    if (caseSensitive) {
      for (let j = 0; j < cleanSub.length; j += 1) {
        if (/[a-fA-F]/.test(cleanSub[j])) alphaCount += 1
      }
    }
  }

  if (totalLen > 38) {
    return {
      valid: false,
      substrings: cleanList,
      totalLen,
      alphaCount,
      effectiveHexChars: 0,
      probability: 0,
      oddsOneIn: 0,
      error: `Total combined substring length (${totalLen}) exceeds address search bounds.`,
      warning: null,
    }
  }

  const { probability, oddsOneIn, effectiveHexChars } = computeMultiSubstringAndProbability(cleanList, caseSensitive)
  let warning: string | null = null
  if (effectiveHexChars >= 8) {
    warning = `Multi-substring AND (${cleanList.join(' + ')}) has high difficulty (1 in ${oddsOneIn.toLocaleString()}).`
  }

  return {
    valid: true,
    substrings: cleanList,
    totalLen,
    alphaCount,
    effectiveHexChars,
    probability,
    oddsOneIn,
    error: null,
    warning,
  }
}

export const checkMultiSubstringAndMatch = (
  addressBody: string,
  substrings: string[],
  caseSensitive: boolean = false
): { matches: boolean; highlightRanges: Array<[number, number]> } => {
  const body = addressBody.startsWith('0x') || addressBody.startsWith('0X') ? addressBody.slice(2) : addressBody
  const text = caseSensitive ? body : body.toLowerCase()
  const highlightRanges: Array<[number, number]> = []

  for (const sub of substrings) {
    const target = caseSensitive ? sub : sub.toLowerCase()
    const idx = text.indexOf(target)
    if (idx === -1) {
      return { matches: false, highlightRanges: [] }
    }
    highlightRanges.push([idx, idx + target.length])
  }

  return { matches: true, highlightRanges }
}

// lib/wallet-analytics-alternating.ts — Detect alternating run patterns (period 2, e.g. "48484" unit "48"), exact probability math, and labeling
import type { WalletSpecialTrait } from '@/lib/wallet-analytics-types'

export interface AlternatingPatternMatch {
  unit: string
  matchedText: string
  startIndex: number
  endIndex: number
  length: number
}

export const findAlternatingRuns = (body: string, minLength: number = 4): AlternatingPatternMatch[] => {
  const matches: AlternatingPatternMatch[] = []
  const len = body.length
  if (len < minLength) return matches

  let i = 0
  while (i <= len - minLength) {
    const c1 = body[i]
    const c2 = body[i + 1]
    if (c1 === c2) {
      i += 1
      continue
    }

    let end = i + 2
    while (end < len) {
      const expected = (end - i) % 2 === 0 ? c1 : c2
      if (body[end] !== expected) break
      end += 1
    }

    const runLen = end - i
    if (runLen >= minLength) {
      matches.push({
        unit: `${c1}${c2}`,
        matchedText: body.slice(i, end),
        startIndex: i,
        endIndex: end,
        length: runLen,
      })
      i = end
    } else {
      i += 1
    }
  }

  return matches
}

export const computeAlternatingRunProbabilityOneIn = (
  runLength: number,
  bodyLength: number = 40
): number => {
  const L = Math.max(4, runLength)
  const N = Math.max(L, bodyLength)
  const windows = Math.max(1, N - L + 1)
  // For period-2 alternating sequence of length L:
  // First character has 16 choices.
  // Second character has 15 choices (different from first).
  // The remaining L - 2 characters are strictly determined: probability = (1/16)^(L - 2).
  // Across windows: prob ≈ min(1, windows * (15/16) * (1/16)^(L - 2)).
  const prob = Math.min(1, windows * (15 / 16) * Math.pow(16, -(L - 2)))
  return Math.max(1, Math.round(1 / Math.max(prob, 1e-15)))
}

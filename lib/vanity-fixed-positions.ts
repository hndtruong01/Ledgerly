// lib/vanity-fixed-positions.ts — Fixed-positions mode parser, validator, exact (1/16)^k probability math, and match checker
export interface FixedPositionMap {
  [position: number]: string
}

export interface FixedPositionValidation {
  valid: boolean
  positions: FixedPositionMap
  count: number
  alphaCount: number
  effectiveHexChars: number
  probability: number
  oddsOneIn: number
  error: string | null
  warning: string | null
}

export const parseFixedPositionsSpec = (input: string | FixedPositionMap | undefined): FixedPositionMap => {
  if (!input) return {}
  if (typeof input === 'object' && !Array.isArray(input)) {
    const out: FixedPositionMap = {}
    for (const [k, v] of Object.entries(input)) {
      const idx = Number.parseInt(k, 10)
      if (Number.isInteger(idx) && idx >= 0 && idx < 40 && typeof v === 'string' && /^[0-9a-fA-F]$/.test(v.trim())) {
        out[idx] = v.trim().toLowerCase()
      }
    }
    return out
  }
  if (typeof input !== 'string') return {}
  const out: FixedPositionMap = {}
  const tokens = input.split(/[,;\s]+/).map((t: string) => t.trim()).filter(Boolean)
  for (const token of tokens) {
    const parts = token.split(/[:=]/)
    if (parts.length === 2) {
      const idx = Number.parseInt(parts[0], 10)
      const ch = parts[1].trim()
      if (Number.isInteger(idx) && idx >= 0 && idx < 40 && /^[0-9a-fA-F]$/.test(ch)) {
        out[idx] = ch.toLowerCase()
      }
    }
  }
  return out
}

export const serializeFixedPositionsSpec = (positions: FixedPositionMap): string => {
  const keys = Object.keys(positions)
    .map((k) => Number.parseInt(k, 10))
    .filter((k) => Number.isInteger(k) && k >= 0 && k < 40)
    .sort((a, b) => a - b)
  return keys.map((k) => `${k}:${positions[k]}`).join(',')
}

export const validateFixedPositions = (
  positions: FixedPositionMap,
  caseSensitive: boolean = false
): FixedPositionValidation => {
  const keys = Object.keys(positions)
    .map((k) => Number.parseInt(k, 10))
    .filter((k) => Number.isInteger(k) && k >= 0 && k < 40)
    .sort((a, b) => a - b)

  const count = keys.length
  if (count === 0) {
    return {
      valid: false,
      positions: {},
      count: 0,
      alphaCount: 0,
      effectiveHexChars: 0,
      probability: 0,
      oddsOneIn: 0,
      error: 'At least 1 position constraint is required (0–39).',
      warning: null,
    }
  }

  let alphaCount = 0
  const normalized: FixedPositionMap = {}
  for (const idx of keys) {
    const rawCh = positions[idx]
    if (!rawCh || !/^[0-9a-fA-F]$/.test(rawCh)) {
      return {
        valid: false,
        positions: {},
        count: 0,
        alphaCount: 0,
        effectiveHexChars: 0,
        probability: 0,
        oddsOneIn: 0,
        error: `Slot ${idx} has invalid character '${rawCh}'. Must be 0–9 or a–f.`,
        warning: null,
      }
    }
    normalized[idx] = caseSensitive ? rawCh : rawCh.toLowerCase()
    if (caseSensitive && /[a-fA-F]/.test(rawCh)) {
      alphaCount += 1
    }
  }

  // Exact probability: (1/16)^count * (1/2)^alphaCount
  const prob = Math.pow(16, -count) * Math.pow(2, -alphaCount)
  const effHex = count + alphaCount * 0.25
  const oddsOneIn = prob > 0 ? Math.max(1, Math.round(1 / prob)) : Number.POSITIVE_INFINITY

  if (count > 9) {
    return {
      valid: false,
      positions: normalized,
      count,
      alphaCount,
      effectiveHexChars: effHex,
      probability: prob,
      oddsOneIn,
      error: `Feasibility blocks Start above 9 fixed positions (selected ${count}, max 9).`,
      warning: null,
    }
  }

  let warning: string | null = null
  if (count >= 8) {
    warning = `Setting ${count} fixed positions requires ${oddsOneIn.toLocaleString()} average attempts.`
  }

  return {
    valid: true,
    positions: normalized,
    count,
    alphaCount,
    effectiveHexChars: effHex,
    probability: prob,
    oddsOneIn,
    error: null,
    warning,
  }
}

export const checkFixedPositionsMatch = (
  addressBody: string,
  positions: FixedPositionMap,
  caseSensitive: boolean = false
): { matches: boolean; highlightRanges: Array<[number, number]> } => {
  const body = addressBody.startsWith('0x') || addressBody.startsWith('0X') ? addressBody.slice(2) : addressBody
  if (body.length < 40) return { matches: false, highlightRanges: [] }

  const highlights: Array<[number, number]> = []
  for (const [posStr, expectedChar] of Object.entries(positions)) {
    const idx = Number.parseInt(posStr, 10)
    if (idx < 0 || idx >= 40) return { matches: false, highlightRanges: [] }
    const actualChar = caseSensitive ? body[idx] : body[idx].toLowerCase()
    const req = caseSensitive ? expectedChar : expectedChar.toLowerCase()
    if (actualChar !== req) {
      return { matches: false, highlightRanges: [] }
    }
    highlights.push([idx, idx + 1])
  }

  return { matches: true, highlightRanges: highlights }
}

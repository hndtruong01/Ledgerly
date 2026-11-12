// lib/vanity-address-space.ts — Exact 2^160 EVM address-space matching count calculator, scientific notation formatter, relatable magnitude comparisons, and display mode state

export const EVM_ADDRESS_SPACE_BITS = 160
export const EVM_TOTAL_ADDRESS_SPACE: bigint = BigInt(1) << BigInt(160)
export const VANITY_ODDS_DISPLAY_KEY = 'ledgerly.vanity_odds_display.v1'

export type VanityOddsDisplayMode = 'odds' | 'absolute' | 'both'

export interface VanityAddressSpaceInfo {
  exactCountBigInt: bigint
  exactCountDecimal: string
  scientificNotation: string
  mantissa: number
  exponent: number
  magnitudeComparison: string
  summaryLabel: string
  shortLabel: string
}

export type FeasibilityComparisonLabel = 'Feasible' | 'Hard' | 'Unrealistic'

interface MagnitudeComparisonBand {
  minExp: number
  maxExp: number
  comparison: FeasibilityComparisonLabel
}

export const MAGNITUDE_COMPARISON_BANDS: readonly MagnitudeComparisonBand[] = [
  { minExp: 40, maxExp: 48, comparison: 'Feasible' },
  { minExp: 38, maxExp: 39, comparison: 'Hard' },
  { minExp: 0, maxExp: 37, comparison: 'Unrealistic' },
]

export const pickMagnitudeComparison = (exponent: number): FeasibilityComparisonLabel => {
  const clamped = Math.max(0, Math.min(48, Math.floor(exponent)))
  const matched = MAGNITUDE_COMPARISON_BANDS.find((b) => clamped >= b.minExp && clamped <= b.maxExp)
  return matched ? matched.comparison : 'Unrealistic'
}

export const computeEvmAddressSpaceCount = (params: {
  probability?: number
  oddsOneIn?: number
}): VanityAddressSpaceInfo => {
  const rawProb = params.probability !== undefined && Number.isFinite(params.probability) && params.probability > 0
    ? Math.min(1, params.probability)
    : params.oddsOneIn !== undefined && Number.isFinite(params.oddsOneIn) && params.oddsOneIn > 0
      ? Math.min(1, 1 / params.oddsOneIn)
      : 0

  if (rawProb <= 0) {
    return {
      exactCountBigInt: BigInt(0),
      exactCountDecimal: '0',
      scientificNotation: '0',
      mantissa: 0,
      exponent: 0,
      magnitudeComparison: 'Unrealistic',
      summaryLabel: '0 addresses exist with this trait — Unrealistic',
      shortLabel: '0 addresses in 2^160',
    }
  }

  const inv = params.oddsOneIn && params.oddsOneIn >= 1 && params.probability === undefined
    ? params.oddsOneIn
    : 1 / rawProb

  let exactCountBigInt: bigint
  if (inv <= 1) {
    exactCountBigInt = EVM_TOTAL_ADDRESS_SPACE
  } else if (inv <= Number.MAX_SAFE_INTEGER && Math.abs(inv - Math.round(inv)) < 1e-7) {
    exactCountBigInt = EVM_TOTAL_ADDRESS_SPACE / BigInt(Math.max(1, Math.round(inv)))
  } else if (inv <= Number.MAX_SAFE_INTEGER) {
    const scale = BigInt(9007199254740992)
    const scaledProb = BigInt(Math.max(1, Math.round(rawProb * 9007199254740992)))
    exactCountBigInt = (EVM_TOTAL_ADDRESS_SPACE * scaledProb) / scale
  } else {
    const log2Inv = Math.log2(inv)
    const wholeShift = Math.min(160, Math.max(0, Math.floor(log2Inv)))
    const fracFactor = Math.pow(2, -(log2Inv - wholeShift))
    const scale = BigInt(1_000_000_000)
    const shifted = EVM_TOTAL_ADDRESS_SPACE >> BigInt(wholeShift)
    exactCountBigInt = (shifted * BigInt(Math.max(1, Math.round(fracFactor * 1_000_000_000)))) / scale
  }

  if (exactCountBigInt < BigInt(1)) exactCountBigInt = BigInt(1)

  const exactCountDecimal = exactCountBigInt.toString(10)
  const exponent = Math.max(0, exactCountDecimal.length - 1)
  const headSlice = exactCountDecimal.slice(0, Math.min(4, exactCountDecimal.length))
  const mantissaRaw = Number(headSlice) / Math.pow(10, headSlice.length - 1)
  const mantissa = Number(mantissaRaw.toFixed(2))
  const scientificNotation = exponent >= 4
    ? `≈${mantissa.toFixed(1)} × 10^${exponent}`
    : exactCountBigInt.toLocaleString('en-US')
  const magnitudeComparison = pickMagnitudeComparison(exponent)
  const summaryLabel = `${scientificNotation} addresses exist with this trait — ${magnitudeComparison}`
  const shortLabel = `${scientificNotation} addresses in 2^160`

  return {
    exactCountBigInt,
    exactCountDecimal,
    scientificNotation,
    mantissa,
    exponent,
    magnitudeComparison,
    summaryLabel,
    shortLabel,
  }
}

const modeListeners = new Set<(mode: VanityOddsDisplayMode) => void>()
let cachedDisplayMode: VanityOddsDisplayMode | null = null

export const getVanityOddsDisplayMode = (): VanityOddsDisplayMode => {
  if (cachedDisplayMode !== null) return cachedDisplayMode
  if (typeof window === 'undefined') return 'both'
  try {
    const raw = window.localStorage.getItem(VANITY_ODDS_DISPLAY_KEY)
    if (raw === 'odds' || raw === 'absolute' || raw === 'both') {
      cachedDisplayMode = raw
      return raw
    }
  } catch {}
  cachedDisplayMode = 'both'
  return 'both'
}

export const setVanityOddsDisplayMode = (mode: VanityOddsDisplayMode): void => {
  cachedDisplayMode = mode
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(VANITY_ODDS_DISPLAY_KEY, mode)
    } catch {}
  }
  for (const fn of modeListeners) fn(mode)
}

export const subscribeVanityOddsDisplayMode = (fn: (mode: VanityOddsDisplayMode) => void): (() => void) => {
  modeListeners.add(fn)
  return () => {
    modeListeners.delete(fn)
  }
}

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

interface MagnitudeComparisonBand {
  minExp: number
  maxExp: number
  comparison: string
}

export const MAGNITUDE_COMPARISON_BANDS: readonly MagnitudeComparisonBand[] = [
  { minExp: 46, maxExp: 48, comparison: "comparable to all water molecules in Earth's oceans (~4.7 × 10^46) — trillions of times more than grains of sand on Earth" },
  { minExp: 43, maxExp: 45, comparison: 'thousand times more than grains of sand on Earth squared (~10^44) — trillions of galaxies worth of addresses' },
  { minExp: 40, maxExp: 42, comparison: 'ten quadrillion times more than all stars in the observable universe (~2 × 10^24) and grains of sand on Earth' },
  { minExp: 36, maxExp: 39, comparison: 'millions of times more than all bacterial cells on Earth (~10^30) and vastly more than grains of sand on Earth' },
  { minExp: 30, maxExp: 35, comparison: 'more than all microbial cells on Earth (~10^30) — over a trillion per grain of sand on Earth' },
  { minExp: 25, maxExp: 29, comparison: 'more than all stars in the observable universe (~2 × 10^24) — millions per grain of sand on Earth' },
  { minExp: 21, maxExp: 24, comparison: 'thousand times more than grains of sand on Earth (~7.5 × 10^18)' },
  { minExp: 18, maxExp: 20, comparison: 'comparable to all grains of sand on all beaches and deserts on Earth (~7.5 × 10^18)' },
  { minExp: 14, maxExp: 17, comparison: 'comparable to all ants on Earth (~2 × 10^16) or synapses in the human brain (~10^15)' },
  { minExp: 10, maxExp: 13, comparison: 'more than all galaxies in the universe (~2 × 10^12) or trees on Earth (~3 × 10^12)' },
  { minExp: 6, maxExp: 9, comparison: 'comparable to the human population of Earth (~8 × 10^9) or seconds in a human lifetime' },
  { minExp: 0, maxExp: 5, comparison: 'a small handful of addresses across the entire 2^160 EVM address space' },
]

export const pickMagnitudeComparison = (exponent: number): string => {
  const clamped = Math.max(0, Math.min(48, Math.floor(exponent)))
  const matched = MAGNITUDE_COMPARISON_BANDS.find((b) => clamped >= b.minExp && clamped <= b.maxExp)
  return matched ? matched.comparison : MAGNITUDE_COMPARISON_BANDS[0].comparison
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
      magnitudeComparison: 'no matching addresses exist for an invalid pattern',
      summaryLabel: '0 addresses exist with this trait',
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

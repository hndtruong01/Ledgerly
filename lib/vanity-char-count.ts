// lib/vanity-char-count.ts — Multinomial probability engine, parser, validator, and direct character-count verifier for Vanity "Character count" mode

export type VanityCharCountComparator = 'at-least' | 'exact'

export interface VanityCharCountTarget {
  char: string
  count: number
}

export interface CharCountValidationResult {
  valid: boolean
  targets: VanityCharCountTarget[]
  totalRequestedPositions: number
  probability: number
  oddsOneIn: number
  effectiveHexChars: number
  isStatisticallyNearImpossible: boolean
  warning: string | null
  error: string | null
}

const FACTORIALS: number[] = (() => {
  const arr = new Array<number>(41).fill(1)
  for (let i = 1; i <= 40; i += 1) {
    arr[i] = arr[i - 1] * i
  }
  return arr
})()

export const parseCharCountSpec = (
  rawSpec?: string,
  explicitTargets?: VanityCharCountTarget[],
  caseSensitive: boolean = false
): VanityCharCountTarget[] => {
  const source: VanityCharCountTarget[] = []
  if (Array.isArray(explicitTargets) && explicitTargets.length > 0) {
    for (const item of explicitTargets) {
      if (!item || typeof item.char !== 'string') continue
      const rawCh = item.char.trim()
      const ch = caseSensitive ? rawCh : rawCh.toLowerCase()
      if (/^[0-9a-fA-F]$/.test(ch) && Number.isFinite(item.count) && item.count >= 1) {
        source.push({ char: ch, count: Math.floor(item.count) })
      }
    }
  } else if (typeof rawSpec === 'string' && rawSpec.trim().length > 0) {
    const parts = rawSpec.split(/[+;]/).flatMap((p) => p.split(','))
    for (const part of parts) {
      const trimmed = part.trim()
      if (!trimmed) continue
      const m = trimmed.match(/^([0-9a-fA-F])\s*[:=x×]\s*(\d+)$/i) ?? trimmed.match(/^(\d+)\s*[x×*of]+\s*([0-9a-fA-F])$/i)
      if (m) {
        const isCharFirst = /^[0-9a-fA-F]$/i.test(m[1]) && /^\d+$/.test(m[2]) && !trimmed.toLowerCase().includes('of')
        const rawCh = isCharFirst ? m[1] : m[2]
        const rawCnt = isCharFirst ? Number(m[2]) : Number(m[1])
        const ch = caseSensitive ? rawCh : rawCh.toLowerCase()
        if (/^[0-9a-fA-F]$/.test(ch) && Number.isFinite(rawCnt) && rawCnt >= 1) {
          source.push({ char: ch, count: Math.floor(rawCnt) })
        }
      }
    }
  }

  const merged = new Map<string, number>()
  for (const item of source) {
    merged.set(item.char, (merged.get(item.char) ?? 0) + item.count)
  }
  return Array.from(merged.entries()).map(([char, count]) => ({ char, count }))
}

export const serializeCharCountSpec = (targets: VanityCharCountTarget[]): string =>
  targets.map((t) => `${t.char}:${t.count}`).join('+')

export const computeMultinomialCharCountProbability = (
  targets: VanityCharCountTarget[],
  comparator: VanityCharCountComparator = 'at-least',
  totalPositions: number = 40,
  caseSensitive: boolean = false
): number => {
  const N = Math.max(1, Math.min(40, Math.floor(totalPositions)))
  if (targets.length === 0) return 0

  const merged = new Map<string, number>()
  for (const t of targets) {
    const ch = caseSensitive ? t.char : t.char.toLowerCase()
    if (!/^[0-9a-fA-F]$/.test(ch) || t.count < 1) continue
    merged.set(ch, (merged.get(ch) ?? 0) + Math.floor(t.count))
  }

  const cleanTargets = Array.from(merged.entries()).map(([char, count]) => ({ char, count }))
  const k = cleanTargets.length
  if (k === 0) return 0

  const sumRequested = cleanTargets.reduce((acc, t) => acc + t.count, 0)
  if (sumRequested > N) return 0

  // Under uniform 40-nibble hex distribution (16 symbols; or with EIP-55 case sensitivity where alpha a-f has 1/32 per case)
  const symbolProbs = cleanTargets.map((t) => {
    const isAlpha = /[a-fA-F]/.test(t.char)
    return caseSensitive && isAlpha ? 1 / 32 : 1 / 16
  })
  const sumTargetProb = symbolProbs.reduce((acc, p) => acc + p, 0)
  const restProb = Math.max(0, 1 - sumTargetProb)

  if (comparator === 'exact') {
    const nRest = N - sumRequested
    if (nRest > 0 && restProb <= 0) return 0
    let denomFact = FACTORIALS[nRest]
    let logProb = nRest > 0 ? nRest * Math.log(restProb) : 0
    for (let i = 0; i < k; i += 1) {
      const cnt = cleanTargets[i].count
      denomFact *= FACTORIALS[cnt]
      logProb += cnt * Math.log(symbolProbs[i])
    }
    const multinomialCoeff = FACTORIALS[N] / denomFact
    return Math.min(1, Math.max(0, multinomialCoeff * Math.exp(logProb)))
  }

  // Exact multinomial tail P(X_1 >= n_1, ..., X_k >= n_k) via dynamic programming over occupied slots s in 0..N
  let dp = new Float64Array(N + 1)
  dp[0] = 1
  let minOccupied = 0

  for (let i = 0; i < k; i += 1) {
    const minCnt = cleanTargets[i].count
    const pSym = symbolProbs[i]
    const nextDp = new Float64Array(N + 1)

    for (let s = minOccupied; s <= N - minCnt; s += 1) {
      const curWeight = dp[s]
      if (curWeight === 0) continue
      for (let x = minCnt; x <= N - s; x += 1) {
        const term = (curWeight * Math.pow(pSym, x)) / FACTORIALS[x]
        nextDp[s + x] += term
      }
    }
    dp = nextDp
    minOccupied += minCnt
  }

  let totalTailProb = 0
  for (let s = sumRequested; s <= N; s += 1) {
    if (dp[s] === 0) continue
    const nRest = N - s
    if (nRest > 0 && restProb <= 0) continue
    const restFactor = nRest > 0 ? Math.pow(restProb, nRest) / FACTORIALS[nRest] : 1
    totalTailProb += FACTORIALS[N] * dp[s] * restFactor
  }

  return Math.min(1, Math.max(0, totalTailProb))
}

export const validateCharCountTargets = (
  targets: VanityCharCountTarget[],
  comparator: VanityCharCountComparator = 'at-least',
  caseSensitive: boolean = false
): CharCountValidationResult => {
  if (targets.length === 0) {
    return {
      valid: false, targets: [], totalRequestedPositions: 0, probability: 0, oddsOneIn: 1,
      effectiveHexChars: 0, isStatisticallyNearImpossible: false, warning: null,
      error: 'Specify at least one hex character and target count (e.g. 5 of a).',
    }
  }

  let totalRequested = 0
  let maxSingleCount = 0
  for (const t of targets) {
    if (!/^[0-9a-fA-F]$/.test(t.char)) {
      return {
        valid: false, targets, totalRequestedPositions: 0, probability: 0, oddsOneIn: 1,
        effectiveHexChars: 0, isStatisticallyNearImpossible: false, warning: null,
        error: `Invalid hex character '${t.char}'. Only 0-9 and a-f are allowed.`,
      }
    }
    if (!Number.isFinite(t.count) || t.count < 1 || t.count > 40) {
      return {
        valid: false, targets, totalRequestedPositions: 0, probability: 0, oddsOneIn: 1,
        effectiveHexChars: 0, isStatisticallyNearImpossible: false, warning: null,
        error: `Character count for '${t.char}' must be between 1 and 40.`,
      }
    }
    totalRequested += Math.floor(t.count)
    if (t.count > maxSingleCount) maxSingleCount = t.count
  }

  if (totalRequested > 40) {
    return {
      valid: false, targets, totalRequestedPositions: totalRequested, probability: 0, oddsOneIn: 1,
      effectiveHexChars: 0, isStatisticallyNearImpossible: false, warning: null,
      error: `Sum of requested character counts (${totalRequested}) exceeds the 40-character address length.`,
    }
  }

  const probability = computeMultinomialCharCountProbability(targets, comparator, 40, caseSensitive)
  if (probability <= 0) {
    return {
      valid: false, targets, totalRequestedPositions: totalRequested, probability: 0, oddsOneIn: 1,
      effectiveHexChars: 40, isStatisticallyNearImpossible: true, warning: null,
      error: 'Requested character count combination has 0 probability across 40 positions.',
    }
  }

  const effectiveHexChars = -Math.log(probability) / Math.log(16)
  const oddsOneIn = Math.max(1, Math.round(1 / probability))
  // Flag statistically near-impossible requests (e.g. >= 14 of one char or probability < 1e-10)
  const isStatisticallyNearImpossible = maxSingleCount >= 14 || probability < 1e-10
  const warning = isStatisticallyNearImpossible
    ? `Statistically near-impossible: probability is ${probability.toExponential(3)} (1 in ${oddsOneIn.toLocaleString('en-US')}). Reduce target counts for feasible browser generation.`
    : null

  return {
    valid: true,
    targets,
    totalRequestedPositions: totalRequested,
    probability,
    oddsOneIn,
    effectiveHexChars,
    isStatisticallyNearImpossible,
    warning,
    error: null,
  }
}

export const verifyAddressCharCounts = (
  addrOrBody: string,
  targets: VanityCharCountTarget[],
  comparator: VanityCharCountComparator = 'at-least',
  caseSensitive: boolean = false
): { matches: boolean; actualCounts: Record<string, number>; highlightRanges: Array<[number, number]> } => {
  const rawBody = addrOrBody.startsWith('0x') || addrOrBody.startsWith('0X') ? addrOrBody.slice(2) : addrOrBody
  const body = caseSensitive ? rawBody : rawBody.toLowerCase()
  const actualCounts: Record<string, number> = {}
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    actualCounts[ch] = (actualCounts[ch] ?? 0) + 1
  }

  const targetCharSet = new Set<string>()
  for (const t of targets) {
    const ch = caseSensitive ? t.char : t.char.toLowerCase()
    targetCharSet.add(ch)
    const found = actualCounts[ch] ?? 0
    if (comparator === 'exact' ? found !== t.count : found < t.count) {
      return { matches: false, actualCounts, highlightRanges: [] }
    }
  }

  const highlightRanges: Array<[number, number]> = []
  for (let i = 0; i < body.length; i += 1) {
    if (targetCharSet.has(body[i])) {
      if (highlightRanges.length > 0 && highlightRanges[highlightRanges.length - 1][1] === i) {
        highlightRanges[highlightRanges.length - 1][1] = i + 1
      } else {
        highlightRanges.push([i, i + 1])
      }
    }
  }

  return { matches: true, actualCounts, highlightRanges }
}

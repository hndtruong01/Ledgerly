// lib/wallet-analytics-descriptive.ts — Real pattern probability math, createdAt distribution, chain-family breakdown, funding ratios, and RNG-guard prefix clustering
import type { GuardRejectReason } from '@/lib/guards'
import type {
  AnalyzableWalletInput,
  ChainFamilyStat,
  CreatedAtBucket,
  CreatedAtGranularity,
  FundingRatioBreakdown,
  PrefixClusterItem,
  PrefixClusterReport,
  TraitKind,
  WalletAddressProfile,
  WalletFundingState,
} from '@/lib/wallet-analytics-types'
import type { PersistedBalanceSnapshot } from '@/types/wallet'

const RNG_GUARD_REASON_REF: GuardRejectReason = 'rng_fault_low_entropy'

export const formatOneInProbabilityReadout = (oneIn: number): string => {
  const safe = Math.max(1, Math.round(oneIn))
  return `Approximately 1 in ${safe.toLocaleString('en-US')} addresses have this trait`
}

export const binomialTailProbability = (n: number, kMin: number, p: number): number => {
  if (kMin <= 0) return 1
  if (kMin > n) return 0
  let totalProb = 0
  for (let k = kMin; k <= n; k += 1) {
    let logComb = 0
    for (let i = 1; i <= k; i += 1) {
      logComb += Math.log(n - k + i) - Math.log(i)
    }
    const term = Math.exp(logComb + k * Math.log(p) + (n - k) * Math.log(1 - p))
    totalProb += term
  }
  return Math.min(1, Math.max(1e-15, totalProb))
}

export const computeRealTraitProbabilityOneIn = (
  kind: TraitKind,
  patternLen: number,
  bodyLen: number = 40
): number => {
  const L = Math.max(1, patternLen)
  const N = Math.max(L, bodyLen)
  if (kind === 'leading_zeros') {
    return Math.round(Math.pow(16, L))
  }
  if (kind === 'mirror_ends' || kind === 'same_ends') {
    return Math.round(Math.pow(16, L))
  }
  if (kind === 'repeat') {
    const windows = Math.max(1, N - L + 1)
    const prob = Math.min(1, windows * (15 / 16) * Math.pow(16, -(L - 1)))
    return Math.max(1, Math.round(1 / prob))
  }
  if (kind === 'sequence_asc' || kind === 'sequence_desc') {
    const windows = Math.max(1, N - L + 1)
    const validStarts = Math.max(1, 16 - L + 1)
    const prob = Math.min(1, (windows * validStarts) / Math.pow(16, L))
    return Math.max(1, Math.round(1 / prob))
  }
  if (kind === 'palindrome') {
    const constrainedPairs = Math.max(1, Math.floor(L / 2))
    const windows = Math.max(1, N - L + 1)
    const prob = Math.min(1, (windows * (15 / 16)) / Math.pow(16, constrainedPairs))
    return Math.max(1, Math.round(1 / prob))
  }
  if (kind === 'leet_word') {
    const windows = Math.max(1, N - L + 1)
    const singleWindowMiss = 1 - Math.pow(16, -L)
    const prob = Math.min(1, 1 - Math.pow(singleWindowMiss, windows))
    return Math.max(1, Math.round(1 / Math.max(prob, 1e-15)))
  }
  if (kind === 'numeric_heavy') {
    const prob = binomialTailProbability(N, L, 10 / 16)
    return Math.max(1, Math.round(1 / prob))
  }
  if (kind === 'alpha_heavy') {
    const prob = binomialTailProbability(N, L, 6 / 16)
    return Math.max(1, Math.round(1 / prob))
  }
  if (kind === 'alternating') {
    const windows = Math.max(1, N - L + 1)
    const prob = Math.min(1, windows * (15 / 16) * Math.pow(16, -(L - 2)))
    return Math.max(1, Math.round(1 / Math.max(prob, 1e-15)))
  }
  if (kind === 'checksum_uniform') {
    if (L <= 1) return 1
    return Math.max(1, Math.round(Math.pow(2, L - 1)))
  }
  if (kind === 'leet_word_uniform_checksum') {
    const windows = Math.max(1, N - L + 1)
    const singleWindowMiss = 1 - Math.pow(16, -L)
    const wordProb = Math.min(1, 1 - Math.pow(singleWindowMiss, windows))
    const caseProb = L <= 1 ? 1 : 2 * Math.pow(0.5, L)
    return Math.max(1, Math.round(1 / Math.max(wordProb * caseProb, 1e-15)))
  }
  return 1
}

const isSnapshotPositive = (snap?: PersistedBalanceSnapshot | null): boolean => {
  if (!snap) return false
  const eth = parseFloat(snap.eth?.formatted || '0') || 0
  const usdt = parseFloat(snap.usdt?.formatted || '0') || 0
  const usdc = parseFloat(snap.usdc?.formatted || '0') || 0
  const sats = (snap.confirmedSats ?? 0) + (snap.unconfirmedSats ?? 0)
  return eth > 0 || usdt > 0 || usdc > 0 || sats > 0
}

export const resolveWalletFundingState = (input: AnalyzableWalletInput): WalletFundingState => {
  const snaps: PersistedBalanceSnapshot[] = []
  if (input.balance) snaps.push(input.balance)
  if (input.balances) {
    for (const s of Object.values(input.balances)) {
      if (s) snaps.push(s)
    }
  }
  if (snaps.some((s) => isSnapshotPositive(s))) return 'funded'
  if (input.source === 'watchlist' || input.hasSecret === false) {
    return snaps.length === 0 ? 'not_checked' : 'watch'
  }
  return snaps.length > 0 ? 'checked_zero' : 'not_checked'
}

export const buildFundingRatioBreakdown = (inputs: AnalyzableWalletInput[]): FundingRatioBreakdown => {
  let fundedCount = 0
  let watchCount = 0
  let notCheckedCount = 0
  let checkedZeroCount = 0

  for (const item of inputs) {
    const state = resolveWalletFundingState(item)
    const isWatchOnly = item.source === 'watchlist' || item.hasSecret === false
    if (state === 'funded') {
      fundedCount += 1
    } else if (isWatchOnly) {
      watchCount += 1
      if (state === 'not_checked') notCheckedCount += 1
    } else if (state === 'not_checked') {
      notCheckedCount += 1
    } else {
      checkedZeroCount += 1
    }
  }

  const totalCount = inputs.length
  const denom = Math.max(1, fundedCount + watchCount + notCheckedCount)
  return {
    fundedCount,
    watchCount,
    notCheckedCount,
    checkedZeroCount,
    totalCount,
    fundedRatio: fundedCount / denom,
    watchRatio: watchCount / denom,
    notCheckedRatio: notCheckedCount / denom,
  }
}

export const buildChainFamilyBreakdown = (inputs: AnalyzableWalletInput[]): ChainFamilyStat[] => {
  const counts: Record<'evm' | 'bitcoin' | 'solana' | 'tron' | 'other', number> = {
    evm: 0,
    bitcoin: 0,
    solana: 0,
    tron: 0,
    other: 0,
  }
  for (const item of inputs) {
    const fam = item.chainFamily.toLowerCase()
    if (fam === 'evm') counts.evm += 1
    else if (fam === 'bitcoin') counts.bitcoin += 1
    else if (fam === 'solana') counts.solana += 1
    else if (fam === 'tron') counts.tron += 1
    else counts.other += 1
  }
  const total = Math.max(1, inputs.length)
  const base: ChainFamilyStat[] = [
    { family: 'evm', label: 'EVM', count: counts.evm, ratio: counts.evm / total, colorHex: '#38bdf8' },
    { family: 'bitcoin', label: 'Bitcoin', count: counts.bitcoin, ratio: counts.bitcoin / total, colorHex: '#fbbf24' },
    { family: 'solana', label: 'Solana', count: counts.solana, ratio: counts.solana / total, colorHex: '#34d399' },
    { family: 'tron', label: 'Tron', count: counts.tron, ratio: counts.tron / total, colorHex: '#fb7185' },
  ]
  if (counts.other > 0) {
    base.push({ family: 'other', label: 'Other', count: counts.other, ratio: counts.other / total, colorHex: '#a78bfa' })
  }
  return base
}

const getIsoWeekStart = (dateObj: Date): string => {
  const d = new Date(Date.UTC(dateObj.getUTCFullYear(), dateObj.getUTCMonth(), dateObj.getUTCDate()))
  const day = d.getUTCDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setUTCDate(d.getUTCDate() + diff)
  return d.toISOString().slice(0, 10)
}

export const buildCreatedAtDistribution = (
  inputs: AnalyzableWalletInput[],
  granularity: CreatedAtGranularity,
  batchFilter: string = 'all'
): CreatedAtBucket[] => {
  const map = new Map<string, CreatedAtBucket>()
  for (const item of inputs) {
    if (batchFilter !== 'all' && item.batchId !== batchFilter && item.batchTag !== batchFilter) {
      continue
    }
    const rawTs = item.createdAt ? Date.parse(item.createdAt) : NaN
    const dateObj = Number.isFinite(rawTs) ? new Date(rawTs) : new Date()
    const periodKey =
      granularity === 'daily' ? dateObj.toISOString().slice(0, 10) : getIsoWeekStart(dateObj)
    const label = granularity === 'daily' ? periodKey.slice(5) : `Wk ${periodKey.slice(5)}`
    const existing = map.get(periodKey)
    if (existing) {
      existing.totalCount += 1
      if (item.source === 'vault') existing.vaultCount += 1
      else existing.watchlistCount += 1
    } else {
      map.set(periodKey, {
        periodKey,
        label,
        totalCount: 1,
        vaultCount: item.source === 'vault' ? 1 : 0,
        watchlistCount: item.source === 'watchlist' ? 1 : 0,
      })
    }
  }
  return Array.from(map.values())
    .sort((a, b) => a.periodKey.localeCompare(b.periodKey))
    .slice(-24)
}

export const buildPrefixClusterReport = (
  profiles: WalletAddressProfile[],
  prefixLength: number = 3
): PrefixClusterReport => {
  const safeN = Math.min(6, Math.max(1, Math.round(prefixLength)))
  const evmOrHex = profiles.filter((p) => p.isEvmHex && p.normalizedBody.length >= safeN)
  const M = evmOrHex.length
  const bucketSpace = Math.pow(16, safeN)
  const pBucket = 1 / bucketSpace
  const expectedPerBucket = M * pBucket
  const stdDev = Math.sqrt(Math.max(1e-9, M * pBucket * (1 - pBucket)))
  // Statistical elevation threshold: > expected + 3*sigma and at least 2 wallets sharing the prefix
  const thresholdCount = Math.max(2, Math.ceil(expectedPerBucket + 3 * stdDev + (expectedPerBucket < 0.05 ? 0.5 : 1)))

  const groups = new Map<string, { ids: string[]; labels: string[] }>()
  for (const p of evmOrHex) {
    const pref = p.normalizedBody.slice(0, safeN).toUpperCase()
    const existing = groups.get(pref)
    if (existing) {
      existing.ids.push(p.id)
      existing.labels.push(p.label)
    } else {
      groups.set(pref, { ids: [p.id], labels: [p.label] })
    }
  }

  const guardReferenceNote =
    `Reference: Tier-1 RNG-fault guard (checkRawEntropyTier1 / '${RNG_GUARD_REASON_REF}' in @/lib/guards) inspects raw entropy bytes for constant/sequential/bit-run skew; in derived addresses, a prefix cluster above the uniform 1/${bucketSpace.toLocaleString('en-US')} expectation is noted for awareness (commonly caused by intentional vanity prefix matching or imported batches).`

  const clusters: PrefixClusterItem[] = []
  let elevatedClusterCount = 0

  for (const [prefix, rec] of groups.entries()) {
    if (rec.ids.length < 2 && M > 12) continue
    const count = rec.ids.length
    const zScore = stdDev > 0 ? (count - expectedPerBucket) / stdDev : 0
    const isStatisticallyElevated = count >= thresholdCount
    if (isStatisticallyElevated) elevatedClusterCount += 1

    clusters.push({
      prefix: `0x${prefix}`,
      count,
      expectedCount: Number(expectedPerBucket.toFixed(4)),
      zScore: Number(zScore.toFixed(2)),
      isStatisticallyElevated,
      walletIds: rec.ids,
      walletLabels: rec.labels,
      guardNote: isStatisticallyElevated
        ? `Note: ${count} wallets share prefix 0x${prefix} (expected ${expectedPerBucket.toFixed(3)} under uniform 1/${bucketSpace.toLocaleString('en-US')}, z=${zScore.toFixed(1)}). Consistent with vanity prefix filtering or see @/lib/guards Tier-1 RNG-fault guard (${RNG_GUARD_REASON_REF}).`
        : null,
    })
  }

  clusters.sort((a, b) => b.count - a.count || a.prefix.localeCompare(b.prefix))

  return {
    prefixLength: safeN,
    totalEvaluated: M,
    bucketSpace,
    expectedPerBucket: Number(expectedPerBucket.toFixed(4)),
    thresholdCount,
    clusters: clusters.slice(0, 24),
    elevatedClusterCount,
    guardReferenceNote,
  }
}

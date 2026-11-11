// lib/wallet-analytics-types.ts — Domain types, constants, and curated hex/leet vocabulary for Wallet Address & Character Analytics
import type { PersistedBalanceSnapshot } from '@/types/wallet'

export type AnalyticsScopeMode = 'mine' | 'run-results' | 'all' | 'vault' | 'watchlist' | 'batch' | 'selected'
export type AnalyticsChainFilter = 'all' | 'evm' | 'non-evm'
export type NgramLength = 1 | 2 | 3 | 4
export type CreatedAtGranularity = 'daily' | 'weekly'
export type WalletFundingState = 'funded' | 'watch' | 'not_checked' | 'checked_zero'

export type TraitKind =
  | 'repeat'
  | 'sequence_asc'
  | 'sequence_desc'
  | 'palindrome'
  | 'mirror_ends'
  | 'same_ends'
  | 'leet_word'
  | 'leading_zeros'
  | 'numeric_heavy'
  | 'alpha_heavy'
  | 'alternating'
  | 'checksum_uniform'
  | 'leet_word_uniform_checksum'

export interface HighlightSpan {
  start: number
  end: number
}

export interface WalletSpecialTrait {
  id: string
  kind: TraitKind
  label: string
  matchedText: string
  startIndex: number
  endIndex: number
  rarityPoints: number
  probabilityOneIn: number
  probabilityReadout: string
  description: string
}

export interface TokenCohortStat {
  token: string
  displayLabel: string
  length: NgramLength
  isPositional: boolean
  positionIndex: number | null
  walletCount: number
  coverageRatio: number
  ownerWalletIds: string[]
  ownerLabels: string[]
  spansByWalletId: Record<string, HighlightSpan[]>
}

export interface PositionalSlotStat {
  position: number
  countsByChar: Record<string, number>
  dominantChar: string
  dominantCount: number
  dominantRatio: number
  isUnanimous: boolean
  distinctCharsAtSlot: number
}

export interface AnalyzableWalletInput {
  id: string
  label: string
  address: string
  chain: string
  chainFamily: string
  source: 'vault' | 'watchlist'
  createdAt?: string
  hasSecret?: boolean
  tracked?: boolean
  balance?: PersistedBalanceSnapshot | null
  balances?: Record<string, PersistedBalanceSnapshot>
  batchId?: string
  batchTag?: string
  tags?: string[]
}

export interface WalletAddressProfile {
  id: string
  label: string
  address: string
  prefix: string
  normalizedBody: string
  rawBody: string
  isEvmHex: boolean
  chain: string
  chainFamily: string
  source: 'vault' | 'watchlist'
  createdAt: string | null
  fundingState: WalletFundingState
  batchId: string | null
  batchTag: string | null
  charLength: number
  digitCount: number
  letterCount: number
  digitRatio: number
  uppercaseCount: number
  lowercaseCount: number
  leadingZeroNibbles: number
  leadingZeroBytes: number
  calldataZeroBytes: number
  shannonEntropy: number
  distinctCharCount: number
  mostFrequentChar: { char: string; count: number }
  charCounts: Array<{ char: string; count: number }>
  missingHexChars: string[]
  uniqueOneOfOneTokens: string[]
  traits: WalletSpecialTrait[]
  specialnessScore: number
  traitProbabilityOneIn: number
  traitProbabilityReadout: string
  balance?: PersistedBalanceSnapshot | null
  balances?: Record<string, PersistedBalanceSnapshot>
}

export interface CharCountEntry {
  char: string
  count: number
}

export interface CharFrequencyItem {
  char: string
  isDigit: boolean
  totalOccurrences: number
  frequencyRatio: number
  walletsContainingCount: number
  walletCoverageRatio: number
}

export interface CreatedAtBucket {
  periodKey: string
  label: string
  totalCount: number
  vaultCount: number
  watchlistCount: number
}

export interface ChainFamilyStat {
  family: 'evm' | 'bitcoin' | 'solana' | 'tron' | 'other'
  label: string
  count: number
  ratio: number
  colorHex: string
}

export interface FundingRatioBreakdown {
  fundedCount: number
  watchCount: number
  notCheckedCount: number
  checkedZeroCount: number
  totalCount: number
  fundedRatio: number
  watchRatio: number
  notCheckedRatio: number
}

export interface PrefixClusterItem {
  prefix: string
  count: number
  expectedCount: number
  zScore: number
  isStatisticallyElevated: boolean
  walletIds: string[]
  walletLabels: string[]
  guardNote: string | null
}

export interface PrefixClusterReport {
  prefixLength: number
  totalEvaluated: number
  bucketSpace: number
  expectedPerBucket: number
  thresholdCount: number
  clusters: PrefixClusterItem[]
  elevatedClusterCount: number
  guardReferenceNote: string
}

export interface CohortAnalyticsReport {
  scopedCount: number
  evmCount: number
  nonEvmCount: number
  profiles: WalletAddressProfile[]
  sharedByAllByLength: Record<NgramLength, TokenCohortStat[]>
  onlyOneHasByLength: Record<NgramLength, TokenCohortStat[]>
  topSharedByLength: Record<NgramLength, TokenCohortStat[]>
  positionalSharedByAll: TokenCohortStat[]
  positionalOnlyOneHas: TokenCohortStat[]
  missingFromAllHexChars: string[]
  charDistribution: CharFrequencyItem[]
  positionalHeatmap: PositionalSlotStat[]
  highestCollisionSlots: PositionalSlotStat[]
  meanEntropy: number
  meanDigitRatio: number
  totalLeadingZeroAddresses: number
  totalCalldataZeroBytes: number
  traitCountsByKind: Record<TraitKind, number>
  topSpecialWallet: WalletAddressProfile | null
  chainFamilyBreakdown: ChainFamilyStat[]
  fundingBreakdown: FundingRatioBreakdown
  defaultPrefixClusterReport: PrefixClusterReport
}

export const HEX_ALPHABET: readonly string[] = [
  '0', '1', '2', '3', '4', '5', '6', '7',
  '8', '9', 'a', 'b', 'c', 'd', 'e', 'f',
]

export { CURATED_HEX_WORDS } from '@/lib/wallet-analytics-vocabulary'


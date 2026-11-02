// lib/wallet-analytics-types.ts — Domain types, constants, and curated hex/leet vocabulary for Wallet Address & Character Analytics
import type { PersistedBalanceSnapshot } from '@/types/wallet'

export type AnalyticsScopeMode = 'all' | 'vault' | 'watchlist' | 'batch' | 'selected'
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
  missingHexChars: string[]
  uniqueOneOfOneTokens: string[]
  traits: WalletSpecialTrait[]
  specialnessScore: number
  traitProbabilityOneIn: number
  traitProbabilityReadout: string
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

export const CURATED_HEX_WORDS: ReadonlyArray<{ word: string; meaning: string; points: number }> = [
  { word: 'deadbeef', meaning: 'Classic DEADBEEF magic hex', points: 45 },
  { word: 'cafebabe', meaning: 'Java class magic CAFEBABE', points: 45 },
  { word: 'c0ffee', meaning: 'Leet COFFEE (c0ffee)', points: 32 },
  { word: 'defaced', meaning: 'Hex word DEFACED', points: 32 },
  { word: 'facade', meaning: 'Hex word FACADE', points: 30 },
  { word: 'decade', meaning: 'Hex word DECADE', points: 30 },
  { word: 'efface', meaning: 'Hex word EFFACE', points: 28 },
  { word: 'accede', meaning: 'Hex word ACCEDE', points: 28 },
  { word: '7e51a', meaning: 'Leet TESLA (7e51a)', points: 26 },
  { word: 'dead', meaning: 'Hex word DEAD', points: 18 },
  { word: 'beef', meaning: 'Hex word BEEF', points: 18 },
  { word: 'cafe', meaning: 'Hex word CAFE', points: 18 },
  { word: 'babe', meaning: 'Hex word BABE', points: 18 },
  { word: 'face', meaning: 'Hex word FACE', points: 18 },
  { word: 'fade', meaning: 'Hex word FADE', points: 18 },
  { word: 'feed', meaning: 'Hex word FEED', points: 18 },
  { word: 'deaf', meaning: 'Hex word DEAF', points: 16 },
  { word: 'deed', meaning: 'Hex word DEED', points: 16 },
  { word: 'bead', meaning: 'Hex word BEAD', points: 16 },
  { word: 'cede', meaning: 'Hex word CEDE', points: 16 },
  { word: '1337', meaning: 'Leet 1337 (Elite)', points: 20 },
  { word: 'c0de', meaning: 'Leet CODE (c0de)', points: 18 },
  { word: 'f00d', meaning: 'Leet FOOD (f00d)', points: 18 },
  { word: 'd00d', meaning: 'Leet DOOD (d00d)', points: 18 },
  { word: 'def1', meaning: 'Leet DEFI (def1)', points: 18 },
  { word: 'baad', meaning: 'Hex word BAAD', points: 16 },
  { word: 'dada', meaning: 'Hex word DADA', points: 16 },
  { word: 'b00b', meaning: 'Mirror Leet B00B', points: 16 },
]

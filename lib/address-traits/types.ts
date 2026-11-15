// lib/address-traits/types.ts — Canonical types for unified trait detection, cohort uniqueness, rarity drift, and feasibility ranking
import type { FeasibilityBand, FeasibilityResult } from '@/lib/vanity-positions/types'
import type { VanityPatternInput } from '@/lib/vanity-rules'
import type { TraitKind, WalletSpecialTrait } from '@/lib/wallet-analytics-types'

export type { TraitKind, WalletSpecialTrait }

export interface TraitHit extends WalletSpecialTrait {
  signatureKey: string
  isSearchable: boolean
  pattern: VanityPatternInput | null
}

export interface TraitDetectOptions {
  chainFamily?: string
  includeComposition?: boolean
}

export interface TraitSpeedCalibration {
  speed: number
  source: 'measured-benchmark' | 'recent-run' | 'baseline-fallback'
  updatedAt: string | null
}

export interface CohortWalletRecord {
  id: string
  label: string
  address: string
  chainFamily?: string
  createdAt?: string | null
}

export interface CohortSignatureStat {
  signatureKey: string
  kind: TraitKind
  label: string
  sampleMatchedText: string
  isSearchable: boolean
  probabilityOneIn: number
  walletCount: number
  totalWallets: number
  coverageRatio: number
  exclusivityLabel: string
  ownerWalletIds: string[]
  ownerLabels: string[]
  samplePattern: VanityPatternInput | null
}

export interface CohortCategoryStat {
  kind: TraitKind
  title: string
  walletCount: number
  hitCount: number
  distinctSignatures: number
  uniqueOneOfOneSignatures: number
}

export interface CohortTraitIndex {
  totalWallets: number
  signatureStats: Record<string, CohortSignatureStat>
  sortedSignatures: CohortSignatureStat[]
  categoryStats: Record<TraitKind, CohortCategoryStat>
  totalHits: number
  totalUniqueSignatures: number
}

export type FeasibilityQuadrant = 'high-value' | 'trivial-quirk' | 'rare-luck' | 'impractical'

export interface RankedTraitHit {
  hit: TraitHit
  rankIndex: number
  score: number
  cohortCount: number
  totalCohortWallets: number
  isUniqueInCohort: boolean
  isNovelToCohort: boolean
  cohortRarityScore: number
  exclusivityLabel: string
  feasibility: FeasibilityResult
  feasibilityWeight: number
  quadrant: FeasibilityQuadrant
  quadrantLabel: string
  speedCalibration: TraitSpeedCalibration
}

export interface TraitRankContext {
  cohortIndex?: CohortTraitIndex
  speed?: number
  speedCalibration?: TraitSpeedCalibration
  searchableOnly?: boolean
  attemptsCap?: number
}

export type DriftMomentum = 'emerging' | 'steady' | 'exhausted'

export interface DriftRunRecord {
  id: string
  timestamp: string
  source?: 'vanity' | 'wordlist' | string
  patternSummary: string
  mode: string
  attempts: number
  durationMs?: number
  speed: number
  matchCount: number
  savedCount?: number
}

export interface DriftWindowSummary {
  id: string
  label: string
  kind: 'timestamp' | 'run'
  timestamp: string
  sampleCount: number
  sourceLabel: string
  meanProbabilityOneIn: number
  medianProbabilityOneIn: number
  maxProbabilityOneIn: number
  cohortNovelRate: number
  topTraitLabel: string | null
  runId?: string
}

export interface CategoryDriftItem {
  kind: TraitKind
  title: string
  earlyRate: number
  recentRate: number
  earlyMeanOneIn: number
  recentMeanOneIn: number
  earlyHits: number
  recentHits: number
  deltaRatio: number
  momentum: DriftMomentum
  note: string
}

export interface RarityDriftReport {
  timelineWindows: DriftWindowSummary[]
  runWindows: DriftWindowSummary[]
  earlyVsRecent: {
    earlyLabel: string
    recentLabel: string
    earlyCount: number
    recentCount: number
    earlyMeanOneIn: number
    recentMeanOneIn: number
    rarityDeltaPct: number
    driftDirection: 'rarer' | 'commoner' | 'flat'
    cohortNovelRateRecent: number
  }
  categoryDrift: CategoryDriftItem[]
  hasTimestampData: boolean
  hasRunData: boolean
}

export interface FeasibilityCrossRefItem {
  signatureKey: string
  label: string
  kind: TraitKind
  isSearchable: boolean
  probabilityOneIn: number
  cohortCount: number
  totalWallets: number
  isUniqueInCohort: boolean
  estimatedSeconds: number
  formattedTime: string
  band: FeasibilityBand
  quadrant: FeasibilityQuadrant
  quadrantLabel: string
  pattern: VanityPatternInput | null
}

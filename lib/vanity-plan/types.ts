// lib/vanity-plan/types.ts — Types for Vanity Address Plan generation, per-kind feasibility, and run modes
import type { FeasibilityResult, PositionStrategy } from '@/lib/vanity-positions'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'

export type VanityPlanKind =
  | 'prefix'
  | 'suffix'
  | 'both'
  | 'fixed-positions'
  | 'contains'
  | 'traits'

export type VanityPlanRunMode = 'together' | 'one-by-one'

export interface AddressPlanItemConfig {
  enabledKinds: readonly VanityPlanKind[]
  prefixLen?: number
  suffixLen?: number
  bothPrefixLen?: number
  bothSuffixLen?: number
  fixedCount?: number
  fixedStrategy?: PositionStrategy
  fixedBlockStart?: number
  fixedManualSlots?: readonly number[]
  containsLen?: number
  containsOffset?: number
  targetMatches?: number
  caseSensitive?: boolean
  addressLabel?: string
}

export type TypesPerAddressEntry = AddressPlanItemConfig | readonly VanityPlanKind[]
export type TypesPerAddressMap = Record<string, TypesPerAddressEntry>

export interface BuildPlanOptions {
  speed?: number
  attemptsCap?: number
  allWallets?: readonly string[]
  includeBlockedOver9?: boolean
  groupByAddress?: boolean
}

export interface PlannedVanityPattern extends VanityPatternInput {
  sourceAddress: string
  sourceShort: string
  sourceLabel?: string
  patternKind: VanityPlanKind
  batchTag: string
  feasibility: FeasibilityResult
}

export interface VanityPlanCombinedEstimate {
  combinedProbability: number
  combinedExpectedAttempts: number
  combinedTimeSeconds: number
  combinedFormattedTime: string
  hardestPattern: PlannedVanityPattern | null
}

export interface VanityPlanBuildResult {
  patterns: PlannedVanityPattern[]
  targetGroups?: VanityTargetGroup[]
  rawCandidateCount: number
  dedupedCount: number
  cappedCount: number
  wasCapped: boolean
  combined: VanityPlanCombinedEstimate
  chipFeasibilityByAddress: Record<string, Record<VanityPlanKind, FeasibilityResult>>
}

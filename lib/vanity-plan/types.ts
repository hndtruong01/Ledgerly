// lib/vanity-plan/types.ts — Types for Vanity Address Plan generation, per-kind parameters, slot allocation, overlap, and odds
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

export type PlanFixedStyle = 'inner' | 'spread' | 'random' | 'custom' | PositionStrategy
export type PlanContainsMode = 'middle' | 'random'
export type PlanOverlapMode = 'avoid' | 'up-to' | 'allow'
export type PlanSlotRole = 'prefix' | 'suffix' | 'both' | 'contains' | 'fixed' | 'free'

export interface VanityPlanTypeParams {
  prefixLen: number
  suffixLen: number
  bothPrefixLen: number
  bothSuffixLen: number
  fixedCount: number
  fixedStrategy: PlanFixedStyle
  fixedSeed: number
  fixedManualSlots: number[]
  containsLen: number
  containsMode: PlanContainsMode
  containsSeed: number
  overlapMode: PlanOverlapMode
  overlapMaxPercent: number
}

export interface PlanSlotInfo {
  slot: number
  char: string
  role: PlanSlotRole
  occupiedBy: VanityPlanKind[]
}

export interface AddressPlanSlotAllocation {
  address: string
  occupiedSlots: number[]
  containsSlots: number[]
  containsOffset: number | null
  fixedSlots: number[]
  freeSlots: number[]
  slots: PlanSlotInfo[]
  requestedFixedCount: number
  actualFixedCount: number
  wasFixedClamped: boolean
  skippedCustomOverlapSlots: number[]
  clampNote?: string
  skipNote?: string
}

export interface AddressPlanPerAddressOdds {
  patternCount: number
  combinedProbability: number
  expectedAttempts: number
  formattedTime: string
  note?: string
}

export interface AddressPlanItemConfig {
  enabledKinds: readonly VanityPlanKind[]
  prefixLen?: number
  suffixLen?: number
  bothPrefixLen?: number
  bothSuffixLen?: number
  fixedCount?: number
  fixedStrategy?: PlanFixedStyle
  fixedSeed?: number
  fixedBlockStart?: number
  fixedManualSlots?: readonly number[]
  containsLen?: number
  containsMode?: PlanContainsMode
  containsSeed?: number
  containsOffset?: number
  overlapMode?: PlanOverlapMode
  overlapMaxPercent?: number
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
  planSlots?: readonly number[]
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
  droppedDuplicatesCount: number
  droppedSubsetsCount: number
  droppedCount: number
  wasCapped: boolean
  combined: VanityPlanCombinedEstimate
  chipFeasibilityByAddress: Record<string, Record<VanityPlanKind, FeasibilityResult>>
  perAddressOddsByAddress: Record<string, AddressPlanPerAddressOdds>
  slotAllocationByAddress: Record<string, AddressPlanSlotAllocation>
}

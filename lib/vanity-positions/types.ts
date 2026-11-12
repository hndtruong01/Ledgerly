// lib/vanity-positions/types.ts — Shared types for vanity position selector & feasibility
import type { FixedPositionMap } from '@/lib/vanity-fixed-positions'
import type { VanityPatternInput } from '@/lib/vanity-rules'

export type PositionStrategy =
  | 'smart'
  | 'ends'
  | 'spread'
  | 'block'
  | 'random'
  | 'manual'

export type FeasibilityBand = 'green' | 'yellow' | 'red'
export type FeasibilityLabel = 'Feasible' | 'Hard' | 'Unrealistic'

export interface PositionalFrequencyTable {
  [slot: number]: { [char: string]: number }
}

export interface PositionalContext {
  wallets?: readonly string[]
  frequencyTable?: PositionalFrequencyTable
  caseSensitive?: boolean
  manualSlots?: readonly number[]
  blockStart?: number
  randomFn?: () => number
  speed?: number
  attemptsCap?: number
  confirmed?: boolean
}

export interface SmartScoreBreakdown {
  endsVisibility: number
  digitPreference: number
  uniqueness: number
  mixBonus: number
  total: number
}

export interface FeasibilityResult {
  tries: number
  timeSeconds: number
  formattedTime: string
  probability: number
  band: FeasibilityBand
  label: FeasibilityLabel
  positionCount: number
  blocked: boolean
  warning?: string
}

export interface SelectPositionsResult {
  positions: FixedPositionMap
  pattern: VanityPatternInput
  smartScore: SmartScoreBreakdown
  feasibility: FeasibilityResult
  slots: number[]
}

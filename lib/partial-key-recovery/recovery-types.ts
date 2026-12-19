// lib/partial-key-recovery/recovery-types.ts — Types for Partial Key Recovery combinadics, sharding, and resumption
export type KeyGranularity = 'nibble' | 'byte'

export interface BlankSlot {
  readonly slotIndex: number
  readonly charOffset: number
  readonly charLength: number
  readonly radix: number
}

export interface ParsedKeyTemplate {
  readonly rawTemplate: string
  readonly normalizedTemplate: string
  readonly granularity: KeyGranularity
  readonly slots: readonly BlankSlot[]
  readonly blankCount: number
  readonly knownCount: number
  readonly totalCombinations: bigint
  readonly isValid: boolean
  readonly error: string | null
}

export interface KeyRecoveryShard {
  readonly shardIndex: number
  readonly totalShards: number
  readonly startIndex: bigint
  readonly endIndex: bigint
  readonly totalKeys: bigint
}

export interface KeyRecoveryCursor {
  readonly shardIndex: number
  readonly startIndex: bigint
  readonly endIndex: bigint
  readonly currentOffset: bigint
  readonly evaluatedCount: bigint
  readonly isExhausted: boolean
}

export interface KeyRecoverySpeedEstimate {
  readonly totalCombinations: bigint
  readonly remainingCombinations: bigint
  readonly keysPerSec: number
  readonly estimatedSeconds: number
  readonly formattedDuration: string
  readonly formattedCombinations: string
}

export interface ContiguousBlankRange {
  readonly isContiguous: boolean
  readonly startCharOffset: number
  readonly charLength: number
  readonly totalCombinations: bigint
  readonly trailingKnownNibbles: number
  readonly stride: bigint
  readonly baseScalar: bigint
}

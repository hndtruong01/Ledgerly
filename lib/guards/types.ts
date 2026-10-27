// lib/guards/types.ts — Shared interfaces and types for generation entropy guards and metrics
export type GuardTier = 1 | 2 | 3

export type GuardRejectReason =
  | 'rng_fault_constant'
  | 'rng_fault_sequential'
  | 'rng_fault_popcount'
  | 'rng_fault_bit_run'
  | 'rng_fault_low_entropy'
  | 'all_words_identical'
  | 'ascending_index_run'
  | 'descending_index_run'
  | 'repeated_half_blocks'
  | 'repeated_words'
  | 'raw_key_zero'
  | 'raw_key_above_order'
  | 'raw_key_below_min'
  | 'raw_key_repeated_byte'
  | 'public_blocklist_match'
  | 'duplicate_address'

export interface EntropyGuardResult {
  accepted: boolean
  reason?: GuardRejectReason
  message?: string
  isRngFault?: boolean
  tier?: GuardTier
}

export interface GuardMetrics {
  generated: number
  rejected: number
  accepted: number
  acceptRate: number
  entropyLossBits: number
  rejectionCounts: Record<string, number>
  lastRngFault: string | null
}

export interface GuardOptions {
  allowRepeatedWords?: boolean
  customPool?: string[]
  savedAddresses?: Set<string>
  sessionAddresses?: Set<string>
  maxEntropyLossWarningBits?: number
  maxEntropyLossBlockBits?: number
}

export const createInitialGuardMetrics = (): GuardMetrics => ({
  generated: 0,
  rejected: 0,
  accepted: 0,
  acceptRate: 1.0,
  entropyLossBits: 0,
  rejectionCounts: {},
  lastRngFault: null,
})

export const computeEntropyLossBits = (acceptRate: number): number => {
  if (acceptRate <= 0) return 32
  if (acceptRate >= 1.0) return 0
  return -Math.log2(acceptRate)
}

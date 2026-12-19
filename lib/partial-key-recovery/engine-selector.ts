// lib/partial-key-recovery/engine-selector.ts — Deterministic routing between Linear Stepper, BSGS (<=32-bit), and Pollard's Kangaroo
import type { RecoveryEngineMode } from './history-types'
import type { ContiguousBlankRange } from './recovery-types'

export const BSGS_MAX_BITS = 32
export const BSGS_MAX_COMBINATIONS = BigInt(1) << BigInt(BSGS_MAX_BITS)
export const BSGS_MAX_BABY_STEPS = 65_536
const BYTES_PER_BABY_ENTRY = 96

export interface EngineSelectionResult {
  readonly mode: RecoveryEngineMode
  readonly rangeBits: number
  readonly babySteps: number
  readonly maxGiantSteps: number
  readonly estMemoryKb: number
  readonly reason: string
}

export const bigIntCeilSqrt = (n: bigint): bigint => {
  if (n <= BigInt(0)) return BigInt(0)
  if (n === BigInt(1)) return BigInt(1)
  let x = n
  let y = (x + BigInt(1)) >> BigInt(1)
  while (y < x) {
    x = y
    y = (x + n / x) >> BigInt(1)
  }
  return x * x < n ? x + BigInt(1) : x
}

export const computeRangeBits = (totalCombinations: bigint): number => {
  if (totalCombinations <= BigInt(1)) return 0
  let v = totalCombinations - BigInt(1)
  let bits = 0
  while (v > BigInt(0)) {
    v >>= BigInt(1)
    bits += 1
  }
  return bits
}

export const estimateBsgsParams = (
  totalCombinations: bigint,
): { babySteps: number; maxGiantSteps: number; estMemoryKb: number } => {
  if (totalCombinations <= BigInt(0)) return { babySteps: 0, maxGiantSteps: 0, estMemoryKb: 0 }
  const m = bigIntCeilSqrt(totalCombinations)
  const giant = (totalCombinations + m - BigInt(1)) / m
  const babySteps = Number(m)
  const maxGiantSteps = Number(giant)
  const estMemoryKb = Math.max(1, Math.ceil((babySteps * BYTES_PER_BABY_ENTRY) / 1024))
  return { babySteps, maxGiantSteps, estMemoryKb }
}

export const selectRecoveryEngine = (
  contiguousRange: ContiguousBlankRange | null,
  targetPublicKey: string,
): EngineSelectionResult => {
  const hasPubKey = targetPublicKey.trim().length > 0
  if (!contiguousRange || !contiguousRange.isContiguous) {
    return {
      mode: 'linear',
      rangeBits: contiguousRange ? computeRangeBits(contiguousRange.totalCombinations) : 0,
      babySteps: 0,
      maxGiantSteps: 0,
      estMemoryKb: 0,
      reason: 'Scattered blanks · batched-affine linear search',
    }
  }

  const rangeBits = computeRangeBits(contiguousRange.totalCombinations)
  if (!hasPubKey) {
    return {
      mode: 'linear',
      rangeBits,
      babySteps: 0,
      maxGiantSteps: 0,
      estMemoryKb: 0,
      reason: `Contiguous ${rangeBits}-bit range · add Public Key or TX hash for ${rangeBits <= BSGS_MAX_BITS ? 'BSGS' : 'Kangaroo'}`,
    }
  }

  if (contiguousRange.totalCombinations <= BSGS_MAX_COMBINATIONS) {
    const params = estimateBsgsParams(contiguousRange.totalCombinations)
    const mb = (params.estMemoryKb / 1024).toFixed(params.estMemoryKb >= 1024 ? 1 : 2)
    return {
      mode: 'bsgs',
      rangeBits,
      babySteps: params.babySteps,
      maxGiantSteps: params.maxGiantSteps,
      estMemoryKb: params.estMemoryKb,
      reason: `Deterministic BSGS · ${rangeBits}-bit range · ${params.babySteps.toLocaleString()} baby steps (~${mb} MB RAM)`,
    }
  }

  return {
    mode: 'kangaroo',
    rangeBits,
    babySteps: 0,
    maxGiantSteps: 0,
    estMemoryKb: 0,
    reason: `Pollard's Kangaroo · ${rangeBits}-bit range exceeds ${BSGS_MAX_BITS}-bit BSGS cap (low RAM)`,
  }
}

// lib/wordlist-sequential/feistel.ts — Full-cycle balanced Feistel permutation over [0, total) with cycle-walking and exact inverse
const ZERO = BigInt(0)
const ONE = BigInt(1)
const TWO = BigInt(2)
const MASK_64 = (ONE << BigInt(64)) - ONE

const GOLDEN_GAMMA = BigInt('0x9e3779b97f4a7c15')
const MIX_C1 = BigInt('0xbf58476d1ce4e5b9')
const MIX_C2 = BigInt('0x94d049bb133111eb')
const SHIFT_30 = BigInt(30)
const SHIFT_27 = BigInt(27)
const SHIFT_31 = BigInt(31)
const SHIFT_64 = BigInt(64)

const FEISTEL_ROUNDS = 4
const DEFAULT_FEISTEL_SEED = 0x6c656467

/**
 * Computes the smallest half-block bit width k >= 1 such that 2^(2k) >= rangeTotal.
 */
export const computeHalfBlockBits = (rangeTotal: bigint): number => {
  if (rangeTotal <= ONE) return 1
  let totalBits = 0
  let temp = rangeTotal - ONE
  while (temp > ZERO) {
    totalBits += 1
    temp >>= ONE
  }
  const evenBits = totalBits % 2 === 0 ? totalBits : totalBits + 1
  return Math.max(1, evenBits / 2)
}

const splitMix64 = (input: bigint): bigint => {
  let z = (input + GOLDEN_GAMMA) & MASK_64
  z = ((z ^ (z >> SHIFT_30)) * MIX_C1) & MASK_64
  z = ((z ^ (z >> SHIFT_27)) * MIX_C2) & MASK_64
  return (z ^ (z >> SHIFT_31)) & MASK_64
}

/**
 * Deterministic wide pseudo-random round function producing halfBits bits from right-half R, round index, and seed.
 */
const feistelRoundFunction = (
  right: bigint,
  round: number,
  seed: number,
  halfBits: number,
  halfMask: bigint,
): bigint => {
  const seedBig = BigInt(seed >>> 0)
  const roundBig = BigInt((round + 1) * 0x85ebca6b)
  const low64 = right & MASK_64
  const mid64 = (right >> SHIFT_64) & MASK_64
  const high64 = (right >> (SHIFT_64 * TWO)) & MASK_64

  const baseMix = splitMix64(low64 ^ ( mid64 * MIX_C1 ) ^ ( high64 * MIX_C2 ) ^ ( seedBig << BigInt(16) ) ^ roundBig)
  if (halfBits <= 64) {
    return baseMix & halfMask
  }
  const blocksNeeded = Math.ceil(halfBits / 64)
  let acc = baseMix
  let state = baseMix ^ mid64 ^ roundBig
  for (let b = 1; b < blocksNeeded; b += 1) {
    state = splitMix64(state + BigInt(b) + high64)
    acc = (acc << SHIFT_64) | state
  }
  return acc & halfMask
}

const feistelBlockForward = (
  value: bigint,
  halfBits: number,
  halfMask: bigint,
  seed: number,
): bigint => {
  const shift = BigInt(halfBits)
  let left = (value >> shift) & halfMask
  let right = value & halfMask
  for (let r = 0; r < FEISTEL_ROUNDS; r += 1) {
    const f = feistelRoundFunction(right, r, seed, halfBits, halfMask)
    const nextLeft = right
    const nextRight = (left ^ f) & halfMask
    left = nextLeft
    right = nextRight
  }
  return (left << shift) | right
}

const feistelBlockBackward = (
  value: bigint,
  halfBits: number,
  halfMask: bigint,
  seed: number,
): bigint => {
  const shift = BigInt(halfBits)
  let left = (value >> shift) & halfMask
  let right = value & halfMask
  for (let r = FEISTEL_ROUNDS - 1; r >= 0; r -= 1) {
    const prevRight = left
    const f = feistelRoundFunction(prevRight, r, seed, halfBits, halfMask)
    const prevLeft = (right ^ f) & halfMask
    left = prevLeft
    right = prevRight
  }
  return (left << shift) | right
}

/**
 * Full-cycle Feistel permutation over [0, rangeTotal) mapping a visit index to a cursor offset.
 * Uses cycle-walking so every output stays strictly within [0, rangeTotal).
 */
export const feistelPermute = (
  visitIndex: bigint,
  rangeTotal: bigint,
  seed: number = DEFAULT_FEISTEL_SEED,
): bigint => {
  if (rangeTotal <= ZERO) {
    throw new RangeError('rangeTotal must be positive')
  }
  if (visitIndex < ZERO || visitIndex >= rangeTotal) {
    throw new RangeError('visitIndex out of range [0, rangeTotal)')
  }
  if (rangeTotal === ONE) return ZERO

  const halfBits = computeHalfBlockBits(rangeTotal)
  const halfMask = (ONE << BigInt(halfBits)) - ONE
  let current = visitIndex
  do {
    current = feistelBlockForward(current, halfBits, halfMask, seed)
  } while (current >= rangeTotal)
  return current
}

/**
 * Exact inverse of feistelPermute over [0, rangeTotal), mapping a cursor offset back to its visit index.
 */
export const feistelUnpermute = (
  cursorOffset: bigint,
  rangeTotal: bigint,
  seed: number = DEFAULT_FEISTEL_SEED,
): bigint => {
  if (rangeTotal <= ZERO) {
    throw new RangeError('rangeTotal must be positive')
  }
  if (cursorOffset < ZERO || cursorOffset >= rangeTotal) {
    throw new RangeError('cursorOffset out of range [0, rangeTotal)')
  }
  if (rangeTotal === ONE) return ZERO

  const halfBits = computeHalfBlockBits(rangeTotal)
  const halfMask = (ONE << BigInt(halfBits)) - ONE
  let current = cursorOffset
  do {
    current = feistelBlockBackward(current, halfBits, halfMask, seed)
  } while (current >= rangeTotal)
  return current
}

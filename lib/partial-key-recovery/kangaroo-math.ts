// lib/partial-key-recovery/kangaroo-math.ts — Pure secp256k1 Pollard's Kangaroo math for contiguous blank scalar ranges
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak256 } from 'viem'
import type { ContiguousBlankRange, ParsedKeyTemplate } from './recovery-types'

export const BASE_POINT = secp256k1.ProjectivePoint.BASE
export const CURVE_N = secp256k1.CURVE.n
const JUMP_COUNT = 32
const ONE = BigInt(1)
const ZERO = BigInt(0)

export interface KangarooJumpTable {
  readonly Gprime: typeof BASE_POINT
  readonly jumps: readonly bigint[]
  readonly jumpPoints: readonly (typeof BASE_POINT)[]
  readonly meanJump: bigint
  readonly dpMaskBits: number
  readonly dpMask: bigint
  readonly expectedSteps: number
}

export interface KangarooSolution {
  readonly scalarX: bigint
  readonly privateKeyBigInt: bigint
  readonly privateKeyHex: string
  readonly derivedAddress: string
}

const NOT_CONTIGUOUS: ContiguousBlankRange = {
  isContiguous: false,
  startCharOffset: -1,
  charLength: 0,
  totalCombinations: ZERO,
  trailingKnownNibbles: 0,
  stride: ONE,
  baseScalar: ZERO,
}

export const findContiguousBlankRange = (parsed: ParsedKeyTemplate): ContiguousBlankRange => {
  if (!parsed.isValid || parsed.slots.length === 0 || parsed.totalCombinations <= ONE) {
    return NOT_CONTIGUOUS
  }
  const sorted = [...parsed.slots].sort((a, b) => a.charOffset - b.charOffset)
  let expectedOffset = sorted[0].charOffset
  let totalCharLen = 0
  for (const slot of sorted) {
    if (slot.charOffset !== expectedOffset) return NOT_CONTIGUOUS
    expectedOffset += slot.charLength
    totalCharLen += slot.charLength
  }

  const startCharOffset = sorted[0].charOffset
  const trailingKnownNibbles = 64 - (startCharOffset + totalCharLen)
  const stride = BigInt(16) ** BigInt(trailingKnownNibbles)
  const zeroFilled = parsed.normalizedTemplate.replace(/[_?]/g, '0')
  const baseScalar = BigInt(`0x${zeroFilled}`)

  return {
    isContiguous: true,
    startCharOffset,
    charLength: totalCharLen,
    totalCombinations: parsed.totalCombinations,
    trailingKnownNibbles,
    stride,
    baseScalar,
  }
}

export const computeOptimalDpMaskBits = (width: bigint): number => {
  const numW = Number(width > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : width)
  const sqrtW = Math.max(16, Math.sqrt(Math.max(1, numW)))
  const raw = Math.floor(Math.log2(sqrtW / 4))
  return Math.max(4, Math.min(24, raw))
}

export const createKangarooJumpTable = (stride: bigint, width: bigint): KangarooJumpTable => {
  const Gprime = BASE_POINT.multiply(stride % CURVE_N)
  const numW = Number(width > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : width)
  const targetMean = Math.max(2, Math.floor(Math.sqrt(Math.max(4, numW)) / 2))
  const maxExp = Math.max(2, Math.min(48, Math.floor(Math.log2(targetMean * 2))))

  const jumps: bigint[] = []
  const jumpPoints: (typeof BASE_POINT)[] = []
  let sum = ZERO
  for (let i = 0; i < JUMP_COUNT; i += 1) {
    const exp = Math.max(0, Math.min(maxExp, Math.floor((i * maxExp) / JUMP_COUNT)))
    const extra = BigInt((i * 7 + 3) % Math.max(1, Math.min(16, Math.floor(targetMean / 4) + 1)))
    const step = (ONE << BigInt(exp)) + extra
    jumps.push(step)
    jumpPoints.push(Gprime.multiply(step % CURVE_N))
    sum += step
  }

  const meanJump = sum / BigInt(JUMP_COUNT)
  const dpMaskBits = computeOptimalDpMaskBits(width)
  const dpMask = (ONE << BigInt(dpMaskBits)) - ONE
  const expectedSteps = Math.max(64, Math.ceil(2.1 * Math.sqrt(Math.max(1, numW))))

  return { Gprime, jumps, jumpPoints, meanJump, dpMaskBits, dpMask, expectedSteps }
}

const pointToEvmAddress = (point: typeof BASE_POINT): string => {
  const aff = point.toAffine()
  const body = `${aff.x.toString(16).padStart(64, '0')}${aff.y.toString(16).padStart(64, '0')}`
  const hash = keccak256(`0x${body}` as `0x${string}`)
  return `0x${hash.slice(-40)}`.toLowerCase()
}

export const solveKangarooCollision = (
  tameDist: bigint,
  wildDist: bigint,
  range: ContiguousBlankRange,
  targetPoint: typeof BASE_POINT,
): KangarooSolution | null => {
  const rawDiff = (tameDist - wildDist) % CURVE_N
  const scalarX = rawDiff < ZERO ? rawDiff + CURVE_N : rawDiff
  if (scalarX < ZERO || scalarX >= range.totalCombinations) return null

  const candidate = (range.baseScalar + scalarX * range.stride) % CURVE_N
  if (candidate <= ZERO || candidate >= CURVE_N) return null

  const checkPoint = BASE_POINT.multiply(candidate)
  if (!checkPoint.equals(targetPoint)) return null

  return {
    scalarX,
    privateKeyBigInt: candidate,
    privateKeyHex: candidate.toString(16).padStart(64, '0'),
    derivedAddress: pointToEvmAddress(checkPoint),
  }
}

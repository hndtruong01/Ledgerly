// lib/partial-key-recovery/bsgs-math.ts — Deterministic secp256k1 Baby-Step Giant-Step math with batch inversion and exact point verification
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak256 } from 'viem'
import { BASE_POINT, CURVE_N } from './kangaroo-math'
import { parseSecp256k1PublicKey } from './public-key-resolver'
import type { ContiguousBlankRange } from './recovery-types'

const FIELD_P = secp256k1.CURVE.Fp.ORDER
const ZERO = BigInt(0)
const ONE = BigInt(1)
const ZERO_POINT = secp256k1.ProjectivePoint.ZERO

export type CurvePoint = typeof BASE_POINT

export interface BsgsSolution {
  readonly scalarX: bigint
  readonly privateKeyHex: string
  readonly derivedAddress: string
}

const modP = (a: bigint): bigint => {
  const r = a % FIELD_P
  return r < ZERO ? r + FIELD_P : r
}

const modInvP = (a: bigint): bigint => {
  let t = ZERO
  let newT = ONE
  let r = FIELD_P
  let newR = modP(a)
  while (newR !== ZERO) {
    const q = r / newR
    const nextT = t - q * newT
    t = newT
    newT = nextT
    const nextR = r - q * newR
    r = newR
    newR = nextR
  }
  return t < ZERO ? t + FIELD_P : t
}

export const batchProjectiveToAffineX = (points: readonly CurvePoint[]): bigint[] => {
  const n = points.length
  if (n === 0) return []
  const prefixZ = new Array<bigint>(n)
  let acc = ONE
  for (let i = 0; i < n; i += 1) {
    const pt = points[i]
    prefixZ[i] = acc
    if (pt.pz !== ZERO) acc = modP(acc * pt.pz)
  }
  let invAcc = modInvP(acc)
  const outX = new Array<bigint>(n).fill(ZERO)
  for (let i = n - 1; i >= 0; i -= 1) {
    const pt = points[i]
    if (pt.pz === ZERO) continue
    const invZ = modP(invAcc * prefixZ[i])
    invAcc = modP(invAcc * pt.pz)
    outX[i] = modP(pt.px * invZ)
  }
  return outX
}

export const pointToEvmAddress = (point: CurvePoint): string => {
  const aff = point.toAffine()
  const body = `${aff.x.toString(16).padStart(64, '0')}${aff.y.toString(16).padStart(64, '0')}`
  const hash = keccak256(`0x${body}` as `0x${string}`)
  return `0x${hash.slice(-40)}`.toLowerCase()
}

export const prepareBsgsTarget = (
  targetPublicKey: string,
  range: ContiguousBlankRange,
): { targetPoint: CurvePoint; adjustedPoint: CurvePoint; gPrime: CurvePoint } => {
  const info = parseSecp256k1PublicKey(targetPublicKey)
  const targetPoint = secp256k1.ProjectivePoint.fromHex(info.uncompressedHex.slice(2))
  const gPrime = BASE_POINT.multiply(range.stride % CURVE_N)
  const baseMod = range.baseScalar % CURVE_N
  const adjustedPoint = baseMod === ZERO
    ? targetPoint
    : targetPoint.add(BASE_POINT.multiply(baseMod).negate())
  return { targetPoint, adjustedPoint, gPrime }
}

export const verifyBsgsCandidate = (
  scalarX: bigint,
  range: ContiguousBlankRange,
  targetPoint: CurvePoint,
): BsgsSolution | null => {
  if (scalarX < ZERO || scalarX >= range.totalCombinations) return null
  const candidate = (range.baseScalar + scalarX * range.stride) % CURVE_N
  if (candidate <= ZERO || candidate >= CURVE_N) return null
  const derived = BASE_POINT.multiply(candidate)
  if (!derived.equals(targetPoint)) return null
  return {
    scalarX,
    privateKeyHex: candidate.toString(16).padStart(64, '0'),
    derivedAddress: pointToEvmAddress(derived),
  }
}

export const isPointInfinity = (pt: CurvePoint): boolean => pt.equals(ZERO_POINT)

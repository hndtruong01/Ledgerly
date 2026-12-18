// lib/partial-key-recovery/batch-affine-math.ts — Constant-stride secp256k1 affine batch arithmetic & fast 20-byte matcher helpers
import { secp256k1 } from '@noble/curves/secp256k1'
import {
  BATCH_INVERSION_SIZE,
  GENERATOR_AFFINE_TABLE,
  type AffinePoint,
} from '../vanity-batch-affine'
import type { BlankSlot } from './recovery-types'

export const CURVE_N = secp256k1.CURVE.n
export const BASE_POINT = secp256k1.ProjectivePoint.BASE
const Fp = secp256k1.CURVE.Fp
const ONE = BigInt(1)
const FOUR = BigInt(4)
const HEX_BYTES = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

export const parseAddrBytes20 = (addr: string): Uint8Array | null => {
  const clean = addr.trim().toLowerCase().replace(/^0x/, '')
  if (!/^[0-9a-f]{40}$/.test(clean)) return null
  const out = new Uint8Array(20)
  for (let i = 0; i < 20; i += 1) out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

export const tag32Of20 = (buf: Uint8Array, off: number): number =>
  (((buf[off] ?? 0) << 24) | ((buf[off + 1] ?? 0) << 16) | ((buf[off + 2] ?? 0) << 8) | (buf[off + 3] ?? 0)) >>> 0

export const bytes20EqualDigest = (target: Uint8Array, digest: Uint8Array): boolean => {
  for (let i = 0; i < 20; i += 1) {
    if (target[i] !== digest[12 + i]) return false
  }
  return true
}

export const digestToAddressLower = (digest: Uint8Array): string => {
  let s = '0x'
  for (let i = 12; i < 32; i += 1) s += HEX_BYTES[digest[i] ?? 0]
  return s
}

export const analyzeTrailingBlock = (slots: readonly BlankSlot[]): { stride: bigint; blockCycle: bigint } => {
  if (slots.length === 0) return { stride: ONE, blockCycle: ONE }
  const last = slots[slots.length - 1]
  const trailingNibbles = 64 - (last.charOffset + last.charLength)
  const stride = ONE << (FOUR * BigInt(Math.max(0, trailingNibbles)))
  let blockCycle = BigInt(last.radix)
  for (let i = slots.length - 2; i >= 0; i -= 1) {
    const prev = slots[i]
    const curr = slots[i + 1]
    if (prev.charOffset + prev.charLength !== curr.charOffset) break
    blockCycle *= BigInt(prev.radix)
  }
  return { stride, blockCycle }
}

export const buildStrideTable = (stride: bigint, maxPoints: number): ReadonlyArray<AffinePoint> => {
  if (stride === ONE && maxPoints <= GENERATOR_AFFINE_TABLE.length) return GENERATOR_AFFINE_TABLE
  const size = Math.max(1, Math.min(BATCH_INVERSION_SIZE, maxPoints))
  const stepPt = BASE_POINT.multiply(stride % CURVE_N)
  const table: AffinePoint[] = new Array<AffinePoint>(size)
  let acc = stepPt
  for (let i = 0; i < size; i += 1) {
    const aff = acc.toAffine()
    table[i] = { x: aff.x, y: aff.y }
    if (i + 1 < size) acc = acc.add(stepPt)
  }
  return table
}

export const stepAffineStrideBatch = (
  anchor: AffinePoint | null,
  table: ReadonlyArray<AffinePoint>,
  count: number,
  denoms: bigint[],
  outX: bigint[],
  outY: bigint[],
): AffinePoint => {
  if (!anchor) {
    for (let i = 0; i < count; i += 1) { outX[i] = table[i].x; outY[i] = table[i].y }
    return { x: table[count - 1].x, y: table[count - 1].y }
  }
  const x0 = anchor.x
  const y0 = anchor.y
  for (let i = 0; i < count; i += 1) denoms[i] = Fp.sub(table[i].x, x0)
  const invs = Fp.invertBatch(count === denoms.length ? denoms : denoms.slice(0, count))
  for (let i = 0; i < count; i += 1) {
    const s = table[i]
    const inv = invs[i]
    if (!inv) {
      const sum = secp256k1.ProjectivePoint.fromAffine(anchor).add(secp256k1.ProjectivePoint.fromAffine(s)).toAffine()
      outX[i] = sum.x; outY[i] = sum.y
    } else {
      const lambda = Fp.mul(Fp.sub(s.y, y0), inv)
      const x3 = Fp.sub(Fp.sub(Fp.sqr(lambda), x0), s.x)
      const y3 = Fp.sub(Fp.mul(lambda, Fp.sub(x0, x3)), y0)
      outX[i] = x3; outY[i] = y3
    }
  }
  return { x: outX[count - 1], y: outY[count - 1] }
}

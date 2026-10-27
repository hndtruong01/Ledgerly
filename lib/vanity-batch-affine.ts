// lib/vanity-batch-affine.ts — Affine secp256k1 point addition with batched modular inversion (Montgomery trick, 256 points/batch)
import { secp256k1 } from '@noble/curves/secp256k1'

export const BATCH_INVERSION_SIZE = 256
export const VANITY_RESEED_INTERVAL = 1_000_000

const Fp = secp256k1.CURVE.Fp
const CURVE_N = secp256k1.CURVE.n
const BASE_POINT = secp256k1.ProjectivePoint.BASE

const ZERO = BigInt(0)
const ONE = BigInt(1)
const EIGHT = BigInt(8)
const BYTE_MASK = BigInt(0xff)

export interface AffinePoint {
  x: bigint
  y: bigint
}

// Precompute G_1 = 1*G, G_2 = 2*G, ..., G_256 = 256*G in affine coordinates
export const GENERATOR_AFFINE_TABLE: ReadonlyArray<AffinePoint> = (() => {
  const table: AffinePoint[] = new Array(BATCH_INVERSION_SIZE)
  let acc = BASE_POINT
  for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
    const aff = acc.toAffine()
    table[i] = { x: aff.x, y: aff.y }
    if (i + 1 < BATCH_INVERSION_SIZE) {
      acc = acc.add(BASE_POINT)
    }
  }
  return table
})()

export const bytesToScalar = (b: Uint8Array): bigint => {
  let n = ZERO
  for (let i = 0; i < b.length; i += 1) {
    n = (n << EIGHT) | BigInt(b[i])
  }
  return n
}

export const scalarToBytes32 = (scalar: bigint): Uint8Array => {
  const out = new Uint8Array(32)
  let t = scalar
  for (let i = 31; i >= 0; i -= 1) {
    out[i] = Number(t & BYTE_MASK)
    t >>= EIGHT
  }
  return out
}

export const writeFieldElementBytes32 = (buf: Uint8Array, offset: number, val: bigint): void => {
  let t = val
  for (let i = offset + 31; i >= offset; i -= 1) {
    buf[i] = Number(t & BYTE_MASK)
    t >>= EIGHT
  }
}

export const generateBaseScalar256 = (): bigint => {
  const buf = new Uint8Array(32)
  const limit = CURVE_N - BigInt(VANITY_RESEED_INTERVAL) - BigInt(BATCH_INVERSION_SIZE)
  while (true) {
    globalThis.crypto.getRandomValues(buf)
    const c = bytesToScalar(buf)
    if (c >= BigInt(2) && c < limit) return c
  }
}

export const computeAnchorPointForBase = (baseScalar: bigint, offset: number): AffinePoint | null => {
  const anchorScalar = (baseScalar + BigInt(offset) - ONE + CURVE_N) % CURVE_N
  if (anchorScalar === ZERO) return null
  const pt = BASE_POINT.multiply(anchorScalar).toAffine()
  return { x: pt.x, y: pt.y }
}

/**
 * Computes 256 consecutive affine points:
 *   P_i = anchor + G_{i+1} for i = 0 .. 255
 * using a single batched modular inversion (Montgomery's trick via Fp.invertBatch).
 * Writes each point's coordinates into outX[i] and outY[i] and returns the new anchor (P_255).
 */
export const stepAffineBatch256 = (
  anchor: AffinePoint | null,
  denoms: bigint[],
  outX: bigint[],
  outY: bigint[]
): AffinePoint => {
  if (!anchor) {
    // Anchor is point at infinity (occurs when baseScalar + offset == 1)
    for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
      const g = GENERATOR_AFFINE_TABLE[i]
      outX[i] = g.x
      outY[i] = g.y
    }
    const last = GENERATOR_AFFINE_TABLE[BATCH_INVERSION_SIZE - 1]
    return { x: last.x, y: last.y }
  }

  const x0 = anchor.x
  const y0 = anchor.y

  for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
    denoms[i] = Fp.sub(GENERATOR_AFFINE_TABLE[i].x, x0)
  }

  const invs = Fp.invertBatch(denoms)

  for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
    const g = GENERATOR_AFFINE_TABLE[i]
    const inv = invs[i]
    if (!inv) {
      // Degenerate case where anchor.x == G_{i+1}.x: fallback to projective addition
      const sum = secp256k1.ProjectivePoint.fromAffine(anchor)
        .add(secp256k1.ProjectivePoint.fromAffine(g))
        .toAffine()
      outX[i] = sum.x
      outY[i] = sum.y
    } else {
      const lambda = Fp.mul(Fp.sub(g.y, y0), inv)
      const x3 = Fp.sub(Fp.sub(Fp.sqr(lambda), x0), g.x)
      const y3 = Fp.sub(Fp.mul(lambda, Fp.sub(x0, x3)), y0)
      outX[i] = x3
      outY[i] = y3
    }
  }

  return {
    x: outX[BATCH_INVERSION_SIZE - 1],
    y: outY[BATCH_INVERSION_SIZE - 1],
  }
}

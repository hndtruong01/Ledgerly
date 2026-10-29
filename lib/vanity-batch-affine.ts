// lib/vanity-batch-affine.ts — Affine secp256k1 point addition with batched modular inversion (Montgomery trick, 256 points/batch) and zero-allocation Keccak-256
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccakP } from '@noble/hashes/sha3'

export const BATCH_INVERSION_SIZE = 256
export const VANITY_RESEED_INTERVAL = 1_000_000

const Fp = secp256k1.CURVE.Fp
const CURVE_N = secp256k1.CURVE.n
const BASE_POINT = secp256k1.ProjectivePoint.BASE

const ZERO = BigInt(0)
const ONE = BigInt(1)
const EIGHT = BigInt(8)
const SHIFT_32 = BigInt(32)
const BYTE_MASK = BigInt(0xff)
const WORD32_MASK = BigInt(0xffffffff)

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
  writeFieldElementBytes32(out, 0, scalar)
  return out
}

/**
 * Writes a 256-bit unsigned bigint into `buf` at `offset` (32 bytes, big-endian)
 * using 8 32-bit limb extractions instead of 32 BigInt shifts.
 */
export const writeFieldElementBytes32 = (buf: Uint8Array, offset: number, val: bigint): void => {
  let t = val
  for (let limb = 7; limb >= 0; limb -= 1) {
    const w = Number(t & WORD32_MASK) >>> 0
    const pos = offset + (limb << 2)
    buf[pos] = (w >>> 24) & 0xff
    buf[pos + 1] = (w >>> 16) & 0xff
    buf[pos + 2] = (w >>> 8) & 0xff
    buf[pos + 3] = w & 0xff
    t >>= SHIFT_32
  }
}

/**
 * Reusable zero-allocation 64-byte Keccak-256 sponge hasher using @noble/hashes/sha3 `keccakP`.
 * Avoids allocating a new Keccak class instance, 200-byte state buffer, and 32-byte output Uint8Array per attempt.
 */
export const createReusableKeccak256Pub64Hasher = (): {
  hashPub64Into: (pub64: Uint8Array, out32: Uint8Array) => Uint8Array
  hashPub64View: (pub64: Uint8Array) => Uint8Array
} => {
  const stateBytes = new Uint8Array(200)
  const state32 = new Uint32Array(stateBytes.buffer)
  const digestView = stateBytes.subarray(0, 32)

  const runPermutation = (pub64: Uint8Array): void => {
    state32.fill(0)
    stateBytes.set(pub64, 0)
    stateBytes[64] = 0x01
    stateBytes[135] = 0x80
    keccakP(state32, 24)
  }

  return {
    hashPub64Into: (pub64: Uint8Array, out32: Uint8Array): Uint8Array => {
      runPermutation(pub64)
      out32.set(digestView)
      return out32
    },
    hashPub64View: (pub64: Uint8Array): Uint8Array => {
      runPermutation(pub64)
      return digestView
    },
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

export const stepAffineBatch256 = (
  anchor: AffinePoint | null,
  denoms: bigint[],
  outX: bigint[],
  outY: bigint[]
): AffinePoint => {
  if (!anchor) {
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

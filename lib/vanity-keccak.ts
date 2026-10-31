// lib/vanity-keccak.ts — Zero-allocation 64-byte Keccak-256 sponge hasher with preallocated state & scratch buffers
const SHA3_PI = new Uint32Array(24)
const SHA3_ROTL = new Uint32Array(24)
const SHA3_IOTA_H = new Uint32Array(24)
const SHA3_IOTA_L = new Uint32Array(24)

;(() => {
  const zero = BigInt(0)
  const one = BigInt(1)
  const two = BigInt(2)
  const seven = BigInt(7)
  const mod256 = BigInt(256)
  const poly = BigInt(0x71)
  const mask32 = BigInt(0xffffffff)
  const shift32 = BigInt(32)

  let r = one
  let x = 1
  let y = 0
  for (let round = 0; round < 24; round += 1) {
    const nextX = y
    const nextY = (2 * x + 3 * y) % 5
    x = nextX
    y = nextY
    SHA3_PI[round] = 2 * (5 * y + x)
    SHA3_ROTL[round] = (((round + 1) * (round + 2)) / 2) % 64

    let iota = zero
    for (let j = 0; j < 7; j += 1) {
      r = ((r << one) ^ ((r >> seven) * poly)) % mod256
      if ((r & two) !== zero) {
        iota ^= one << ((one << BigInt(j)) - one)
      }
    }
    SHA3_IOTA_H[round] = Number(iota & mask32) >>> 0
    SHA3_IOTA_L[round] = Number((iota >> shift32) & mask32) >>> 0
  }
})()

const NEXT_PAIR_MOD10 = new Uint32Array([2, 3, 4, 5, 6, 7, 8, 9, 0, 1])
const PREV_PAIR_MOD10 = new Uint32Array([8, 9, 0, 1, 2, 3, 4, 5, 6, 7])
const PLUS4_MOD10 = new Uint32Array([4, 5, 6, 7, 8, 9, 0, 1, 2, 3])

export const keccakP1600ZeroAlloc = (s: Uint32Array, B: Uint32Array): void => {
  for (let round = 0; round < 24; round += 1) {
    for (let x = 0; x < 10; x += 1) {
      B[x] = s[x] ^ s[x + 10] ^ s[x + 20] ^ s[x + 30] ^ s[x + 40]
    }
    for (let x = 0; x < 10; x += 2) {
      const idx1 = PREV_PAIR_MOD10[x]
      const idx0 = NEXT_PAIR_MOD10[x]
      const b0 = B[idx0]
      const b1 = B[idx0 + 1]
      const th = (((b0 << 1) | (b1 >>> 31)) ^ B[idx1]) >>> 0
      const tl = (((b1 << 1) | (b0 >>> 31)) ^ B[idx1 + 1]) >>> 0
      s[x] ^= th; s[x + 1] ^= tl
      s[x + 10] ^= th; s[x + 11] ^= tl
      s[x + 20] ^= th; s[x + 21] ^= tl
      s[x + 30] ^= th; s[x + 31] ^= tl
      s[x + 40] ^= th; s[x + 41] ^= tl
    }

    let curH = s[2]
    let curL = s[3]
    for (let t = 0; t < 24; t += 1) {
      const shift = SHA3_ROTL[t]
      const th = (shift > 32 ? (curL << (shift - 32)) | (curH >>> (64 - shift)) : (curH << shift) | (curL >>> (32 - shift))) >>> 0
      const tl = (shift > 32 ? (curH << (shift - 32)) | (curL >>> (64 - shift)) : (curL << shift) | (curH >>> (32 - shift))) >>> 0
      const pi = SHA3_PI[t]
      curH = s[pi]
      curL = s[pi + 1]
      s[pi] = th
      s[pi + 1] = tl
    }

    for (let y = 0; y < 50; y += 10) {
      for (let x = 0; x < 10; x += 1) B[x] = s[y + x]
      for (let x = 0; x < 10; x += 1) {
        s[y + x] ^= ~B[NEXT_PAIR_MOD10[x]] & B[PLUS4_MOD10[x]]
      }
    }

    s[0] ^= SHA3_IOTA_H[round]
    s[1] ^= SHA3_IOTA_L[round]
  }
}

export interface ReusableKeccak256Pub64Hasher {
  readonly inputBuffer64: Uint8Array
  hashInputBufferView: () => Uint8Array
  hashPub64Into: (pub64: Uint8Array, out32: Uint8Array) => Uint8Array
  hashPub64View: (pub64: Uint8Array) => Uint8Array
}

/**
 * Reusable zero-allocation 64-byte Keccak-256 sponge hasher.
 * Reuses a single preallocated 200-byte state buffer and 10-word scratch array per worker.
 */
export const createReusableKeccak256Pub64Hasher = (): ReusableKeccak256Pub64Hasher => {
  const stateBytes = new Uint8Array(200)
  const state32 = new Uint32Array(stateBytes.buffer)
  const scratchB = new Uint32Array(10)
  const inputBuffer64 = stateBytes.subarray(0, 64)
  const digestView = stateBytes.subarray(0, 32)

  const runOnInputBuffer = (): void => {
    state32.fill(0, 16, 50)
    stateBytes[64] = 0x01
    stateBytes[135] = 0x80
    keccakP1600ZeroAlloc(state32, scratchB)
  }

  return {
    inputBuffer64,
    hashInputBufferView: (): Uint8Array => {
      runOnInputBuffer()
      return digestView
    },
    hashPub64Into: (pub64: Uint8Array, out32: Uint8Array): Uint8Array => {
      stateBytes.set(pub64, 0)
      runOnInputBuffer()
      out32.set(digestView)
      return out32
    },
    hashPub64View: (pub64: Uint8Array): Uint8Array => {
      if (pub64 !== inputBuffer64) {
        stateBytes.set(pub64, 0)
      }
      runOnInputBuffer()
      return digestView
    },
  }
}

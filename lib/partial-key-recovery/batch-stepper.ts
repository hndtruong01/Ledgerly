// lib/partial-key-recovery/batch-stepper.ts — Batched-affine secp256k1 + zero-alloc Keccak-256 stepper for Partial Key Recovery
import { privateKeyToAddress } from 'viem/accounts'
import {
  BATCH_INVERSION_SIZE,
  createReusableKeccak256Pub64Hasher,
  writeFieldElementBytes32,
  type AffinePoint,
} from '../vanity-batch-affine'
import {
  analyzeTrailingBlock,
  BASE_POINT,
  buildStrideTable,
  bytes20EqualDigest,
  CURVE_N,
  digestToAddressLower,
  parseAddrBytes20,
  stepAffineStrideBatch,
  tag32Of20,
} from './batch-affine-math'
import { indexToFillIn, materializePrivateKey } from './enumerator'
import type { ParsedKeyTemplate } from './recovery-types'

const ZERO = BigInt(0)
const ONE = BigInt(1)

export interface StepSliceMatch {
  readonly index: bigint
  readonly privateKey: string
  readonly address: string
}

export interface StepSliceResult {
  readonly nextOffset: bigint
  readonly stepsDone: number
  readonly stoppedOnTarget: boolean
  readonly latestAddress: string | null
  readonly latestIndex: bigint | null
}

export const createTemplateBatchStepper = (
  parsed: ParsedKeyTemplate,
  targetAddress?: string,
  matchAddresses?: readonly string[],
) => {
  const { stride, blockCycle } = analyzeTrailingBlock(parsed.slots)
  const tableCap = blockCycle < BigInt(BATCH_INVERSION_SIZE) ? Number(blockCycle) : BATCH_INVERSION_SIZE
  const strideTable = buildStrideTable(stride, tableCap)
  const keccak = createReusableKeccak256Pub64Hasher()
  const pub64 = keccak.inputBuffer64
  const denoms = new Array<bigint>(BATCH_INVERSION_SIZE).fill(ZERO)
  const outX = new Array<bigint>(BATCH_INVERSION_SIZE).fill(ZERO)
  const outY = new Array<bigint>(BATCH_INVERSION_SIZE).fill(ZERO)

  const targetBytes = targetAddress ? parseAddrBytes20(targetAddress) : null
  const targetTag32 = targetBytes ? tag32Of20(targetBytes, 0) : 0
  const ownBuckets = new Map<number, Uint8Array[]>()
  if (!targetBytes && matchAddresses?.length) {
    for (const addr of matchAddresses) {
      const b = parseAddrBytes20(addr)
      if (!b) continue
      const tag = tag32Of20(b, 0)
      const arr = ownBuckets.get(tag)
      if (arr) arr.push(b)
      else ownBuckets.set(tag, [b])
    }
  }
  const hasOwnBuckets = ownBuckets.size > 0
  let anchor: AffinePoint | null = null
  let expectedNextScalar: bigint | null = null

  const verifyMatchAt = (index: bigint, derivedLower: string): StepSliceMatch | null => {
    const fillIn = indexToFillIn(index, parsed.slots)
    const rawKey = materializePrivateKey(parsed.normalizedTemplate, parsed.slots, fillIn)
    const cleanHex = rawKey.startsWith('0x') ? rawKey.slice(2) : rawKey
    const hexKey: `0x${string}` = `0x${cleanHex}`
    if (privateKeyToAddress(hexKey).toLowerCase() !== derivedLower) return null
    return { index, privateKey: rawKey, address: derivedLower }
  }

  const checkDigestMatch = (index: bigint, digest: Uint8Array): StepSliceMatch | null => {
    const tag = tag32Of20(digest, 12)
    if (targetBytes) {
      if (tag !== targetTag32 || !bytes20EqualDigest(targetBytes, digest)) return null
      return verifyMatchAt(index, digestToAddressLower(digest))
    }
    if (hasOwnBuckets) {
      const bucket = ownBuckets.get(tag)
      if (!bucket) return null
      for (const candidate of bucket) {
        if (bytes20EqualDigest(candidate, digest)) return verifyMatchAt(index, digestToAddressLower(digest))
      }
    }
    return null
  }

  const stepSlice = (
    startOffset: bigint,
    endOffset: bigint,
    stepBudget: number,
    onMatch: (match: StepSliceMatch) => void,
  ): StepSliceResult => {
    let cur = startOffset
    const limit = cur + BigInt(stepBudget) < endOffset ? cur + BigInt(stepBudget) : endOffset
    let stepsDone = 0
    let latestAddress: string | null = null
    let latestIndex: bigint | null = null

    while (cur < limit) {
      const remSlice = limit - cur
      const remCycle = blockCycle - (cur % blockCycle)
      const chunkBig = remSlice < remCycle ? remSlice : remCycle
      const chunkLen = chunkBig > BigInt(strideTable.length) ? strideTable.length : Number(chunkBig)
      const fillIn0 = indexToFillIn(cur, parsed.slots)
      const scalar0 = BigInt(`0x${materializePrivateKey(parsed.normalizedTemplate, parsed.slots, fillIn0)}`)

      if (scalar0 < ONE || scalar0 + BigInt(chunkLen - 1) * stride >= CURVE_N) {
        for (let i = 0; i < chunkLen; i += 1) {
          const s = scalar0 + BigInt(i) * stride
          stepsDone += 1
          const itemIdx = cur + BigInt(i)
          if (s >= ONE && s < CURVE_N) {
            const pt = BASE_POINT.multiply(s).toAffine()
            writeFieldElementBytes32(pub64, 0, pt.x)
            writeFieldElementBytes32(pub64, 32, pt.y)
            const digest = keccak.hashInputBufferView()
            latestAddress = digestToAddressLower(digest)
            latestIndex = itemIdx
            const hit = checkDigestMatch(itemIdx, digest)
            if (hit) {
              onMatch(hit)
              if (targetBytes) return { nextOffset: itemIdx + ONE, stepsDone, stoppedOnTarget: true, latestAddress, latestIndex }
            }
          }
        }
        cur += BigInt(chunkLen); expectedNextScalar = null; continue
      }

      if (expectedNextScalar !== scalar0) {
        const prevScalar = (scalar0 - stride + CURVE_N) % CURVE_N
        anchor = prevScalar === ZERO ? null : BASE_POINT.multiply(prevScalar).toAffine()
      }
      anchor = stepAffineStrideBatch(anchor, strideTable, chunkLen, denoms, outX, outY)
      expectedNextScalar = scalar0 + BigInt(chunkLen) * stride

      for (let i = 0; i < chunkLen; i += 1) {
        writeFieldElementBytes32(pub64, 0, outX[i])
        writeFieldElementBytes32(pub64, 32, outY[i])
        const digest = keccak.hashInputBufferView()
        const itemIdx = cur + BigInt(i)
        stepsDone += 1
        if (i === chunkLen - 1) { latestAddress = digestToAddressLower(digest); latestIndex = itemIdx }
        const hit = checkDigestMatch(itemIdx, digest)
        if (hit) {
          onMatch(hit)
          if (targetBytes) return { nextOffset: itemIdx + ONE, stepsDone, stoppedOnTarget: true, latestAddress: hit.address, latestIndex: itemIdx }
        }
      }
      cur += BigInt(chunkLen)
    }

    return { nextOffset: cur, stepsDone, stoppedOnTarget: false, latestAddress, latestIndex }
  }

  return { stepSlice }
}

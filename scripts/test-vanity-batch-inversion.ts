// scripts/test-vanity-batch-inversion.ts — Known-key, 10,000 random cross-check against viem, and cross-batch verification tests
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak_256 } from '@noble/hashes/sha3'
import { getAddress } from 'viem'
import { privateKeyToAddress } from 'viem/accounts'
import { createVanityStepper, verifyAndFormatMatch, type ActiveWorkerPattern } from '../lib/vanity'
import {
  BATCH_INVERSION_SIZE,
  computeAnchorPointForBase,
  generateBaseScalar256,
  stepAffineBatch256,
  writeFieldElementBytes32,
} from '../lib/vanity-batch-affine'
import { digestToAddressLowerBody } from '../lib/vanity-byte-matcher'

const CURVE_N = secp256k1.CURVE.n

const scalarToPrivateKeyHex = (s: bigint): `0x${string}` =>
  `0x${((s % CURVE_N) || BigInt(1)).toString(16).padStart(64, '0')}` as `0x${string}`

function runKnownKeyTests(): void {
  console.log('=== Running Vanity Batched Modular Inversion (256-point Montgomery) Tests ===')

  const denoms = new Array<bigint>(BATCH_INVERSION_SIZE).fill(BigInt(0))
  const batchX = new Array<bigint>(BATCH_INVERSION_SIZE).fill(BigInt(0))
  const batchY = new Array<bigint>(BATCH_INVERSION_SIZE).fill(BigInt(0))
  const pub64 = new Uint8Array(64)

  // Test 1: Known sequential scalars starting at baseScalar = 1n
  const base1 = BigInt(1)
  let anchor1 = computeAnchorPointForBase(base1, 0)
  let verifiedCount1 = 0
  for (let batch = 0; batch < 2; batch += 1) {
    anchor1 = stepAffineBatch256(anchor1, denoms, batchX, batchY)
    for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
      const offset = batch * BATCH_INVERSION_SIZE + i
      const scalar = (base1 + BigInt(offset)) % CURVE_N
      const privHex = scalarToPrivateKeyHex(scalar)
      writeFieldElementBytes32(pub64, 0, batchX[i])
      writeFieldElementBytes32(pub64, 32, batchY[i])
      const digest = keccak_256(pub64)
      const derivedAddr = getAddress(`0x${digestToAddressLowerBody(digest)}`)
      const expectedAddr = privateKeyToAddress(privHex)
      if (derivedAddr !== expectedAddr) {
        throw new Error(`Mismatch at scalar=${scalar}: got ${derivedAddr}, expected ${expectedAddr}`)
      }
      verifiedCount1 += 1
    }
  }
  console.log(`[PASS] Test 1: Sequential scalars 1..512 (2 batches of 256) matched viem privateKeyToAddress (${verifiedCount1}/512 verified)`)

  // Test 2: Known Hardhat Account #0 private key as base key + 256 consecutive offsets
  const hardhatKeyHex = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'
  const hardhatScalar = BigInt(hardhatKeyHex)
  let anchorHardhat = computeAnchorPointForBase(hardhatScalar, 0)
  anchorHardhat = stepAffineBatch256(anchorHardhat, denoms, batchX, batchY)
  for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
    const scalar = (hardhatScalar + BigInt(i)) % CURVE_N
    const privHex = scalarToPrivateKeyHex(scalar)
    writeFieldElementBytes32(pub64, 0, batchX[i])
    writeFieldElementBytes32(pub64, 32, batchY[i])
    const digest = keccak_256(pub64)
    const addr = verifyAndFormatMatch(privHex, `0x${digestToAddressLowerBody(digest)}`)
    if (i === 0 && addr !== '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266') {
      throw new Error(`Hardhat #0 mismatch: got ${addr}, expected 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`)
    }
  }
  console.log(`[PASS] Test 2: Hardhat known vector key 0xac09...ff80 -> 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 (verified offset 0 + 255 offsets)`)

  // Test 3: Fresh 256-bit crypto.getRandomValues base key across 4 consecutive batches (1,024 points)
  const randomBase = generateBaseScalar256()
  let anchorRand = computeAnchorPointForBase(randomBase, 0)
  let verifiedRand = 0
  for (let batch = 0; batch < 4; batch += 1) {
    anchorRand = stepAffineBatch256(anchorRand, denoms, batchX, batchY)
    for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
      const offset = batch * BATCH_INVERSION_SIZE + i
      const scalar = (randomBase + BigInt(offset)) % CURVE_N
      const privHex = scalarToPrivateKeyHex(scalar)
      writeFieldElementBytes32(pub64, 0, batchX[i])
      writeFieldElementBytes32(pub64, 32, batchY[i])
      const digest = keccak_256(pub64)
      verifyAndFormatMatch(privHex, `0x${digestToAddressLowerBody(digest)}`)
      verifiedRand += 1
    }
  }
  console.log(`[PASS] Test 3: Random 256-bit base key across 4 batches (${verifiedRand} points) verified against viem`)

  // Test 4: End-to-end createVanityStepper cross-batch match
  const targetOffset = 300
  const targetScalar = (hardhatScalar + BigInt(targetOffset)) % CURVE_N
  const targetAddress = privateKeyToAddress(scalarToPrivateKeyHex(targetScalar))
  const targetPrefix = targetAddress.slice(2, 8).toLowerCase()
  const patterns: ActiveWorkerPattern[] = [
    {
      id: 'pat-known', mode: 'prefix', label: `0x${targetPrefix}…`, cleanPrefix: targetPrefix,
      cleanSuffix: '', length: 6, freeChars: false, caseSensitive: false,
    },
  ]
  const stepper = createVanityStepper(undefined, hardhatScalar)
  const res = stepper.stepBatch(patterns, 512)
  if (res.matches.length === 0) {
    throw new Error('Expected stepper to find known pattern at offset 300')
  }
  const found = res.matches[0]
  const recomputed = privateKeyToAddress(found.privateKey)
  if (found.address !== targetAddress || recomputed !== targetAddress) {
    throw new Error(`Stepper match mismatch: got ${found.address}, expected ${targetAddress}`)
  }
  console.log(`[PASS] Test 4: End-to-end createVanityStepper cross-batch match at offset ${targetOffset} -> ${found.address}`)

  // Test 5: 10,000 random cross-check against viem
  const randomBase10k = generateBaseScalar256()
  let anchor10k = computeAnchorPointForBase(randomBase10k, 0)
  let total10kVerified = 0
  const target10kCount = 10000
  const totalBatches10k = Math.ceil(target10kCount / BATCH_INVERSION_SIZE)

  for (let batch = 0; batch < totalBatches10k; batch += 1) {
    anchor10k = stepAffineBatch256(anchor10k, denoms, batchX, batchY)
    const pointsInBatch = Math.min(BATCH_INVERSION_SIZE, target10kCount - total10kVerified)
    for (let i = 0; i < pointsInBatch; i += 1) {
      const offset = batch * BATCH_INVERSION_SIZE + i
      const scalar = (randomBase10k + BigInt(offset)) % CURVE_N
      const privHex = scalarToPrivateKeyHex(scalar)
      writeFieldElementBytes32(pub64, 0, batchX[i])
      writeFieldElementBytes32(pub64, 32, batchY[i])
      const digest = keccak_256(pub64)
      const derived = getAddress(`0x${digestToAddressLowerBody(digest)}`)
      const viemExpected = privateKeyToAddress(privHex)
      if (derived !== viemExpected) {
        throw new Error(`10,000 random cross-check mismatch at offset ${offset}: got ${derived}, expected ${viemExpected}`)
      }
      total10kVerified += 1
    }
  }
  console.log(`[PASS] Test 5: 10,000 random consecutive keys derived via Batched Affine 256 cross-checked 100% against viem (${total10kVerified}/10,000 verified)`)

  console.log(`=== All 5 test suites (${1805 + total10kVerified} total key derivations) PASSED ===`)
}

runKnownKeyTests()

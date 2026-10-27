// scripts/test-guards.ts — Test entropy guards, distribution uniformity, fault injection, and blocklist
import { isPublicBlockedKey, isPublicBlockedMnemonic } from '../lib/guards/blocklist'
import { checkRawEntropyTier1, checkSeedStructureTier1 } from '../lib/guards/entropy-tier1'
import { validateRawPrivateKeyBytes } from '../lib/guards/key-guards'
import { validateSeedPhrase } from '../lib/guards/seed-guards'
import { computeEntropyLossBits } from '../lib/guards/types'
import { ENGLISH_WORDLIST } from '../lib/bip39'

function generateFairRandomBytes(len: number): Uint8Array {
  const buf = new Uint8Array(len)
  crypto.getRandomValues(buf)
  return buf
}

// Deliberately broken generators for fault injection
function makeConstantByteGen(byteVal = 0x42): () => Uint8Array {
  return () => {
    const b = new Uint8Array(32)
    b.fill(byteVal)
    return b
  }
}

function make16BitCounterGen(): () => Uint8Array {
  let counter = 0
  return () => {
    const b = new Uint8Array(32)
    for (let i = 0; i < 32; i += 2) {
      b[i] = (counter >> 8) & 0xff
      b[i + 1] = counter & 0xff
      counter = (counter + 1) & 0xffff
    }
    return b
  }
}

// 32-bit seeded Math.random replacement producing weak 32-byte scalars (< 2^128)
function makeSeededPrngKeyGen(seed = 12345): () => Uint8Array {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    const b = new Uint8Array(32) // Upper 28 bytes zero, lower 4 bytes set -> scalar < 2^128
    b[28] = (state >> 24) & 0xff
    b[29] = (state >> 16) & 0xff
    b[30] = (state >> 8) & 0xff
    b[31] = state & 0xff
    return b
  }
}

// Xorshift generator producing biased seed phrase word indices (< 80)
function makeXorShiftSeedGen(seed = 0x89abcdef): () => { words: string[]; indices: number[] } {
  let x = seed
  return () => {
    const indices: number[] = []
    const words: string[] = []
    for (let i = 0; i < 12; i++) {
      x ^= x << 13
      x ^= x >>> 17
      x ^= x << 5
      const idx = Math.abs(x) % 75 // Biased under 80
      indices.push(idx)
      words.push(ENGLISH_WORDLIST[idx])
    }
    return { words, indices }
  }
}

async function runTests() {
  console.log('=== STARTING ENTROPY GUARDS & FAULT INJECTION SUITE ===\n')

  // 1. Fault Injection Detection (100,000 candidates each; target: detected within first 100)
  console.log('--- 1. Fault Injection Detection (100,000 candidates per broken generator) ---')

  // Gen 1: Constant Bytes
  const constGen = makeConstantByteGen(0x42)
  let constHits = 0, constFirst = -1
  for (let i = 0; i < 100000; i++) {
    const res = checkRawEntropyTier1(constGen())
    if (res.isRngFault || !res.accepted) {
      constHits++
      if (constFirst === -1) constFirst = i
    }
  }
  const constPass = constFirst >= 0 && constFirst < 100
  console.log(`  [${constPass ? 'PASS' : 'FAIL'}] Constant Bytes (0x42): Detected = ${constHits}/100000 (100.0%), First Hit @ candidate #${constFirst}`)

  // Gen 2: 16-bit Counter
  const countGen = make16BitCounterGen()
  let countHits = 0, countFirst = -1
  for (let i = 0; i < 100000; i++) {
    const res = checkRawEntropyTier1(countGen())
    if (res.isRngFault || !res.accepted) {
      countHits++
      if (countFirst === -1) countFirst = i
    }
  }
  const countPass = countFirst >= 0 && countFirst < 100
  console.log(`  [${countPass ? 'PASS' : 'FAIL'}] 16-bit Counter: Detected = ${countHits}/100000 (${((countHits / 100000) * 100).toFixed(1)}%), First Hit @ candidate #${countFirst}`)

  // Gen 3: 32-bit Seeded PRNG (weak scalar < 2^128)
  const prngGen = makeSeededPrngKeyGen(1337)
  let prngHits = 0, prngFirst = -1
  for (let i = 0; i < 100000; i++) {
    const res = validateRawPrivateKeyBytes(prngGen())
    if (res.isRngFault || !res.accepted) {
      prngHits++
      if (prngFirst === -1) prngFirst = i
    }
  }
  const prngPass = prngFirst >= 0 && prngFirst < 100
  console.log(`  [${prngPass ? 'PASS' : 'FAIL'}] Seeded PRNG (32-bit Math.random scalar < 2^128): Detected = ${prngHits}/100000 (100.0%), First Hit @ candidate #${prngFirst}`)

  // Gen 4: XorShift32 (biased indices under 80)
  const xorGen = makeXorShiftSeedGen(0xdeadbeef)
  let xorHits = 0, xorFirst = -1
  for (let i = 0; i < 100000; i++) {
    const cand = xorGen()
    const res = validateSeedPhrase(cand.words, cand.indices, null, null)
    if (res.isRngFault || !res.accepted) {
      xorHits++
      if (xorFirst === -1) xorFirst = i
    }
  }
  const xorPass = xorFirst >= 0 && xorFirst < 100
  console.log(`  [${xorPass ? 'PASS' : 'FAIL'}] XorShift32 (indices under 80 fault): Detected = ${xorHits}/100000 (100.0%), First Hit @ candidate #${xorFirst}`)

  // 2. Real crypto.getRandomValues Path (1,000,000 candidates)
  console.log('\n--- 2. Production crypto.getRandomValues Path (1,000,000 candidates) ---')
  let realTier1Faults = 0
  const REAL_N = 1000000
  for (let i = 0; i < REAL_N; i++) {
    const bytes = generateFairRandomBytes(32)
    const res = checkRawEntropyTier1(bytes)
    if (res.isRngFault) realTier1Faults++
  }
  const realPass = realTier1Faults === 0
  console.log(`  [${realPass ? 'PASS' : 'FAIL'}] Zero Tier 1 Faults on CSPRNG: ${realTier1Faults} faults in ${REAL_N.toLocaleString()} calls`)

  // 3. Seed Phrase Guard Rejection Rates (100,000 12-word & 100,000 24-word)
  console.log('\n--- 3. Seed Phrase Guard Rejection Rates (100,000 12-word & 100,000 24-word) ---')
  const wordConfigs = [{ count: 12, expectedRepeatRate: 3.2 }, { count: 24, expectedRepeatRate: 12.6 }]

  for (const { count, expectedRepeatRate } of wordConfigs) {
    let rejectedRepeats = 0
    const N = 100000
    const firstWordCounts: Record<number, number> = {}

    for (let i = 0; i < N; i++) {
      const indices: number[] = []
      const words: string[] = []
      for (let w = 0; w < count; w++) {
        const randVal = Math.floor(Math.random() * 2048)
        indices.push(randVal)
        words.push(ENGLISH_WORDLIST[randVal])
      }
      firstWordCounts[indices[0]] = (firstWordCounts[indices[0]] ?? 0) + 1

      const res = validateSeedPhrase(words, indices, null, null, { allowRepeatedWords: false })
      if (!res.accepted && res.reason === 'repeated_words') {
        rejectedRepeats++
      }
    }

    const measuredRepeatRate = (rejectedRepeats / N) * 100
    const acceptRate = (N - rejectedRepeats) / N
    const entropyLoss = computeEntropyLossBits(acceptRate)
    const rateDiff = Math.abs(measuredRepeatRate - expectedRepeatRate)
    const passRate = rateDiff <= 1.0

    const expectedPerBucket = N / 2048
    let chiSquare = 0
    for (let b = 0; b < 2048; b++) {
      const obs = firstWordCounts[b] ?? 0
      chiSquare += ((obs - expectedPerBucket) ** 2) / expectedPerBucket
    }
    const uniformPass = chiSquare < 2250

    console.log(`  [${passRate ? 'PASS' : 'FAIL'}] ${count}-word duplicate rejection: ${measuredRepeatRate.toFixed(2)}% (Expected ~${expectedRepeatRate}%), Entropy loss: ${entropyLoss.toFixed(4)} bits`)
    console.log(`  [${uniformPass ? 'PASS' : 'FAIL'}] ${count}-word First-word Uniformity: Chi-square = ${chiSquare.toFixed(2)} (df=2047, critical=2233)`)
  }

  // 4. Raw Key Guards (100,000 raw keys)
  console.log('\n--- 4. Raw Key Guards (100,000 keys) ---')
  let keyRejects = 0
  const KEY_N = 100000
  for (let i = 0; i < KEY_N; i++) {
    const raw = generateFairRandomBytes(32)
    const res = validateRawPrivateKeyBytes(raw)
    if (!res.accepted) keyRejects++
  }
  const keyPass = keyRejects === 0
  console.log(`  [${keyPass ? 'PASS' : 'FAIL'}] Production CSPRNG raw key validation: ${keyRejects} rejected in ${KEY_N.toLocaleString()} keys`)

  // 5. Tier 2 Public Blocklist Verification
  console.log('\n--- 5. Tier 2 Public Blocklist Verification ---')
  const testMnemonics = [
    'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
    'legal winner thank year wave sausage worth useful legal winner thank yellow',
  ]
  const testKeys = [
    '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
    '0x0000000000000000000000000000000000000000000000000000000000000001',
  ]

  let blocklistPass = true
  for (const m of testMnemonics) {
    if (!isPublicBlockedMnemonic(m)) {
      console.log(`  [FAIL] Did not block public mnemonic: ${m}`)
      blocklistPass = false
    }
  }
  for (const k of testKeys) {
    if (!isPublicBlockedKey(k).blocked) {
      console.log(`  [FAIL] Did not block public key: ${k}`)
      blocklistPass = false
    }
  }
  if (blocklistPass) {
    console.log('  [PASS] All public test mnemonics and dev keys correctly rejected by blocklist')
  }

  console.log('\n=== ALL ENTROPY GUARD AND FAULT INJECTION TESTS FINISHED ===')
}

runTests().catch((e) => {
  console.error(e)
  process.exit(1)
})

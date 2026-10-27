// scripts/bench-wordlist-seed.ts — Known-phrase verification and Before vs After Wordlist seed generator benchmark
import { generate } from '../lib/bip39'
import { derive } from '../lib/derive'
import { deriveBatchWalletsWebCrypto32, SEED_CONCURRENCY } from '../lib/fast-bip39-seed'
import { drawRandomSecp256k1PrivateKey } from '../lib/secp256k1-key'

const KNOWN_PHRASE = 'test test test test test test test test test test test junk'
const KNOWN_EXPECTED_ADDRESS = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'
const BENCH_COUNT = 256

async function main(): Promise<void> {
  console.log('=== Prompt 150: Wordlist Seed Generator Known-Phrase Test & Speed Benchmark ===')

  // 1. Known-phrase verification test
  const [knownDerived] = await deriveBatchWalletsWebCrypto32([KNOWN_PHRASE], 'evm')
  const syncDerived = derive(KNOWN_PHRASE, "m/44'/60'/0'/0/0")
  console.log(`Known phrase:     "${KNOWN_PHRASE}"`)
  console.log(`Derived (After):  ${knownDerived.address}`)
  console.log(`Expected:         ${KNOWN_EXPECTED_ADDRESS}`)
  if (knownDerived.address !== KNOWN_EXPECTED_ADDRESS || syncDerived !== KNOWN_EXPECTED_ADDRESS) {
    throw new Error(`Known-phrase test FAILED: got ${knownDerived.address}, expected ${KNOWN_EXPECTED_ADDRESS}`)
  }
  console.log(`[PASS] Known-phrase test verified: ${knownDerived.address} === ${KNOWN_EXPECTED_ADDRESS}\n`)

  // Pre-generate 256 valid 12-word BIP-39 phrases so both Before and After measure the exact same workload
  const phrases: string[] = Array.from({ length: BENCH_COUNT }, () => generate(12))

  // 2. BEFORE: Synchronous JS PBKDF2-SHA512 (derive / mnemonicToAccount)
  const tBeforeStart = performance.now()
  const beforeAddresses: string[] = new Array(BENCH_COUNT)
  for (let i = 0; i < BENCH_COUNT; i += 1) {
    beforeAddresses[i] = derive(phrases[i], "m/44'/60'/0'/0/0")
  }
  const beforeMs = performance.now() - tBeforeStart
  const beforeSeedsPerSec = Math.round((BENCH_COUNT / beforeMs) * 1000)

  // 3. AFTER: WebCrypto subtle.deriveBits in concurrent batches of 32 + cached first 4 BIP-32 levels
  const tAfterStart = performance.now()
  const afterResults = await deriveBatchWalletsWebCrypto32(phrases, 'evm')
  const afterMs = performance.now() - tAfterStart
  const afterSeedsPerSec = Math.round((BENCH_COUNT / afterMs) * 1000)

  // Verify all 256 addresses match between Before and After
  for (let i = 0; i < BENCH_COUNT; i += 1) {
    if (afterResults[i].address !== beforeAddresses[i]) {
      throw new Error(`Mismatch at phrase #${i}: ${afterResults[i].address} !== ${beforeAddresses[i]}`)
    }
  }

  // 4. Raw private key mode (fast path)
  const rawKeyCount = 2048
  const tRawStart = performance.now()
  for (let i = 0; i < rawKeyCount; i += 1) {
    drawRandomSecp256k1PrivateKey()
  }
  const rawMs = performance.now() - tRawStart
  const rawKeysPerSec = Math.round((rawKeyCount / rawMs) * 1000)

  const speedup = (afterSeedsPerSec / Math.max(1, beforeSeedsPerSec)).toFixed(2)

  console.log(`================ WORDLIST SEED GENERATOR BENCHMARK ================`)
  console.log(`Batch size tested:               ${BENCH_COUNT} valid 12-word BIP-39 phrases (concurrency = ${SEED_CONCURRENCY})`)
  console.log(`BEFORE (JS PBKDF2-SHA512):       ${beforeSeedsPerSec.toLocaleString()} seeds/sec (${beforeMs.toFixed(1)} ms for ${BENCH_COUNT} seeds)`)
  console.log(`AFTER  (WebCrypto 32x + Cache):  ${afterSeedsPerSec.toLocaleString()} seeds/sec (${afterMs.toFixed(1)} ms for ${BENCH_COUNT} seeds)`)
  console.log(`Speedup:                         ${speedup}x faster (${BENCH_COUNT}/${BENCH_COUNT} addresses verified identical)`)
  console.log(`Raw Private Key Fast Path:       ${rawKeysPerSec.toLocaleString()} keys/sec (${rawMs.toFixed(1)} ms for ${rawKeyCount} keys)`)
  console.log(`===================================================================`)
}

void main()

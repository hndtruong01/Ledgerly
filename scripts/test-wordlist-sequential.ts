// scripts/test-wordlist-sequential.ts — Unit tests + 1,000-cursor reference BIP-39 verification (prints counts only, never mnemonics)
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39'
import { wordlist as englishWordlist } from '@scure/bip39/wordlists/english.js'
import {
  computeChecksumWordFromIndices,
  computeWorkerShardRanges,
  cursorToWords,
  getEnglishWordIndex,
  total,
  wordsToCursor,
  type SequentialWordCount,
} from '../lib/wordlist-sequential'

const ZERO = BigInt(0)
const ONE = BigInt(1)
const EIGHT = BigInt(8)
const BASE_2048 = BigInt(2048)

const randomCursor = (wordCount: SequentialWordCount): bigint => {
  const space = total(wordCount)
  const byteLen = wordCount === 24 ? 32 : 16
  const buf = crypto.randomBytes(byteLen)
  let raw = ZERO
  for (let i = 0; i < buf.length; i += 1) {
    raw = (raw << EIGHT) | BigInt(buf[i])
  }
  return raw % space
}

// 1. Space totals
assert.equal(total(12), BASE_2048 ** BigInt(11))
assert.equal(total(24), BASE_2048 ** BigInt(23))

// 2. Cursor 0 decodes to exact canonical BIP-39 all-zero test vectors
const zero12 = cursorToWords(ZERO, 12)
assert.equal(zero12.length, 12)
for (let i = 0; i < 11; i += 1) assert.equal(zero12[i], englishWordlist[0])
assert.equal(validateMnemonic(zero12.join(' '), englishWordlist), true)
assert.equal(zero12.join(' '), entropyToMnemonic(new Uint8Array(16), englishWordlist))
assert.equal(wordsToCursor(zero12), ZERO)

const zero24 = cursorToWords(ZERO, 24)
assert.equal(zero24.length, 24)
for (let i = 0; i < 23; i += 1) assert.equal(zero24[i], englishWordlist[0])
assert.equal(validateMnemonic(zero24.join(' '), englishWordlist), true)
assert.equal(zero24.join(' '), entropyToMnemonic(new Uint8Array(32), englishWordlist))
assert.equal(wordsToCursor(zero24), ZERO)

// 3. Checksum word reproduces known valid mnemonics (12-word and 24-word reference entropy + Hardhat vector)
const refEnt12 = new Uint8Array(16).fill(0x55)
refEnt12[15] = refEnt12[15] & 0x80 // zero trailing 7 entropy bits in last word
const refPhrase12 = entropyToMnemonic(refEnt12, englishWordlist)
const refWords12 = refPhrase12.split(' ')
assert.deepEqual(cursorToWords(wordsToCursor(refWords12), 12), refWords12)

const hardhatWords = [...Array<string>(11).fill(englishWordlist[1780]), englishWordlist[965]]
assert.equal(validateMnemonic(hardhatWords.join(' '), englishWordlist), true)
const hardhatPrefixIndices = hardhatWords.slice(0, 11).map((w) => getEnglishWordIndex(w) ?? -1)
const hardhatTrailingBits = (getEnglishWordIndex(hardhatWords[11]) ?? 0) >>> 4
assert.equal(
  computeChecksumWordFromIndices(hardhatPrefixIndices, 12, hardhatTrailingBits),
  hardhatWords[11],
)
assert.equal(mnemonicToEntropy(zero12.join(' '), englishWordlist).length, 16)

// 4. Sharding across workers is contiguous and non-overlapping
const start = BigInt(1_000_000)
const end = BigInt(1_050_007)
for (const workers of [1, 2, 4, 8]) {
  const shards = computeWorkerShardRanges(start, end, workers)
  assert.equal(shards.length, workers)
  let prevEnd = start
  let sum = ZERO
  for (const s of shards) {
    assert.equal(s.start, prevEnd)
    assert.ok(s.end > s.start)
    assert.equal(s.end - s.start, s.size)
    prevEnd = s.end
    sum += s.size
  }
  assert.equal(prevEnd, end)
  assert.equal(sum, end - start)
}

// 5. Boundary checks
assert.throws(() => cursorToWords(BigInt(-1), 12), RangeError)
assert.throws(() => cursorToWords(total(12), 12), RangeError)
assert.throws(() => wordsToCursor(['invalid-bip39-token', ...zero12.slice(1)]), Error)

// 6. 1,000 random cursors verification against @scure/bip39 validateMnemonic + round-trip
const verifySampleBatch = (wordCount: SequentialWordCount, sampleCount: number): { passed: number; failed: number } => {
  let passed = 0
  let failed = 0
  for (let i = 0; i < sampleCount; i += 1) {
    const cursor = randomCursor(wordCount)
    const words = cursorToWords(cursor, wordCount)
    const phrase = words.join(' ')
    const isValid = validateMnemonic(phrase, englishWordlist)
    const roundTrip = wordsToCursor(words)
    if (isValid && roundTrip === cursor && words.length === wordCount) {
      passed += 1
    } else {
      failed += 1
    }
  }
  return { passed, failed }
}

const res12 = verifySampleBatch(12, 1000)
const res24 = verifySampleBatch(24, 1000)
console.log(`Unit checks: PASS`)
console.log(`12-word (1000 random cursors): passed=${res12.passed}, failed=${res12.failed}`)
console.log(`24-word (1000 random cursors): passed=${res24.passed}, failed=${res24.failed}`)
assert.equal(res12.failed, 0)
assert.equal(res24.failed, 0)

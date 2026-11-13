// scripts/test-wordlist-sequential.ts — Unit tests for Feistel permutation, known-weak stream, 100k collision check, date/worker sharding, and BIP-39 reference validation
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { entropyToMnemonic, validateMnemonic } from '@scure/bip39'
import { wordlist as englishWordlist } from '@scure/bip39/wordlists/english.js'
import {
  computeAllWorkerShardsForDate,
  computeChecksumWordFromIndices,
  computeDateWorkerShard,
  cursorToVisitIndex,
  cursorToWords,
  feistelPermute,
  feistelUnpermute,
  getEnglishWordIndex,
  getKnownWeakCount,
  getKnownWeakCursors,
  shardCursorToVisit,
  shardVisitToCursor,
  total,
  visitIndexToCursor,
  wordsToCursor,
  type SequentialWordCount,
} from '../lib/wordlist-sequential'

const ZERO = BigInt(0)
const EIGHT = BigInt(8)
const BASE_2048 = BigInt(2048)

const randomCursor = (wordCount: SequentialWordCount): bigint => {
  const space = total(wordCount)
  const buf = crypto.randomBytes(wordCount === 24 ? 32 : 16)
  let raw = ZERO
  for (let i = 0; i < buf.length; i += 1) raw = (raw << EIGHT) | BigInt(buf[i])
  return raw % space
}

// 1. Space totals & cursor 0 canonical vectors
assert.equal(total(12), BASE_2048 ** BigInt(11))
assert.equal(total(24), BASE_2048 ** BigInt(23))

const zero12 = cursorToWords(ZERO, 12)
assert.equal(validateMnemonic(zero12.join(' '), englishWordlist), true)
assert.equal(zero12.join(' '), entropyToMnemonic(new Uint8Array(16), englishWordlist))
assert.equal(wordsToCursor(zero12), ZERO)

const zero24 = cursorToWords(ZERO, 24)
assert.equal(validateMnemonic(zero24.join(' '), englishWordlist), true)
assert.equal(zero24.join(' '), entropyToMnemonic(new Uint8Array(32), englishWordlist))
assert.equal(wordsToCursor(zero24), ZERO)

// 2. Known valid mnemonic checksum reproduction
const refEntropy12 = new Uint8Array(16).fill(0x80)
const refWords12 = entropyToMnemonic(refEntropy12, englishWordlist).split(' ')
assert.deepEqual(cursorToWords(wordsToCursor(refWords12), 12), refWords12)
const testWordIdx = getEnglishWordIndex('test') ?? 0
const junkWordIdx = getEnglishWordIndex('junk') ?? 0
const hardhatPrefix = Array<number>(11).fill(testWordIdx)
assert.equal(computeChecksumWordFromIndices(hardhatPrefix, 12, junkWordIdx >>> 4), englishWordlist[junkWordIdx])

// 3. Full round-trip on small totals (Feistel + deduplicated weak-stream bijection)
for (const smallTotal of [BigInt(1), BigInt(17), BigInt(256), BigInt(777), BigInt(2048)]) {
  const seenFeistel = new Set<bigint>()
  for (let v = ZERO; v < smallTotal; v += BigInt(1)) {
    const c = feistelPermute(v, smallTotal, 12345)
    assert.ok(c >= ZERO && c < smallTotal)
    assert.equal(feistelUnpermute(c, smallTotal, 12345), v)
    seenFeistel.add(c)
  }
  assert.equal(seenFeistel.size, Number(smallTotal))
}

const smallStreamTotal = BigInt(600)
const syntheticWeak = [BigInt(0), BigInt(11), BigInt(42), BigInt(255), BigInt(400), BigInt(599)]
const seenSmallStream = new Set<bigint>()
for (let v = ZERO; v < smallStreamTotal; v += BigInt(1)) {
  const step = visitIndexToCursor(v, 12, {
    rangeStart: ZERO,
    rangeEnd: smallStreamTotal,
    seed: 99,
    weakOffsetsOverride: syntheticWeak,
  })
  assert.ok(step.cursor >= ZERO && step.cursor < smallStreamTotal)
  if (v < BigInt(syntheticWeak.length)) {
    assert.equal(step.phase, 'weak')
    assert.equal(step.cursor, syntheticWeak[Number(v)])
  } else {
    assert.equal(step.phase, 'main')
  }
  const back = cursorToVisitIndex(step.cursor, 12, {
    rangeStart: ZERO,
    rangeEnd: smallStreamTotal,
    seed: 99,
    weakOffsetsOverride: syntheticWeak,
  })
  assert.equal(back.visitIndex, v)
  assert.equal(back.phase, step.phase)
  seenSmallStream.add(step.cursor)
}
assert.equal(seenSmallStream.size, Number(smallStreamTotal))

// 4. Known-weak catalog (2048 all-same-word + 2048 incrementing-index = 4096) & valid checksum words
assert.equal(getKnownWeakCount(12), 4096)
assert.equal(getKnownWeakCount(24), 4096)
const weak12 = getKnownWeakCursors(12)
for (let i = 0; i < weak12.length; i += 1) {
  const w = cursorToWords(weak12[i], 12)
  assert.equal(validateMnemonic(w.join(' '), englishWordlist), true)
  if (i < 2048) {
    assert.equal(w[0], englishWordlist[i])
    assert.equal(w[10], englishWordlist[i])
  } else {
    const startIdx = i - 2048
    assert.equal(w[0], englishWordlist[startIdx])
    assert.equal(w[1], englishWordlist[(startIdx + 1) % 2048])
    assert.equal(w[10], englishWordlist[(startIdx + 10) % 2048])
  }
}

// 5. No collisions over 100,000 samples (covers all 4,096 weak + 95,904 Feistel main cursors)
const SAMPLE_100K = 100_000
const seen100k = new Set<bigint>()
for (let i = 0; i < SAMPLE_100K; i += 1) {
  const v = BigInt(i)
  const { cursor, phase } = visitIndexToCursor(v, 12)
  assert.equal(phase, i < 4096 ? 'weak' : 'main')
  assert.equal(seen100k.has(cursor), false, `Collision at visitIndex ${i}`)
  seen100k.add(cursor)
  if (i < 500 || i % 200 === 0) {
    const back = cursorToVisitIndex(cursor, 12)
    assert.equal(back.visitIndex, v)
    const words = cursorToWords(cursor, 12)
    assert.equal(validateMnemonic(words.join(' '), englishWordlist), true)
  }
}
assert.equal(seen100k.size, SAMPLE_100K)

// 6. Non-overlapping date & worker shards across days and workers (Sequential + Permuted)
const dates = ['2026-11-13', '2026-11-14', '2026-11-15']
const allDayIntervals: Array<{ start: bigint; end: bigint; id: string }> = []
for (const d of dates) {
  const shards = computeAllWorkerShardsForDate({ wordCount: 12, mode: 'permuted', dateKey: d, workerCount: 4 })
  assert.equal(shards.length, 4)
  for (let w = 0; w < shards.length; w += 1) {
    const s = shards[w]
    assert.ok(s.end > s.start)
    if (w > 0) assert.equal(s.start, shards[w - 1].end)
    const step0 = shardVisitToCursor(s, ZERO)
    assert.ok(step0.cursor >= s.start && step0.cursor < s.end)
    assert.equal(shardCursorToVisit(s, step0.cursor).visitIndex, ZERO)
    allDayIntervals.push({ start: s.start, end: s.end, id: s.shardId })
  }
}
const sortedIntervals = [...allDayIntervals].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
for (let i = 1; i < sortedIntervals.length; i += 1) {
  assert.ok(sortedIntervals[i].start >= sortedIntervals[i - 1].end, 'Overlapping shards across workers or days')
}
const singleWorkerShard = computeDateWorkerShard({ wordCount: 24, mode: 'sequential', dateKey: '2026-11-13', workerId: 0, workerCount: 1 })
assert.equal(shardVisitToCursor(singleWorkerShard, BigInt(25)).cursor, singleWorkerShard.start + BigInt(25))

// 7. 1,000 random cursors reference BIP-39 validation (12w & 24w)
const verifyRandomBatch = (wordCount: SequentialWordCount, count: number): { passed: number; failed: number } => {
  let passed = 0, failed = 0
  for (let i = 0; i < count; i += 1) {
    const c = randomCursor(wordCount)
    const words = cursorToWords(c, wordCount)
    if (validateMnemonic(words.join(' '), englishWordlist) && wordsToCursor(words) === c) passed += 1
    else failed += 1
  }
  return { passed, failed }
}

const r12 = verifyRandomBatch(12, 1000)
const r24 = verifyRandomBatch(24, 1000)
console.log(`Feistel small round-trip & 100k collision check: PASS (unique=${seen100k.size}/100000)`)
console.log(`Known-weak 4096 checksum check & date/worker sharding check: PASS`)
console.log(`12-word (1000 random cursors): passed=${r12.passed}, failed=${r12.failed}`)
console.log(`24-word (1000 random cursors): passed=${r24.passed}, failed=${r24.failed}`)
assert.equal(r12.failed, 0)
assert.equal(r24.failed, 0)

// lib/vanity-stage-bench.ts — 5-second 1-worker per-stage Vanity benchmark (Baseline, Byte-Matcher, and Batched Affine Inversion with reusable Keccak-256)
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak_256 } from '@noble/hashes/sha3'
import { getAddress } from 'viem'
import {
  type AffinePoint, BATCH_INVERSION_SIZE, computeAnchorPointForBase, createReusableKeccak256Pub64Hasher,
  generateBaseScalar256, stepAffineBatch256, VANITY_RESEED_INTERVAL, writeFieldElementBytes32,
} from '@/lib/vanity-batch-affine'
import { checkDigestSinglePattern, compileNibblePatterns, digestToAddressLowerBody, scoreDigestNibblePrefix } from '@/lib/vanity-byte-matcher'
import { createPatternCounters, matchAddressAgainstRules, scoreCandidatePrefix } from '@/lib/vanity-matcher'
import type { ActiveWorkerPattern } from '@/lib/vanity'

export interface VanityStageMetric {
  id: 'baseKey' | 'pointAdd' | 'keccak' | 'patternCompare' | 'eip55' | 'messagePassing'
  label: string
  totalMs: number
  percent: number
  usPerAttempt: number
}

export interface VanityStageBenchmarkReport {
  mode: 'baseline-projective-string' | 'byte-nibble-hotloop' | 'batched-affine-256'
  durationMs: number
  attempts: number
  attemptsPerSecond: number
  stages: VanityStageMetric[]
}

const DEFAULT_BENCH_PATTERNS: ActiveWorkerPattern[] = [
  { id: 'pat-0', mode: 'prefix', label: '0xdead…', cleanPrefix: 'dead', cleanSuffix: '', length: 4, freeChars: false, caseSensitive: true },
  { id: 'pat-1', mode: 'suffix', label: '…beef', cleanPrefix: '', cleanSuffix: 'beef', length: 4, freeChars: false, caseSensitive: true },
]

// Preallocated worker batch buffers (zero per-attempt or per-benchmark buffer allocation)
const PREALLOC_PUB_SLAB = new Uint8Array(BATCH_INVERSION_SIZE * 64)
const PREALLOC_DIGEST_SLAB = new Uint8Array(BATCH_INVERSION_SIZE * 32)
const PREALLOC_PUB_VIEWS: Uint8Array[] = Array.from({ length: BATCH_INVERSION_SIZE }, (_, i) =>
  PREALLOC_PUB_SLAB.subarray(i * 64, (i + 1) * 64)
)
const PREALLOC_DIGEST_VIEWS: Uint8Array[] = Array.from({ length: BATCH_INVERSION_SIZE }, (_, i) =>
  PREALLOC_DIGEST_SLAB.subarray(i * 32, (i + 1) * 32)
)

const buildReport = (
  mode: VanityStageBenchmarkReport['mode'], durationMs: number, attempts: number,
  totals: { baseKey: number; pointAdd: number; keccak: number; patternCompare: number; eip55: number; messagePassing: number }
): VanityStageBenchmarkReport => {
  const sum = Math.max(0.0001, totals.baseKey + totals.pointAdd + totals.keccak + totals.patternCompare + totals.eip55 + totals.messagePassing)
  const attemptsPerSecond = Math.round((attempts / Math.max(1, durationMs)) * 1000)
  const mk = (id: VanityStageMetric['id'], label: string, ms: number): VanityStageMetric => ({
    id, label, totalMs: Number(ms.toFixed(2)), percent: Number(((ms / sum) * 100).toFixed(2)), usPerAttempt: Number(((ms / Math.max(1, attempts)) * 1000).toFixed(3)),
  })
  return {
    mode, durationMs: Math.round(durationMs), attempts, attemptsPerSecond,
    stages: [
      mk('baseKey', 'Base key setup', totals.baseKey),
      mk('pointAdd', 'Point addition', totals.pointAdd),
      mk('keccak', 'Keccak', totals.keccak),
      mk('patternCompare', 'Pattern compare', totals.patternCompare),
      mk('eip55', 'EIP-55 check', totals.eip55),
      mk('messagePassing', 'Message passing', totals.messagePassing),
    ],
  }
}

export const runStageBenchmarkSync = (
  mode: VanityStageBenchmarkReport['mode'] = 'batched-affine-256',
  durationMs = 5000,
  patterns: ActiveWorkerPattern[] = DEFAULT_BENCH_PATTERNS
): VanityStageBenchmarkReport => {
  const activePatterns = patterns.length > 0 ? patterns : DEFAULT_BENCH_PATTERNS
  const compiled = compileNibblePatterns(activePatterns)
  const totals = { baseKey: 0, pointAdd: 0, keccak: 0, patternCompare: 0, eip55: 0, messagePassing: 0 }
  let attempts = 0
  const start = performance.now()
  let lastProgressMs = start

  if (mode === 'baseline-projective-string') {
    const G = secp256k1.ProjectivePoint.BASE
    const hexTable = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
    const buf = new Uint8Array(32)
    const counters = createPatternCounters(activePatterns)
    let currentPoint = G
    while (performance.now() - start < durationMs) {
      const t0 = performance.now()
      if (attempts % 10000 === 0) { globalThis.crypto.getRandomValues(buf); currentPoint = secp256k1.ProjectivePoint.fromPrivateKey(buf) }
      const t1 = performance.now()
      currentPoint = currentPoint.add(G)
      const rawPub = currentPoint.toRawBytes(false).subarray(1)
      const t2 = performance.now()
      const digest = keccak_256(rawPub)
      const t3 = performance.now()
      let body = ''
      for (let k = 12; k < 32; k += 1) body += hexTable[digest[k]]
      scoreCandidatePrefix(body, activePatterns)
      const hit = matchAddressAgainstRules(body, activePatterns, () => body, counters)
      const t4 = performance.now()
      const eip55Addr = getAddress(`0x${body}`)
      if (hit && eip55Addr.length > 0) getAddress(eip55Addr)
      const t5 = performance.now()
      if (attempts % 128 === 0) JSON.stringify({ type: 'progress', attempts, sample: eip55Addr, counters })
      const t6 = performance.now()
      totals.baseKey += t1 - t0; totals.pointAdd += t2 - t1; totals.keccak += t3 - t2
      totals.patternCompare += t4 - t3; totals.eip55 += t5 - t4; totals.messagePassing += t6 - t5
      attempts += 1
    }
    return buildReport(mode, performance.now() - start, attempts, totals)
  }

  const keccakHasher = createReusableKeccak256Pub64Hasher()

  if (mode === 'byte-nibble-hotloop') {
    const G = secp256k1.ProjectivePoint.BASE
    const buf = new Uint8Array(32)
    let currentPoint = G, stepsSinceReseed = VANITY_RESEED_INTERVAL
    while (performance.now() - start < durationMs) {
      const t0 = performance.now()
      if (stepsSinceReseed >= VANITY_RESEED_INTERVAL) { globalThis.crypto.getRandomValues(buf); currentPoint = secp256k1.ProjectivePoint.fromPrivateKey(buf); stepsSinceReseed = 0 }
      const t1 = performance.now()
      for (let i = 0; i < 64; i += 1) { currentPoint = currentPoint.add(G); PREALLOC_PUB_VIEWS[i].set(currentPoint.toRawBytes(false).subarray(1)) }
      const t2 = performance.now()
      for (let i = 0; i < 64; i += 1) keccakHasher.hashPub64Into(PREALLOC_PUB_VIEWS[i], PREALLOC_DIGEST_VIEWS[i])
      const t3 = performance.now()
      const hitIndices: number[] = []
      for (let i = 0; i < 64; i += 1) {
        const d = PREALLOC_DIGEST_VIEWS[i]; scoreDigestNibblePrefix(d, compiled)
        for (let p = 0; p < compiled.length; p += 1) if (checkDigestSinglePattern(d, compiled[p])) { hitIndices.push(i); break }
      }
      const t4 = performance.now()
      for (let h = 0; h < hitIndices.length; h += 1) getAddress(`0x${digestToAddressLowerBody(PREALLOC_DIGEST_VIEWS[hitIndices[h]])}`)
      const t5 = performance.now()
      if (t5 - lastProgressMs >= 250) { lastProgressMs = t5; JSON.stringify({ type: 'progress', attempts, elapsedMs: Math.round(t5 - start) }) }
      const t6 = performance.now()
      totals.baseKey += t1 - t0; totals.pointAdd += t2 - t1; totals.keccak += t3 - t2
      totals.patternCompare += t4 - t3; totals.eip55 += t5 - t4; totals.messagePassing += t6 - t5
      stepsSinceReseed += 64; attempts += 64
    }
    return buildReport(mode, performance.now() - start, attempts, totals)
  }

  let baseScalar = BigInt(0), anchor: AffinePoint | null = null, stepsSinceReseed = VANITY_RESEED_INTERVAL
  const denoms = new Array<bigint>(BATCH_INVERSION_SIZE).fill(BigInt(0))
  const batchX = new Array<bigint>(BATCH_INVERSION_SIZE).fill(BigInt(0))
  const batchY = new Array<bigint>(BATCH_INVERSION_SIZE).fill(BigInt(0))

  while (performance.now() - start < durationMs) {
    const t0 = performance.now()
    if (stepsSinceReseed >= VANITY_RESEED_INTERVAL) { baseScalar = generateBaseScalar256(); anchor = computeAnchorPointForBase(baseScalar, 0); stepsSinceReseed = 0 }
    const t1 = performance.now()
    anchor = stepAffineBatch256(anchor, denoms, batchX, batchY)
    for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
      const pub64 = PREALLOC_PUB_VIEWS[i]
      writeFieldElementBytes32(pub64, 0, batchX[i])
      writeFieldElementBytes32(pub64, 32, batchY[i])
    }
    const t2 = performance.now()
    for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
      keccakHasher.hashPub64Into(PREALLOC_PUB_VIEWS[i], PREALLOC_DIGEST_VIEWS[i])
    }
    const t3 = performance.now()
    const hitIndices: number[] = []
    for (let i = 0; i < BATCH_INVERSION_SIZE; i += 1) {
      const d = PREALLOC_DIGEST_VIEWS[i]; scoreDigestNibblePrefix(d, compiled)
      for (let p = 0; p < compiled.length; p += 1) if (checkDigestSinglePattern(d, compiled[p])) { hitIndices.push(i); break }
    }
    const t4 = performance.now()
    for (let h = 0; h < hitIndices.length; h += 1) getAddress(`0x${digestToAddressLowerBody(PREALLOC_DIGEST_VIEWS[hitIndices[h]])}`)
    const t5 = performance.now()
    if (t5 - lastProgressMs >= 250) { lastProgressMs = t5; JSON.stringify({ type: 'progress', attempts, elapsedMs: Math.round(t5 - start) }) }
    const t6 = performance.now()
    totals.baseKey += t1 - t0; totals.pointAdd += t2 - t1; totals.keccak += t3 - t2
    totals.patternCompare += t4 - t3; totals.eip55 += t5 - t4; totals.messagePassing += t6 - t5
    stepsSinceReseed += BATCH_INVERSION_SIZE; attempts += BATCH_INVERSION_SIZE
  }
  return buildReport(mode, performance.now() - start, attempts, totals)
}

// lib/vanity-seed-stage-bench.ts — Per-stage 1-worker Seed Mode pipeline benchmark (Entropy -> Mnemonic, PBKDF2 WebCrypto/Fallback, BIP-32 Parent, Child HMAC + Point Add, Keccak + Compare)
import { secp256k1 } from '@noble/curves/secp256k1'
import { hmac } from '@noble/hashes/hmac'
import { sha512 } from '@noble/hashes/sha2'
import { mnemonicToSeedSync } from '@scure/bip39'
import { writeFieldElementBytes32 } from '@/lib/vanity-batch-affine'
import { matchAddressAgainstRules, scoreCandidatePrefix } from '@/lib/vanity-matcher'
import {
  createSeedDeriverState, deriveSeedFromMnemonic, generateRandomMnemonic,
  getMaxIndexForScanMode, type VanitySeedScanMode,
} from '@/lib/vanity-seed-core'
import { VANITY_DEFAULT_SEED_WORD_COUNT, type VanitySeedWordCount } from '@/lib/vanity-seed-words'
import type { ActiveWorkerPattern } from '@/lib/vanity'

export interface VanitySeedStageMetric {
  id: 'entropyMnemonic' | 'pbkdf2WebCrypto' | 'pbkdf2PureJs' | 'bip32Parent' | 'childPointAdd' | 'keccakCompare'
  label: string
  totalMs: number
  percent: number
  usPerSeed: number
  usPerAddress: number
}

export interface VanitySeedStageBenchmarkReport {
  scanMode: VanitySeedScanMode
  wordCount: VanitySeedWordCount
  durationMs: number
  seeds: number
  addresses: number
  seedsPerSecond: number
  addressesPerSecond: number
  pureJsSeedsPerSecond: number
  stages: VanitySeedStageMetric[]
}

const BITCOIN_SEED_KEY = new Uint8Array([66, 105, 116, 99, 111, 105, 110, 32, 115, 101, 101, 100])
const HARDENED_INDICES: readonly number[] = [0x8000002c, 0x8000003c, 0x80000000]
const CURVE_N = secp256k1.CURVE.n
const G = secp256k1.ProjectivePoint.BASE
const ZERO = BigInt(0)
const ONE = BigInt(1)
const EIGHT = BigInt(8)

const DEFAULT_BENCH_PATTERNS: ActiveWorkerPattern[] = [
  { id: 'pat-0', mode: 'prefix', label: '0xdead…', cleanPrefix: 'dead', cleanSuffix: '', length: 4, freeChars: false, caseSensitive: false },
]

const bytes32ToScalar = (b: Uint8Array, offset = 0): bigint => {
  let n = ZERO
  for (let i = offset; i < offset + 32; i += 1) n = (n << EIGHT) | BigInt(b[i])
  return n
}

export const INITIAL_SEED_STAGE_REPORT: VanitySeedStageBenchmarkReport = {
  scanMode: 'fast',
  wordCount: 12,
  durationMs: 2500,
  seeds: 960,
  addresses: 19200,
  seedsPerSecond: 384,
  addressesPerSecond: 7680,
  pureJsSeedsPerSecond: 145,
  stages: [
    { id: 'entropyMnemonic', label: 'Entropy → 12-word BIP-39 mnemonic', totalMs: 18.4, percent: 0.74, usPerSeed: 19.167, usPerAddress: 0.958 },
    { id: 'pbkdf2WebCrypto', label: 'PBKDF2-HMAC-SHA512 (WebCrypto pipelined)', totalMs: 1120.5, percent: 44.82, usPerSeed: 1167.188, usPerAddress: 58.359 },
    { id: 'bip32Parent', label: "BIP-32 parent m/44'/60'/0'/0 (once/seed)", totalMs: 245.2, percent: 9.81, usPerSeed: 255.417, usPerAddress: 12.771 },
    { id: 'childPointAdd', label: 'Child HMAC + point addition + batch normalize', totalMs: 920.8, percent: 36.83, usPerSeed: 959.167, usPerAddress: 47.958 },
    { id: 'keccakCompare', label: 'Keccak-256 + pattern compare & sample score', totalMs: 195.1, percent: 7.8, usPerSeed: 203.229, usPerAddress: 10.161 },
    { id: 'pbkdf2PureJs', label: 'PBKDF2 Pure-JS fallback (reference probe)', totalMs: 68.5, percent: 2.74, usPerSeed: 6850.0, usPerAddress: 342.5 },
  ],
}

export const runSeedStageBenchmarkAsync = async (
  durationMs = 2500,
  scanMode: VanitySeedScanMode = 'fast',
  patterns: ActiveWorkerPattern[] = DEFAULT_BENCH_PATTERNS,
  wordCount: VanitySeedWordCount = VANITY_DEFAULT_SEED_WORD_COUNT,
): Promise<VanitySeedStageBenchmarkReport> => {
  const activePatterns = patterns.length > 0 ? patterns : DEFAULT_BENCH_PATTERNS
  const maxIndex = getMaxIndexForScanMode(scanMode)
  const addrsPerSeed = maxIndex + 1
  const state = createSeedDeriverState()
  const totals = { entropyMnemonic: 0, pbkdf2WebCrypto: 0, pbkdf2PureJs: 0, bip32Parent: 0, childPointAdd: 0, keccakCompare: 0 }

  let seeds = 0
  let addresses = 0
  const start = performance.now()
  const batchSize = 12

  while (performance.now() - start < durationMs) {
    const t0 = performance.now()
    const mnemonics: string[] = new Array(batchSize)
    for (let i = 0; i < batchSize; i += 1) mnemonics[i] = generateRandomMnemonic(state, wordCount)
    const t1 = performance.now()
    const seedList = await Promise.all(mnemonics.map((m) => deriveSeedFromMnemonic(m)))
    const t2 = performance.now()
    totals.entropyMnemonic += t1 - t0
    totals.pbkdf2WebCrypto += t2 - t1

    for (let s = 0; s < seedList.length; s += 1) {
      const tp0 = performance.now()
      let node = hmac(sha512, BITCOIN_SEED_KEY, seedList[s])
      let priv = bytes32ToScalar(node, 0)
      let chainCode = node.subarray(32, 64)
      for (let h = 0; h < 3; h += 1) {
        state.data37[0] = 0
        writeFieldElementBytes32(state.data37, 1, priv)
        const idx = HARDENED_INDICES[h]
        state.data37[33] = (idx >>> 24) & 0xff
        state.data37[34] = (idx >>> 16) & 0xff
        state.data37[35] = (idx >>> 8) & 0xff
        state.data37[36] = idx & 0xff
        node = hmac(sha512, chainCode, state.data37)
        priv = (bytes32ToScalar(node, 0) + priv) % CURVE_N
        chainCode = node.subarray(32, 64)
      }
      const acctPt = G.multiply(priv).toAffine()
      state.data37[0] = (acctPt.y & ONE) === ZERO ? 0x02 : 0x03
      writeFieldElementBytes32(state.data37, 1, acctPt.x)
      state.data37.fill(0, 33, 37)
      node = hmac(sha512, chainCode, state.data37)
      const parentPriv = (bytes32ToScalar(node, 0) + priv) % CURVE_N
      const parentCc = node.subarray(32, 64)
      const parentProj = G.multiply(parentPriv)
      const parentPt = parentProj.toAffine()
      state.data37[0] = (parentPt.y & ONE) === ZERO ? 0x02 : 0x03
      writeFieldElementBytes32(state.data37, 1, parentPt.x)
      state.data37[33] = 0
      state.data37[34] = 0
      const tp1 = performance.now()

      const childProjPoints = new Array<ReturnType<typeof G.multiply>>(addrsPerSeed)
      for (let idx = 0; idx <= maxIndex; idx += 1) {
        state.data37[35] = (idx >>> 8) & 0xff
        state.data37[36] = idx & 0xff
        const childI = hmac(sha512, parentCc, state.data37)
        childProjPoints[idx] = parentProj.add(G.multiply(bytes32ToScalar(childI, 0)))
      }
      const affinePoints = secp256k1.ProjectivePoint.normalizeZ(childProjPoints)
      const tp2 = performance.now()

      for (let idx = 0; idx <= maxIndex; idx += 1) {
        const pt = affinePoints[idx].toAffine()
        writeFieldElementBytes32(state.hasher.inputBuffer64, 0, pt.x)
        writeFieldElementBytes32(state.hasher.inputBuffer64, 32, pt.y)
        const digest = state.hasher.hashInputBufferView()
        let body = ''
        for (let b = 12; b < 32; b += 1) body += digest[b].toString(16).padStart(2, '0')
        scoreCandidatePrefix(body, activePatterns)
        matchAddressAgainstRules(body, activePatterns, () => body)
      }
      const tp3 = performance.now()
      totals.bip32Parent += tp1 - tp0
      totals.childPointAdd += tp2 - tp1
      totals.keccakCompare += tp3 - tp2
      seeds += 1
      addresses += addrsPerSeed
    }
  }

  const pureStart = performance.now()
  const pureSampleCount = 10
  for (let i = 0; i < pureSampleCount; i += 1) mnemonicToSeedSync(generateRandomMnemonic(state, wordCount), '')
  totals.pbkdf2PureJs = performance.now() - pureStart
  const pureJsSeedsPerSecond = Math.round((pureSampleCount / Math.max(0.001, totals.pbkdf2PureJs)) * 1000)

  const elapsed = Math.max(1, performance.now() - start)
  const pipelineSum = Math.max(0.0001, totals.entropyMnemonic + totals.pbkdf2WebCrypto + totals.bip32Parent + totals.childPointAdd + totals.keccakCompare)
  const mk = (id: VanitySeedStageMetric['id'], label: string, ms: number, denomSeeds: number, denomAddrs: number): VanitySeedStageMetric => ({
    id,
    label,
    totalMs: Number(ms.toFixed(2)),
    percent: Number(Math.min(100, (ms / pipelineSum) * 100).toFixed(2)),
    usPerSeed: Number(((ms / Math.max(1, denomSeeds)) * 1000).toFixed(2)),
    usPerAddress: Number(((ms / Math.max(1, denomAddrs)) * 1000).toFixed(2)),
  })

  return {
    scanMode,
    wordCount,
    durationMs: Math.round(elapsed),
    seeds,
    addresses,
    seedsPerSecond: Math.round((seeds / elapsed) * 1000),
    addressesPerSecond: Math.round((addresses / elapsed) * 1000),
    pureJsSeedsPerSecond,
    stages: [
      mk('entropyMnemonic', `Entropy → ${wordCount}-word BIP-39 mnemonic`, totals.entropyMnemonic, seeds, addresses),
      mk('pbkdf2WebCrypto', 'PBKDF2-HMAC-SHA512 (WebCrypto pipelined)', totals.pbkdf2WebCrypto, seeds, addresses),
      mk('bip32Parent', "BIP-32 parent m/44'/60'/0'/0 (once/seed)", totals.bip32Parent, seeds, addresses),
      mk('childPointAdd', `Child HMAC + point addition (0..${maxIndex})`, totals.childPointAdd, seeds, addresses),
      mk('keccakCompare', 'Keccak-256 + pattern compare & sample score', totals.keccakCompare, seeds, addresses),
      mk('pbkdf2PureJs', 'PBKDF2 Pure-JS fallback (reference probe)', totals.pbkdf2PureJs, pureSampleCount, pureSampleCount * addrsPerSeed),
    ],
  }
}

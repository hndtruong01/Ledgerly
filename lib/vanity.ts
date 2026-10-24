// lib/vanity.ts — Multi-worker secp256k1 point-addition vanity generator with per-pattern counters, bestMatch, and nearMissCount
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak_256 } from '@noble/hashes/sha3'
import { getAddress } from 'viem'
import { privateKeyToAddress } from 'viem/accounts'
import { createPatternCounters, matchAddressAgainstRules, scoreCandidatePrefix } from '@/lib/vanity-matcher'
import {
  compileVanityConfig, CONFIRM_EXPECTED_SECONDS, formatDurationEta, formatProbabilityReadout,
  MAX_ALLOWED_EXPECTED_SECONDS, MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERNS,
  WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
  type CompiledVanityPattern, type VanityMatchMode, type VanityPatternCounter,
  type VanityPatternInput, type VanityPatternMatchResult, type VanityPatternMode,
  type VanityPerPatternCounters, type VanitySearchConfigValidation,
  type VanityStopMode, type VanityStopReason,
} from '@/lib/vanity-rules'

export {
  compileVanityConfig, CONFIRM_EXPECTED_SECONDS, createPatternCounters, formatDurationEta, formatProbabilityReadout,
  matchAddressAgainstRules, MAX_ALLOWED_EXPECTED_SECONDS, MAX_VANITY_HEX_LENGTH,
  MAX_VANITY_PATTERNS, scoreCandidatePrefix, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
  type CompiledVanityPattern, type VanityMatchMode, type VanityPatternCounter,
  type VanityPatternInput, type VanityPatternMatchResult, type VanityPatternMode,
  type VanityPerPatternCounters, type VanitySearchConfigValidation,
  type VanityStopMode, type VanityStopReason,
}

export const MIN_VANITY_WORKERS = 1
export const MAX_VANITY_WORKERS = 8
export const VANITY_RESEED_INTERVAL = 1_000_000

const ZERO = BigInt(0)
const ONE = BigInt(1)
const EIGHT = BigInt(8)
const BYTE_MASK = BigInt(0xff)
const CURVE_N = secp256k1.CURVE.n
const GENERATOR_POINT = secp256k1.ProjectivePoint.BASE
const HEX_TABLE: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

export interface VanityCandidateSample {
  address: string
  matchedPrefixLen: number
  targetLen: number
  isNearMiss: boolean
  highlightRange?: [number, number]
}

export type ActiveWorkerPattern = Pick<
  CompiledVanityPattern,
  'id' | 'mode' | 'label' | 'cleanPrefix' | 'cleanSuffix' | 'length' | 'freeChars' | 'caseSensitive'
>

export type VanityWorkerCommand =
  | { type: 'start'; patterns: ActiveWorkerPattern[] }
  | { type: 'stop' }

export type VanityWorkerEvent =
  | {
      type: 'progress'
      attempts: number
      attemptsPerSecond: number
      elapsedMs: number
      nearMissCount: number
      bestMatch: VanityCandidateSample | null
      patternStats: VanityPerPatternCounters
    }
  | {
      type: 'sample'
      sample: VanityCandidateSample
      workerAttemptsPerSec: number
      nearMissCount: number
      bestMatch: VanityCandidateSample | null
      patternStats: VanityPerPatternCounters
    }
  | {
      type: 'found'
      address: string
      privateKey: `0x${string}`
      matchedPattern: string
      matchedPatternIds: string[]
      highlightRanges: Array<[number, number]>
      attempts: number
      elapsedMs: number
      nearMissCount: number
      bestMatch: VanityCandidateSample | null
      patternStats: VanityPerPatternCounters
    }
  | {
      type: 'stopped'
      attempts: number
      elapsedMs: number
      nearMissCount: number
      bestMatch: VanityCandidateSample | null
      patternStats: VanityPerPatternCounters
    }
  | { type: 'error'; message: string }

export const clampWorkerCount = (count?: number): number => {
  const fallback = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency - 1 : 1
  const raw = typeof count === 'number' && Number.isFinite(count) ? Math.floor(count) : fallback
  return Math.max(MIN_VANITY_WORKERS, Math.min(MAX_VANITY_WORKERS, raw))
}

export const getDefaultWorkerCount = (): number => clampWorkerCount()

const bytesToScalar = (b: Uint8Array): bigint => {
  let n = ZERO
  for (let i = 0; i < b.length; i += 1) n = (n << EIGHT) | BigInt(b[i])
  return n
}

const scalarToBytes32 = (scalar: bigint): Uint8Array => {
  const out = new Uint8Array(32)
  let t = scalar
  for (let i = 31; i >= 0; i -= 1) { out[i] = Number(t & BYTE_MASK); t >>= EIGHT }
  return out
}

const generateBaseScalar256 = (): bigint => {
  const buf = new Uint8Array(32)
  const limit = CURVE_N - BigInt(VANITY_RESEED_INTERVAL)
  while (true) {
    globalThis.crypto.getRandomValues(buf)
    const c = bytesToScalar(buf)
    if (c >= ONE && c < limit) return c
  }
}

export const verifyAndFormatMatch = (privateKey: `0x${string}`, expectedAddressLower: string): string => {
  const recomputed = privateKeyToAddress(privateKey)
  if (recomputed.toLowerCase() !== expectedAddressLower.toLowerCase()) {
    throw new Error('Address verification mismatch against viem privateKeyToAddress')
  }
  return recomputed
}

export const createVanityStepper = (onCandidatePublicAddress?: (address: string) => void) => {
  let baseScalar = ZERO
  let currentPoint = GENERATOR_POINT
  let stepsSinceReseed = VANITY_RESEED_INTERVAL
  let cumulativeNearMisses = 0
  let cumulativeBestMatch: VanityCandidateSample | null = null
  const patternCounters: VanityPerPatternCounters = {}

  const reseed = (): void => {
    baseScalar = generateBaseScalar256()
    currentPoint = secp256k1.ProjectivePoint.fromPrivateKey(scalarToBytes32(baseScalar))
    stepsSinceReseed = 0
  }

  const cloneCounters = (): VanityPerPatternCounters => {
    const out: VanityPerPatternCounters = {}
    for (const [k, v] of Object.entries(patternCounters)) out[k] = { tested: v.tested, hits: v.hits }
    return out
  }

  return {
    getBaseKeyDigestHex: (): string => Array.from(keccak_256(scalarToBytes32(baseScalar)), (b) => HEX_TABLE[b]).join(''),
    stepBatch: (patterns: ActiveWorkerPattern[], count: number) => {
      const matches: Array<{
        address: string
        privateKey: `0x${string}`
        matchedPattern: string
        matchedPatternIds: string[]
        highlightRanges: Array<[number, number]>
        stepIndex: number
      }> = []
      let batchSample: VanityCandidateSample | null = null

      let stepsTaken = 0
      for (let i = 0; i < count; i += 1) {
        if (stepsSinceReseed >= VANITY_RESEED_INTERVAL) reseed()
        else if (stepsSinceReseed > 0) currentPoint = currentPoint.add(GENERATOR_POINT)
        const offset = stepsSinceReseed
        stepsSinceReseed += 1
        stepsTaken += 1

        const digest = keccak_256(currentPoint.toRawBytes(false).subarray(1))
        let body = ''
        for (let k = 12; k < 32; k += 1) body += HEX_TABLE[digest[k]]

        if (onCandidatePublicAddress) onCandidatePublicAddress(getAddress(`0x${body}`))

        const score = scoreCandidatePrefix(body, patterns)
        if (score.isNearMiss) cumulativeNearMisses += 1
        if (!cumulativeBestMatch || score.matchedPrefixLen > cumulativeBestMatch.matchedPrefixLen) {
          cumulativeBestMatch = { address: `0x${body}`, ...score }
        }
        if (!batchSample || score.matchedPrefixLen > batchSample.matchedPrefixLen) {
          batchSample = { address: `0x${body}`, ...score }
        }

        const hit = matchAddressAgainstRules(body, patterns, () => getAddress(`0x${body}`).slice(2), patternCounters)
        if (hit) {
          const matchedScalar = (baseScalar + BigInt(offset)) % CURVE_N
          const privateKey = `0x${matchedScalar.toString(16).padStart(64, '0')}` as `0x${string}`
          const verifiedAddress = verifyAndFormatMatch(privateKey, `0x${body}`)
          matches.push({
            address: verifiedAddress,
            privateKey,
            matchedPattern: hit.label,
            matchedPatternIds: hit.matchedPatternIds,
            highlightRanges: hit.highlightRanges,
            stepIndex: stepsTaken,
          })
          break
        }
      }
      return {
        matches,
        bestSample: batchSample,
        bestMatchOverall: cumulativeBestMatch,
        nearMissCount: cumulativeNearMisses,
        attemptsDone: stepsTaken,
        patternStats: cloneCounters(),
      }
    },
  }
}

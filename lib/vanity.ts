// lib/vanity.ts — Multi-worker secp256k1 point-addition vanity generator with continuous matches, stop modes, and activity sampling
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak_256 } from '@noble/hashes/sha3'
import { privateKeyToAddress } from 'viem/accounts'
import {
  compileVanityConfig,
  formatDurationEta,
  matchAddressAgainstRules,
  MAX_VANITY_HEX_LENGTH,
  MAX_VANITY_PATTERNS,
  scoreCandidatePrefix,
  WARN_VANITY_HEX_LENGTH,
  type CompiledVanityPattern,
  type VanityMatchMode,
  type VanityPatternInput,
  type VanityRepeatingConfig,
  type VanitySearchConfigValidation,
  type VanityStopMode,
} from '@/lib/vanity-rules'

export {
  compileVanityConfig,
  formatDurationEta,
  matchAddressAgainstRules,
  MAX_VANITY_HEX_LENGTH,
  MAX_VANITY_PATTERNS,
  scoreCandidatePrefix,
  WARN_VANITY_HEX_LENGTH,
  type CompiledVanityPattern,
  type VanityMatchMode,
  type VanityPatternInput,
  type VanityRepeatingConfig,
  type VanitySearchConfigValidation,
  type VanityStopMode,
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
}

export type VanityWorkerCommand =
  | {
      type: 'start'
      mode: VanityMatchMode
      patterns: Array<{ id: string; label: string; cleanPrefix: string; cleanSuffix: string }>
      repeating: VanityRepeatingConfig
    }
  | { type: 'stop' }

export type VanityWorkerEvent =
  | { type: 'progress'; attempts: number; attemptsPerSecond: number; elapsedMs: number }
  | { type: 'sample'; sample: VanityCandidateSample; workerAttemptsPerSec: number }
  | { type: 'found'; address: string; privateKey: `0x${string}`; matchedPattern: string; attempts: number; elapsedMs: number }
  | { type: 'stopped'; attempts: number; elapsedMs: number }
  | { type: 'error'; message: string }

export interface VanityPoolCallbacks {
  onProgress: (attempts: number, attemptsPerSecond: number, elapsedMs: number) => void
  onSample?: (sample: VanityCandidateSample, workerAttemptsPerSec: number) => void
  onFound: (address: string, privateKey: `0x${string}`, matchedPattern: string, attempts: number, elapsedMs: number) => void
  onStopped: (attempts: number, elapsedMs: number) => void
  onError: (message: string) => void
}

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

export const createVanityStepper = () => {
  let baseScalar = ZERO
  let currentPoint = GENERATOR_POINT
  let stepsSinceReseed = VANITY_RESEED_INTERVAL
  const reseed = (): void => {
    baseScalar = generateBaseScalar256()
    currentPoint = secp256k1.ProjectivePoint.fromPrivateKey(scalarToBytes32(baseScalar))
    stepsSinceReseed = 0
  }

  return {
    stepBatch: (
      mode: VanityMatchMode,
      patterns: Array<{ label: string; cleanPrefix: string; cleanSuffix: string }>,
      repeating: VanityRepeatingConfig,
      count: number
    ): {
      matches: Array<{ address: string; privateKey: `0x${string}`; matchedPattern: string; stepIndex: number }>
      bestSample: VanityCandidateSample | null
      attemptsDone: number
    } => {
      const matches: Array<{ address: string; privateKey: `0x${string}`; matchedPattern: string; stepIndex: number }> = []
      let bestSample: VanityCandidateSample | null = null

      for (let i = 0; i < count; i += 1) {
        if (stepsSinceReseed >= VANITY_RESEED_INTERVAL) reseed()
        else if (stepsSinceReseed > 0) currentPoint = currentPoint.add(GENERATOR_POINT)
        const offset = stepsSinceReseed
        stepsSinceReseed += 1

        const digest = keccak_256(currentPoint.toRawBytes(false).subarray(1))
        let body = ''
        for (let k = 12; k < 32; k += 1) body += HEX_TABLE[digest[k]]

        if (!bestSample || i % 128 === 0) {
          const score = scoreCandidatePrefix(body, patterns, repeating)
          if (!bestSample || score.matchedPrefixLen > bestSample.matchedPrefixLen) {
            bestSample = { address: `0x${body}`, ...score }
          }
        }

        const matchedPattern = matchAddressAgainstRules(body, mode, patterns, repeating)
        if (matchedPattern) {
          const matchedScalar = (baseScalar + BigInt(offset)) % CURVE_N
          const privateKey = `0x${matchedScalar.toString(16).padStart(64, '0')}` as `0x${string}`
          const verifiedAddress = verifyAndFormatMatch(privateKey, `0x${body}`)
          matches.push({ address: verifiedAddress, privateKey, matchedPattern, stepIndex: i + 1 })
        }
      }
      return { matches, bestSample, attemptsDone: count }
    },
  }
}

export const createVanityWorkerPool = (
  params: {
    mode: VanityMatchMode
    patterns: Array<{ id: string; label: string; cleanPrefix: string; cleanSuffix: string }>
    repeating: VanityRepeatingConfig
    workerCount?: number
    stopMode?: VanityStopMode
    targetMatches?: number
    targetSeconds?: number
    spawnWorker: () => Worker
  } & VanityPoolCallbacks
): { stop: () => void; workerCount: number } => {
  const count = clampWorkerCount(params.workerCount)
  const stopMode = params.stopMode ?? 'matches'
  const maxMatches = Math.max(1, Math.min(50, params.targetMatches ?? 5))
  const maxDurationMs = Math.max(1, Math.min(600, params.targetSeconds ?? 30)) * 1000
  const workers: Worker[] = []
  const attemptsByWorker = new Array<number>(count).fill(0)
  const seenAddresses = new Set<string>()
  const startTimeMs = performance.now()
  let active = true
  let durationTimer: ReturnType<typeof setTimeout> | null = null

  const getTotal = (): number => attemptsByWorker.reduce((sum, n) => sum + n, 0)
  const terminateAll = (): void => {
    active = false
    if (durationTimer) { clearTimeout(durationTimer); durationTimer = null }
    while (workers.length > 0) workers.pop()?.terminate()
  }

  if (stopMode === 'duration') {
    durationTimer = setTimeout(() => {
      if (!active) return
      const total = getTotal()
      const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
      terminateAll()
      params.onStopped(total, elapsedMs)
    }, maxDurationMs)
  }

  for (let idx = 0; idx < count; idx += 1) {
    const worker = params.spawnWorker()
    workers.push(worker)
    worker.onmessage = (e: MessageEvent<VanityWorkerEvent>): void => {
      if (!active) return
      const ev = e.data
      if (ev.type === 'progress') {
        attemptsByWorker[idx] = ev.attempts
        const total = getTotal()
        const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
        params.onProgress(total, Math.round((total / elapsedMs) * 1000), elapsedMs)
      } else if (ev.type === 'sample') {
        params.onSample?.(ev.sample, ev.workerAttemptsPerSec)
      } else if (ev.type === 'found') {
        attemptsByWorker[idx] = ev.attempts
        const total = getTotal()
        const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
        try {
          const verified = verifyAndFormatMatch(ev.privateKey, ev.address)
          const lower = verified.toLowerCase()
          if (seenAddresses.has(lower)) return
          seenAddresses.add(lower)
          params.onFound(verified, ev.privateKey, ev.matchedPattern, total, elapsedMs)
          if (stopMode === 'matches' && seenAddresses.size >= maxMatches) {
            terminateAll()
            params.onStopped(total, elapsedMs)
          }
        } catch (err: unknown) {
          terminateAll()
          params.onError(err instanceof Error ? err.message : 'Verification failed')
        }
      } else if (ev.type === 'error') {
        terminateAll()
        params.onError(ev.message)
      }
    }
    worker.onerror = (err: ErrorEvent): void => {
      if (!active) return
      terminateAll()
      params.onError(err.message || 'Vanity worker execution error')
    }
    worker.postMessage({ type: 'start', mode: params.mode, patterns: params.patterns, repeating: params.repeating } satisfies VanityWorkerCommand)
  }

  return {
    workerCount: count,
    stop: (): void => {
      if (!active) return
      const total = getTotal()
      const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
      terminateAll()
      params.onStopped(total, elapsedMs)
    },
  }
}

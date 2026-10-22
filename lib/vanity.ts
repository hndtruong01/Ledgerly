// lib/vanity.ts — Multi-worker secp256k1 point-addition vanity generator with @noble/curves, @noble/hashes keccak_256, and viem verification
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak_256 } from '@noble/hashes/sha3'
import { privateKeyToAddress } from 'viem/accounts'

export const MAX_VANITY_HEX_LENGTH = 8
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

export interface VanityPatternInput { prefix: string; suffix: string }
export interface VanityValidationResult {
  valid: boolean; cleanPrefix: string; cleanSuffix: string; totalLength: number; error: string | null
}
export type VanityWorkerCommand = { type: 'start'; prefix: string; suffix: string } | { type: 'stop' }
export type VanityWorkerEvent =
  | { type: 'progress'; attempts: number; attemptsPerSecond: number; elapsedMs: number }
  | { type: 'found'; address: string; privateKey: `0x${string}`; attempts: number; elapsedMs: number }
  | { type: 'stopped'; attempts: number; elapsedMs: number }
  | { type: 'error'; message: string }

export interface VanityStepper {
  stepBatch: (cleanPrefix: string, cleanSuffix: string, count: number) => {
    matched: { address: string; privateKey: `0x${string}` } | null
    attemptsDone: number
  }
}

export interface VanityPoolCallbacks {
  onProgress: (attempts: number, attemptsPerSecond: number, elapsedMs: number) => void
  onFound: (address: string, privateKey: `0x${string}`, attempts: number, elapsedMs: number) => void
  onStopped: (attempts: number, elapsedMs: number) => void
  onError: (message: string) => void
}

export const clampWorkerCount = (count?: number): number => {
  const fallback = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency - 1 : 1
  const raw = typeof count === 'number' && Number.isFinite(count) ? Math.floor(count) : fallback
  return Math.max(MIN_VANITY_WORKERS, Math.min(MAX_VANITY_WORKERS, raw))
}

export const getDefaultWorkerCount = (): number => clampWorkerCount()

const stripHexPrefix = (val: string): string => {
  const trimmed = val.trim()
  return trimmed.toLowerCase().startsWith('0x') ? trimmed.slice(2) : trimmed
}

export const validateVanityPattern = (input: VanityPatternInput): VanityValidationResult => {
  const cleanPrefix = stripHexPrefix(input.prefix).toLowerCase()
  const cleanSuffix = stripHexPrefix(input.suffix).toLowerCase()
  const totalLength = cleanPrefix.length + cleanSuffix.length
  if (totalLength === 0) {
    return { valid: false, cleanPrefix, cleanSuffix, totalLength: 0, error: 'Provide at least 1 hex character in prefix or suffix.' }
  }
  if (!/^[0-9a-f]*$/.test(cleanPrefix) || !/^[0-9a-f]*$/.test(cleanSuffix)) {
    return { valid: false, cleanPrefix, cleanSuffix, totalLength, error: 'Pattern may only contain hexadecimal characters (0-9, a-f).' }
  }
  if (totalLength > MAX_VANITY_HEX_LENGTH) {
    return {
      valid: false, cleanPrefix, cleanSuffix, totalLength,
      error: `Combined prefix + suffix length (${totalLength}) exceeds maximum of ${MAX_VANITY_HEX_LENGTH} hex characters.`,
    }
  }
  return { valid: true, cleanPrefix, cleanSuffix, totalLength, error: null }
}

const bytesToScalar = (bytes: Uint8Array): bigint => {
  let n = ZERO
  for (let i = 0; i < bytes.length; i += 1) n = (n << EIGHT) | BigInt(bytes[i])
  return n
}

const scalarToBytes32 = (scalar: bigint): Uint8Array => {
  const out = new Uint8Array(32)
  let temp = scalar
  for (let i = 31; i >= 0; i -= 1) { out[i] = Number(temp & BYTE_MASK); temp >>= EIGHT }
  return out
}

const scalarToHex32 = (scalar: bigint): `0x${string}` => `0x${scalar.toString(16).padStart(64, '0')}` as `0x${string}`

const generateBaseScalar256 = (): bigint => {
  const buf = new Uint8Array(32)
  const limit = CURVE_N - BigInt(VANITY_RESEED_INTERVAL)
  while (true) {
    globalThis.crypto.getRandomValues(buf)
    const candidate = bytesToScalar(buf)
    if (candidate >= ONE && candidate < limit) return candidate
  }
}

const addressBytesToHexBody = (digest: Uint8Array): string => {
  let out = ''
  for (let i = 12; i < 32; i += 1) out += HEX_TABLE[digest[i]]
  return out
}

export const matchesVanityPattern = (address: string, cleanPrefix: string, cleanSuffix: string): boolean => {
  const body = stripHexPrefix(address).toLowerCase()
  return (!cleanPrefix || body.startsWith(cleanPrefix)) && (!cleanSuffix || body.endsWith(cleanSuffix))
}

export const verifyAndFormatMatch = (privateKey: `0x${string}`, expectedAddressLower: string): string => {
  const recomputed = privateKeyToAddress(privateKey)
  if (recomputed.toLowerCase() !== expectedAddressLower.toLowerCase()) {
    throw new Error('Address verification mismatch against viem privateKeyToAddress')
  }
  return recomputed
}

export const createVanityStepper = (): VanityStepper => {
  let baseScalar = ZERO
  let currentPoint = GENERATOR_POINT
  let stepsSinceReseed = VANITY_RESEED_INTERVAL

  const reseed = (): void => {
    baseScalar = generateBaseScalar256()
    currentPoint = secp256k1.ProjectivePoint.fromPrivateKey(scalarToBytes32(baseScalar))
    stepsSinceReseed = 0
  }

  return {
    stepBatch: (cleanPrefix: string, cleanSuffix: string, count: number) => {
      for (let i = 0; i < count; i += 1) {
        if (stepsSinceReseed >= VANITY_RESEED_INTERVAL) reseed()
        else if (stepsSinceReseed > 0) currentPoint = currentPoint.add(GENERATOR_POINT)
        const offset = stepsSinceReseed
        stepsSinceReseed += 1

        const uncompressed64 = currentPoint.toRawBytes(false).subarray(1)
        const body = addressBytesToHexBody(keccak_256(uncompressed64))
        if ((!cleanPrefix || body.startsWith(cleanPrefix)) && (!cleanSuffix || body.endsWith(cleanSuffix))) {
          const matchedScalar = (baseScalar + BigInt(offset)) % CURVE_N
          const privateKey = scalarToHex32(matchedScalar)
          const verifiedAddress = verifyAndFormatMatch(privateKey, `0x${body}`)
          return { matched: { address: verifiedAddress, privateKey }, attemptsDone: i + 1 }
        }
      }
      return { matched: null, attemptsDone: count }
    },
  }
}

export const createVanityWorkerPool = (
  params: { prefix: string; suffix: string; workerCount?: number; spawnWorker: () => Worker } & VanityPoolCallbacks
): { stop: () => void; workerCount: number } => {
  const count = clampWorkerCount(params.workerCount)
  const workers: Worker[] = []
  const attemptsByWorker = new Array<number>(count).fill(0)
  const startTimeMs = performance.now()
  let active = true

  const terminateAll = (): void => { active = false; while (workers.length > 0) workers.pop()?.terminate() }
  const getTotalAttempts = (): number => attemptsByWorker.reduce((sum, n) => sum + n, 0)

  for (let idx = 0; idx < count; idx += 1) {
    const worker = params.spawnWorker()
    workers.push(worker)
    worker.onmessage = (e: MessageEvent<VanityWorkerEvent>): void => {
      if (!active) return
      const ev = e.data
      if (ev.type === 'progress') {
        attemptsByWorker[idx] = ev.attempts
        const total = getTotalAttempts()
        const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
        params.onProgress(total, Math.round((total / elapsedMs) * 1000), elapsedMs)
      } else if (ev.type === 'found') {
        attemptsByWorker[idx] = ev.attempts
        const total = getTotalAttempts()
        const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
        try {
          const verified = verifyAndFormatMatch(ev.privateKey, ev.address)
          terminateAll()
          params.onFound(verified, ev.privateKey, total, elapsedMs)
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
    worker.postMessage({ type: 'start', prefix: params.prefix, suffix: params.suffix } satisfies VanityWorkerCommand)
  }

  return {
    workerCount: count,
    stop: (): void => {
      if (!active) return
      const total = getTotalAttempts()
      const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
      terminateAll()
      params.onStopped(total, elapsedMs)
    },
  }
}

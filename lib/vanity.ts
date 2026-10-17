// lib/vanity.ts — Vanity EVM address pattern validation, viem key derivation, and Web Worker controller

import { privateKeyToAddress } from 'viem/accounts'

export const MAX_VANITY_HEX_LENGTH = 8

export interface VanityPatternInput {
  prefix: string
  suffix: string
}

export interface VanityValidationResult {
  valid: boolean
  cleanPrefix: string
  cleanSuffix: string
  totalLength: number
  error: string | null
}

export type VanityWorkerCommand =
  | { type: 'start'; prefix: string; suffix: string }
  | { type: 'stop' }

export type VanityWorkerEvent =
  | {
      type: 'progress'
      attempts: number
      attemptsPerSecond: number
      elapsedMs: number
    }
  | {
      type: 'found'
      address: string
      privateKey: `0x${string}`
      attempts: number
      elapsedMs: number
    }
  | {
      type: 'stopped'
      attempts: number
      elapsedMs: number
    }
  | {
      type: 'error'
      message: string
    }

const stripHexPrefix = (val: string): string => {
  const trimmed: string = val.trim()
  return trimmed.toLowerCase().startsWith('0x') ? trimmed.slice(2) : trimmed
}

export const validateVanityPattern = (
  input: VanityPatternInput
): VanityValidationResult => {
  const cleanPrefix: string = stripHexPrefix(input.prefix).toLowerCase()
  const cleanSuffix: string = stripHexPrefix(input.suffix).toLowerCase()
  const totalLength: number = cleanPrefix.length + cleanSuffix.length

  if (totalLength === 0) {
    return {
      valid: false,
      cleanPrefix,
      cleanSuffix,
      totalLength: 0,
      error: 'Provide at least 1 hex character in prefix or suffix.',
    }
  }

  if (
    !/^[0-9a-f]*$/.test(cleanPrefix) ||
    !/^[0-9a-f]*$/.test(cleanSuffix)
  ) {
    return {
      valid: false,
      cleanPrefix,
      cleanSuffix,
      totalLength,
      error: 'Pattern may only contain hexadecimal characters (0-9, a-f).',
    }
  }

  if (totalLength > MAX_VANITY_HEX_LENGTH) {
    return {
      valid: false,
      cleanPrefix,
      cleanSuffix,
      totalLength,
      error: `Combined prefix + suffix length (${totalLength}) exceeds maximum of ${MAX_VANITY_HEX_LENGTH} hex characters.`,
    }
  }

  return {
    valid: true,
    cleanPrefix,
    cleanSuffix,
    totalLength,
    error: null,
  }
}

const bytesToHex = (bytes: Uint8Array): `0x${string}` => {
  let hex = '0x'
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex as `0x${string}`
}

export const generateRandomCandidate = (): {
  privateKey: `0x${string}`
  address: string
} => {
  const randomBytes: Uint8Array = globalThis.crypto.getRandomValues(
    new Uint8Array(32)
  )
  const privateKey: `0x${string}` = bytesToHex(randomBytes)
  const address: string = privateKeyToAddress(privateKey)
  return { privateKey, address }
}

export const matchesVanityPattern = (
  address: string,
  cleanPrefix: string,
  cleanSuffix: string
): boolean => {
  const body: string = address.slice(2).toLowerCase()
  if (cleanPrefix && !body.startsWith(cleanPrefix)) {
    return false
  }
  if (cleanSuffix && !body.endsWith(cleanSuffix)) {
    return false
  }
  return true
}

export interface VanityWorkerController {
  start: (pattern: VanityPatternInput) => void
  stop: () => void
  terminate: () => void
}

export const createVanityWorkerController = (
  onEvent: (event: VanityWorkerEvent) => void
): VanityWorkerController => {
  const worker = new Worker(
    new URL('./vanity-worker.ts', import.meta.url),
    { type: 'module' }
  )

  worker.onmessage = (e: MessageEvent<VanityWorkerEvent>): void => {
    onEvent(e.data)
  }

  worker.onerror = (err: ErrorEvent): void => {
    onEvent({
      type: 'error',
      message: err.message || 'Vanity Web Worker execution error',
    })
  }

  return {
    start: (pattern: VanityPatternInput): void => {
      const check = validateVanityPattern(pattern)
      if (!check.valid) {
        onEvent({
          type: 'error',
          message: check.error ?? 'Invalid vanity hex pattern',
        })
        return
      }
      const cmd: VanityWorkerCommand = {
        type: 'start',
        prefix: check.cleanPrefix,
        suffix: check.cleanSuffix,
      }
      worker.postMessage(cmd)
    },
    stop: (): void => {
      const cmd: VanityWorkerCommand = { type: 'stop' }
      worker.postMessage(cmd)
    },
    terminate: (): void => {
      worker.terminate()
    },
  }
}

// lib/vanity-seed-worker.ts — Dedicated Web Worker for BIP-39 12-word vanity search with viem re-derivation
import { mnemonicToSeedSync } from '@scure/bip39'
import {
  createSeedDeriverState,
  deriveSeedAccounts,
  generateRandom12WordMnemonic,
  verifySeedMatchWithViem,
  type Bip44DerivationPath,
  type SeedDeriverState,
} from '@/lib/vanity-seed-core'
import { matchAddressAgainstRules } from '@/lib/vanity-matcher'
import type { ActiveWorkerPattern } from '@/lib/vanity'

export type VanitySeedScanMode = 'index0' | 'scan0to9'

export type VanitySeedWorkerCommand =
  | { type: 'start'; patterns: ActiveWorkerPattern[]; scanMode: VanitySeedScanMode }
  | { type: 'stop' }

export type VanitySeedWorkerEvent =
  | { type: 'progress'; attempts: number; attemptsPerSecond: number; elapsedMs: number }
  | {
      type: 'found'
      address: string
      mnemonic: string
      derivationPath: Bip44DerivationPath
      accountIndex: number
      matchedPattern: string
      matchedLabel?: string
      matchedPatternIds: string[]
      highlightRanges: Array<[number, number]>
      attempts: number
      elapsedMs: number
    }
  | { type: 'stopped'; attempts: number; elapsedMs: number }
  | { type: 'error'; message: string }

const BATCH_SEED_COUNT = 16
const PROGRESS_INTERVAL_MS = 250

let isRunning = false
let activePatterns: ActiveWorkerPattern[] = []
let scanMaxIndex = 0
let totalAttempts = 0
let startTimeMs = 0
let lastProgressReportMs = 0
let loopTimer: ReturnType<typeof setTimeout> | null = null
let state: SeedDeriverState | null = null

const emit = (event: VanitySeedWorkerEvent): void => {
  globalThis.postMessage(event)
}

const runBatch = (): void => {
  if (!isRunning || !state) return

  try {
    const deriverState = state
    for (let s = 0; s < BATCH_SEED_COUNT; s += 1) {
      if (!isRunning) break
      const mnemonic = generateRandom12WordMnemonic(deriverState)
      const seed64 = mnemonicToSeedSync(mnemonic, '')
      const accounts = deriveSeedAccounts(seed64, scanMaxIndex, deriverState)

      for (let i = 0; i < accounts.length; i += 1) {
        totalAttempts += 1
        const acct = accounts[i]
        const body = acct.address.slice(2)
        const match = matchAddressAgainstRules(body, activePatterns, () => body)
        if (match) {
          let verified: string
          try {
            verified = verifySeedMatchWithViem(mnemonic, acct.path, acct.address)
          } catch {
            continue
          }

          const now = performance.now()
          const elapsedMs = Math.max(1, Math.round(now - startTimeMs))
          emit({
            type: 'found',
            address: verified,
            mnemonic,
            derivationPath: acct.path,
            accountIndex: acct.index,
            matchedPattern: match.label,
            matchedPatternIds: match.matchedPatternIds,
            highlightRanges: match.highlightRanges,
            attempts: totalAttempts,
            elapsedMs,
            ...(match.customLabel ? { matchedLabel: match.customLabel } : {}),
          })
        }
      }
    }

    const now = performance.now()
    const elapsedMs = Math.max(1, Math.round(now - startTimeMs))
    const attemptsPerSecond = Math.round((totalAttempts / elapsedMs) * 1000)

    if (now - lastProgressReportMs >= PROGRESS_INTERVAL_MS) {
      lastProgressReportMs = now
      emit({
        type: 'progress',
        attempts: totalAttempts,
        attemptsPerSecond,
        elapsedMs,
      })
    }
  } catch (err: unknown) {
    isRunning = false
    emit({
      type: 'error',
      message: err instanceof Error ? err.message : 'Seed worker failure',
    })
    return
  }

  if (isRunning) {
    loopTimer = setTimeout(runBatch, 0)
  }
}

globalThis.onmessage = (e: MessageEvent<VanitySeedWorkerCommand>): void => {
  const cmd = e.data

  if (cmd.type === 'stop') {
    isRunning = false
    if (loopTimer) {
      clearTimeout(loopTimer)
      loopTimer = null
    }
    state = null
    const elapsedMs = startTimeMs ? Math.round(performance.now() - startTimeMs) : 0
    emit({ type: 'stopped', attempts: totalAttempts, elapsedMs })
    return
  }

  if (cmd.type === 'start') {
    if (loopTimer) {
      clearTimeout(loopTimer)
      loopTimer = null
    }
    activePatterns = cmd.patterns
    scanMaxIndex = cmd.scanMode === 'scan0to9' ? 9 : 0
    totalAttempts = 0
    startTimeMs = performance.now()
    lastProgressReportMs = startTimeMs
    state = createSeedDeriverState()
    isRunning = true
    runBatch()
  }
}

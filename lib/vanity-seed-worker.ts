// lib/vanity-seed-worker.ts — Dedicated Web Worker for BIP-39 12-word vanity search with pipelined WebCrypto PBKDF2 and viem verification
import {
  createSeedDeriverState,
  deriveSeedAccounts,
  deriveSeedBatchPipelined,
  getMaxIndexForScanMode,
  verifySeedMatchWithViem,
  type Bip44DerivationPath,
  type SeedDeriverState,
  type VanitySeedScanMode,
} from '@/lib/vanity-seed-core'
import { matchAddressAgainstRules } from '@/lib/vanity-matcher'
import type { ActiveWorkerPattern } from '@/lib/vanity'

export type { VanitySeedScanMode }

export type VanitySeedWorkerCommand =
  | { type: 'start'; patterns: ActiveWorkerPattern[]; scanMode: VanitySeedScanMode }
  | { type: 'stop' }

export type VanitySeedWorkerEvent =
  | {
      type: 'progress'
      attempts: number
      attemptsPerSecond: number
      seeds: number
      seedsPerSecond: number
      elapsedMs: number
    }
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
      seeds: number
      elapsedMs: number
    }
  | { type: 'stopped'; attempts: number; seeds: number; elapsedMs: number }
  | { type: 'error'; message: string }

const PIPELINE_BATCH_SEEDS = 16
const PROGRESS_INTERVAL_MS = 250

let isRunning = false
let runGenerationId = 0
let activePatterns: ActiveWorkerPattern[] = []
let scanMaxIndex = 0
let totalAttempts = 0
let totalSeeds = 0
let startTimeMs = 0
let lastProgressReportMs = 0
let state: SeedDeriverState | null = null

const emit = (event: VanitySeedWorkerEvent): void => {
  globalThis.postMessage(event)
}

const runBatch = async (genId: number): Promise<void> => {
  while (isRunning && genId === runGenerationId && state !== null) {
    try {
      const deriverState = state
      const seedBatch = await deriveSeedBatchPipelined(PIPELINE_BATCH_SEEDS, deriverState)
      if (!isRunning || genId !== runGenerationId) break

      for (let s = 0; s < seedBatch.length; s += 1) {
        if (!isRunning || genId !== runGenerationId) break
        const { mnemonic, seed64 } = seedBatch[s]
        totalSeeds += 1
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
              seeds: totalSeeds,
              elapsedMs,
              ...(match.customLabel ? { matchedLabel: match.customLabel } : {}),
            })
          }
        }
      }

      const now = performance.now()
      const elapsedMs = Math.max(1, Math.round(now - startTimeMs))
      const attemptsPerSecond = Math.round((totalAttempts / elapsedMs) * 1000)
      const seedsPerSecond = Math.round((totalSeeds / elapsedMs) * 1000)

      if (now - lastProgressReportMs >= PROGRESS_INTERVAL_MS) {
        lastProgressReportMs = now
        emit({
          type: 'progress',
          attempts: totalAttempts,
          attemptsPerSecond,
          seeds: totalSeeds,
          seedsPerSecond,
          elapsedMs,
        })
      }
    } catch (err: unknown) {
      if (!isRunning || genId !== runGenerationId) return
      isRunning = false
      emit({
        type: 'error',
        message: err instanceof Error ? err.message : 'Seed worker failure',
      })
      return
    }
  }
}

globalThis.onmessage = (e: MessageEvent<VanitySeedWorkerCommand>): void => {
  const cmd = e.data

  if (cmd.type === 'stop') {
    isRunning = false
    runGenerationId += 1
    state = null
    const elapsedMs = startTimeMs ? Math.round(performance.now() - startTimeMs) : 0
    emit({ type: 'stopped', attempts: totalAttempts, seeds: totalSeeds, elapsedMs })
    return
  }

  if (cmd.type === 'start') {
    runGenerationId += 1
    const genId = runGenerationId
    activePatterns = cmd.patterns
    scanMaxIndex = getMaxIndexForScanMode(cmd.scanMode)
    totalAttempts = 0
    totalSeeds = 0
    startTimeMs = performance.now()
    lastProgressReportMs = startTimeMs
    state = createSeedDeriverState()
    isRunning = true
    void runBatch(genId)
  }
}

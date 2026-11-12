// lib/vanity-runner.ts — Unified dispatcher to run raw-key or seed-12 vanity worker pools
import {
  createVanityWorkerPool,
  type VanityPoolStatsSnapshot,
} from '@/lib/vanity-pool'
import {
  createVanitySeedWorkerPool,
  type CreateVanitySeedWorkerPoolOptions,
} from '@/lib/vanity-seed-pool'
import {
  verifyAndFormatMatch,
  type ActiveWorkerPattern,
  type CompiledVanityPattern,
  type VanityCandidateSample,
  type VanityPerPatternCounters,
  type VanityStopMode,
  type VanityStopReason,
} from '@/lib/vanity'
import { verifySeedMatchWithViem } from '@/lib/vanity-seed-core'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-worker'
import type { VanityMatchEntry } from '@/lib/vanity-sync'

export interface StartVanityPoolOptions {
  generationMode: 'raw-key' | 'seed-12'
  seedScanMode: VanitySeedScanMode
  patterns: CompiledVanityPattern[]
  workerCount: number
  stopMode: VanityStopMode
  targetMatches: number
  targetSeconds: number
  maxRunMinutes: number
  maxAttemptsCap: number
  spawnWorker: () => Worker
  spawnSeedWorker: () => Worker
  runId: string
  onProgress: (total: number, rate: number, elapsed: number, stats?: { totalNearMisses: number; perPatternStats: VanityPerPatternCounters; bestMatch: VanityCandidateSample | null }) => void
  onSample?: (sample: VanityCandidateSample, workerSpeed: number, stats: { totalNearMisses: number; perPatternStats: VanityPerPatternCounters; bestMatch: VanityCandidateSample | null }) => void
  onMatch: (entry: VanityMatchEntry) => void
  onStopped: (total: number, elapsed: number, reason: VanityStopReason) => void
  onError: (message: string) => void
}

export const startVanityPool = (options: StartVanityPoolOptions): { stop: () => void } => {
  const {
    generationMode,
    seedScanMode,
    patterns,
    workerCount,
    stopMode,
    targetMatches,
    targetSeconds,
    maxRunMinutes,
    maxAttemptsCap,
    spawnWorker,
    spawnSeedWorker,
    runId,
    onProgress,
    onSample,
    onMatch,
    onStopped,
    onError,
  } = options

  if (generationMode === 'seed-12') {
    const seedOptions: CreateVanitySeedWorkerPoolOptions = {
      patterns,
      workerCount,
      scanMode: seedScanMode,
      targetMatches,
      maxRunSeconds: maxRunMinutes * 60,
      maxAttempts: maxAttemptsCap,
      spawnWorker: spawnSeedWorker,
      onProgress: (total, rate, elapsed) => onProgress(total, rate, elapsed),
      onFound: (hit) => {
        let verified: string
        try {
          verified = verifySeedMatchWithViem(hit.mnemonic, hit.derivationPath, hit.address)
        } catch {
          return
        }

        const matchId = `match-${Date.now()}-${hit.attempts}`
        const entry: VanityMatchEntry = {
          id: matchId,
          address: verified,
          matchedPattern: hit.matchedPattern,
          ...(hit.matchedLabel ? { matchedLabel: hit.matchedLabel } : {}),
          highlightRanges: hit.highlightRanges,
          attempts: hit.attempts,
          elapsedMs: hit.elapsedMs,
          runId,
          secretType: 'seed',
          seedPhrase: hit.mnemonic,
          derivationPath: hit.derivationPath,
          accountIndex: hit.accountIndex,
        }
        onMatch(entry)
      },
      onStopped,
      onError,
    }
    return createVanitySeedWorkerPool(seedOptions)
  }

  const activeWorkerPatterns: ActiveWorkerPattern[] = patterns
  return createVanityWorkerPool({
    patterns: activeWorkerPatterns,
    workerCount,
    stopMode,
    targetMatches,
    targetSeconds,
    maxRunSeconds: maxRunMinutes * 60,
    maxAttempts: maxAttemptsCap,
    spawnWorker,
    onProgress,
    onSample,
    onFound: (
      address: string,
      privateKey: `0x${string}`,
      matchedPattern: string,
      highlightRanges: Array<[number, number]>,
      attempts: number,
      elapsed: number,
      _stats?: VanityPoolStatsSnapshot,
      matchedLabel?: string
    ) => {
      let verified: string
      try {
        verified = verifyAndFormatMatch(privateKey, address, patterns)
      } catch {
        return
      }

      const matchId = `match-${Date.now()}-${attempts}`
      const entry: VanityMatchEntry = {
        id: matchId,
        address: verified,
        privateKey,
        matchedPattern,
        ...(matchedLabel ? { matchedLabel } : {}),
        highlightRanges,
        attempts,
        elapsedMs: elapsed,
        runId,
        secretType: 'key',
      }
      onMatch(entry)
    },
    onStopped,
    onError,
  })
}

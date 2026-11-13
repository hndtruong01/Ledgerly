// lib/vanity-runner.ts — Unified dispatcher to run raw-key or seed-12 vanity worker pools with Together and One-by-one modes
import { createVanityWorkerPool, type VanityPoolStatsSnapshot } from '@/lib/vanity-pool'
import { createVanitySeedWorkerPool, type CreateVanitySeedWorkerPoolOptions } from '@/lib/vanity-seed-pool'
import {
  verifyAndFormatMatch,
  type ActiveWorkerPattern,
  type CompiledVanityPattern,
  type VanityCandidateSample,
  type VanityPerPatternCounters,
  type VanityStopMode,
  type VanityStopReason,
} from '@/lib/vanity'
import type { VanityPlanRunMode } from '@/lib/vanity-plan'
import { verifySeedMatchWithViem } from '@/lib/vanity-seed-core'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-worker'
import type { VanityMatchEntry } from '@/lib/vanity-sync'

export interface VanityRunnerProgressStats {
  totalNearMisses: number
  perPatternStats: VanityPerPatternCounters
  bestMatch: VanityCandidateSample | null
  perWorkerSpeeds?: number[]
  totalSeedsSpeed?: number
}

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
  planRunMode?: VanityPlanRunMode
  dropFulfilledPatterns?: boolean
  spawnWorker: () => Worker
  spawnSeedWorker: () => Worker
  runId: string
  onProgress: (total: number, rate: number, elapsed: number, stats?: VanityRunnerProgressStats) => void
  onSample?: (sample: VanityCandidateSample, workerSpeed: number, stats: VanityRunnerProgressStats) => void
  onMatch: (entry: VanityMatchEntry) => void
  onStopped: (total: number, elapsed: number, reason: VanityStopReason) => void
  onError: (message: string) => void
}

const resolveMatchedSourceMeta = (
  patterns: readonly CompiledVanityPattern[],
  matchedPatternIds?: readonly string[],
): { sourceAddress?: string; patternKind?: string; batchTag?: string } => {
  const matched = matchedPatternIds?.length
    ? patterns.find((p) => matchedPatternIds.includes(p.id))
    : patterns[0]
  if (!matched) return {}
  return {
    ...(matched.sourceAddress ? { sourceAddress: matched.sourceAddress } : {}),
    ...(matched.patternKind ? { patternKind: matched.patternKind } : { patternKind: matched.mode }),
    ...(matched.batchTag ? { batchTag: matched.batchTag } : {}),
  }
}

export const startVanityPool = (options: StartVanityPoolOptions): { stop: () => void } => {
  const {
    generationMode, seedScanMode, patterns, workerCount, stopMode, targetMatches, targetSeconds,
    maxRunMinutes, maxAttemptsCap, planRunMode = 'together', dropFulfilledPatterns = false,
    spawnWorker, spawnSeedWorker, runId, onProgress, onSample, onMatch, onStopped, onError,
  } = options

  const isOneByOne = planRunMode === 'one-by-one' && patterns.length > 1
  const orderedQueue = [...patterns].sort((a, b) => a.oddsOneIn - b.oddsOneIn)
  let queueIndex = 0
  let currentPatternHits = 0
  const initialActive: ActiveWorkerPattern[] = isOneByOne ? [orderedQueue[0]] : patterns
  let poolHandle: { stop: () => void; updatePatterns: (next: ActiveWorkerPattern[]) => void } | null = null

  const advanceOneByOneIfSatisfied = (): boolean => {
    if (!isOneByOne) return false
    const activePat = orderedQueue[queueIndex]
    const goal = activePat && typeof activePat.targetMatches === 'number' && activePat.targetMatches > 0 ? activePat.targetMatches : 1
    currentPatternHits += 1
    if (currentPatternHits < goal) return false
    queueIndex += 1
    currentPatternHits = 0
    if (queueIndex >= orderedQueue.length) {
      poolHandle?.stop()
      return true
    }
    poolHandle?.updatePatterns([orderedQueue[queueIndex]])
    return false
  }

  if (generationMode === 'seed-12') {
    const seedOptions: CreateVanitySeedWorkerPoolOptions = {
      patterns: initialActive,
      workerCount,
      scanMode: seedScanMode,
      targetMatches: isOneByOne ? orderedQueue.reduce((s, p) => s + (p.targetMatches ?? 1), 0) : targetMatches,
      maxRunSeconds: maxRunMinutes * 60,
      maxAttempts: maxAttemptsCap,
      dropFulfilledPatterns: !isOneByOne && dropFulfilledPatterns,
      spawnWorker: spawnSeedWorker,
      onProgress: (total, rate, elapsed, seedsRate, stats) =>
        onProgress(total, rate, elapsed, {
          totalNearMisses: stats.totalNearMisses, perPatternStats: stats.perPatternStats,
          bestMatch: stats.bestMatch, perWorkerSpeeds: stats.perWorkerSpeeds, totalSeedsSpeed: seedsRate,
        }),
      onSample: (sample, workerSpeed, stats) =>
        onSample?.(sample, workerSpeed, {
          totalNearMisses: stats.totalNearMisses, perPatternStats: stats.perPatternStats,
          bestMatch: stats.bestMatch, perWorkerSpeeds: stats.perWorkerSpeeds, totalSeedsSpeed: stats.totalSeedsSpeed,
        }),
      onFound: (hit) => {
        let verified: string
        try { verified = verifySeedMatchWithViem(hit.mnemonic, hit.derivationPath, hit.address) } catch { return }
        const meta = resolveMatchedSourceMeta(patterns, hit.matchedPatternIds)
        const entry: VanityMatchEntry = {
          id: `match-${Date.now()}-${hit.attempts}`, address: verified, matchedPattern: hit.matchedPattern,
          ...(hit.matchedLabel ? { matchedLabel: hit.matchedLabel } : {}), highlightRanges: hit.highlightRanges,
          attempts: hit.attempts, elapsedMs: hit.elapsedMs, runId, secretType: 'seed',
          seedPhrase: hit.mnemonic, derivationPath: hit.derivationPath, accountIndex: hit.accountIndex, ...meta,
        }
        onMatch(entry)
        advanceOneByOneIfSatisfied()
      },
      onStopped,
      onError,
    }
    poolHandle = createVanitySeedWorkerPool(seedOptions)
    return poolHandle
  }

  poolHandle = createVanityWorkerPool({
    patterns: initialActive,
    workerCount,
    stopMode,
    targetMatches: isOneByOne ? orderedQueue.reduce((s, p) => s + (p.targetMatches ?? 1), 0) : targetMatches,
    targetSeconds,
    maxRunSeconds: maxRunMinutes * 60,
    maxAttempts: maxAttemptsCap,
    dropFulfilledPatterns: !isOneByOne && dropFulfilledPatterns,
    spawnWorker,
    onProgress,
    onSample,
    onFound: (
      address: string, privateKey: `0x${string}`, matchedPattern: string, highlightRanges: Array<[number, number]>,
      attempts: number, elapsed: number, _stats?: VanityPoolStatsSnapshot, matchedLabel?: string, matchedPatternIds?: string[]
    ) => {
      let verified: string
      try { verified = verifyAndFormatMatch(privateKey, address, patterns) } catch { return }
      const meta = resolveMatchedSourceMeta(patterns, matchedPatternIds)
      const entry: VanityMatchEntry = {
        id: `match-${Date.now()}-${attempts}`, address: verified, privateKey, matchedPattern,
        ...(matchedLabel ? { matchedLabel } : {}), highlightRanges, attempts, elapsedMs: elapsed, runId, secretType: 'key', ...meta,
      }
      onMatch(entry)
      advanceOneByOneIfSatisfied()
    },
    onStopped,
    onError,
  })
  return poolHandle
}

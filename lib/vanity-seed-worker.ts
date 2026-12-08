// lib/vanity-seed-worker.ts — Dedicated Web Worker for BIP-39 12/24-word vanity search with <=10 samples/s live log and viem verification
import { getAddress } from 'viem'
import {
  createSeedDeriverState, deriveSeedAccounts, deriveSeedBatchPipelined, getMaxIndexForScanMode,
  verifySeedMatchWithViem, type Bip44DerivationPath, type SeedDeriverState, type VanitySeedScanMode,
} from '@/lib/vanity-seed-core'
import { normalizeVanitySeedWordCount, VANITY_DEFAULT_SEED_WORD_COUNT, type VanitySeedWordCount } from '@/lib/vanity-seed-words'
import { createPatternCounters, matchAddressAgainstRules, scoreCandidatePrefix } from '@/lib/vanity-matcher'
import type { ActiveWorkerPattern, VanityCandidateSample, VanityPerPatternCounters } from '@/lib/vanity'

export type { VanitySeedScanMode, VanitySeedWordCount }

export type VanitySeedWorkerCommand =
  | { type: 'start'; patterns: ActiveWorkerPattern[]; scanMode: VanitySeedScanMode; wordCount?: VanitySeedWordCount }
  | { type: 'update-patterns'; patterns: ActiveWorkerPattern[] }
  | { type: 'stop' }

export type VanitySeedWorkerEvent =
  | {
      type: 'progress'
      attempts: number
      attemptsPerSecond: number
      seeds: number
      seedsPerSecond: number
      elapsedMs: number
      nearMissCount: number
      bestMatch: VanityCandidateSample | null
      patternStats: VanityPerPatternCounters
    }
  | {
      type: 'sample'
      sample: VanityCandidateSample
      workerAttemptsPerSec: number
      workerSeedsPerSec: number
      nearMissCount: number
      bestMatch: VanityCandidateSample | null
      patternStats: VanityPerPatternCounters
    }
  | {
      type: 'found'
      address: string
      mnemonic: string
      seedWordCount: VanitySeedWordCount
      derivationPath: Bip44DerivationPath
      accountIndex: number
      matchedPattern: string
      matchedLabel?: string
      matchedPatternIds: string[]
      matchedLabels?: string[]
      highlightRanges: Array<[number, number]>
      attempts: number
      seeds: number
      elapsedMs: number
      nearMissCount: number
      bestMatch: VanityCandidateSample | null
      patternStats: VanityPerPatternCounters
      targetGroupId?: string; targetGroupLabel?: string; matchedRuleCount?: number; totalGroupRules?: number; targetQualified?: boolean
    }
  | { type: 'stopped'; attempts: number; seeds: number; elapsedMs: number }
  | { type: 'error'; message: string }

const PIPELINE_BATCH_SEEDS = 8
const SAMPLE_INTERVAL_MS = 100
const PROGRESS_INTERVAL_MS = 250

let isRunning = false
let runGenerationId = 0
let activePatterns: ActiveWorkerPattern[] = []
let scanMaxIndex = 0
let activeWordCount: VanitySeedWordCount = VANITY_DEFAULT_SEED_WORD_COUNT
let totalAttempts = 0
let totalSeeds = 0
let nearMissCount = 0
let bestMatchOverall: VanityCandidateSample | null = null
let patternStats: VanityPerPatternCounters = {}
let startTimeMs = 0
let lastSampleReportMs = 0
let lastProgressReportMs = 0
let state: SeedDeriverState | null = null

const emit = (event: VanitySeedWorkerEvent): void => {
  globalThis.postMessage(event)
}

const cloneStats = (): VanityPerPatternCounters => {
  const out: VanityPerPatternCounters = {}
  for (const [k, v] of Object.entries(patternStats)) out[k] = { tested: v.tested, hits: v.hits }
  return out
}

const runBatch = async (genId: number): Promise<void> => {
  while (isRunning && genId === runGenerationId && state !== null) {
    try {
      const deriverState = state
      const seedBatch = await deriveSeedBatchPipelined(PIPELINE_BATCH_SEEDS, deriverState, activeWordCount)
      if (!isRunning || genId !== runGenerationId) break

      let batchSample: VanityCandidateSample | null = null
      for (let s = 0; s < seedBatch.length; s += 1) {
        if (!isRunning || genId !== runGenerationId) break
        const { mnemonic, seed64 } = seedBatch[s]
        totalSeeds += 1
        const accounts = deriveSeedAccounts(seed64, scanMaxIndex, deriverState)

        for (let i = 0; i < accounts.length; i += 1) {
          totalAttempts += 1
          const acct = accounts[i]
          const body = acct.address.slice(2).toLowerCase()
          const score = scoreCandidatePrefix(body, activePatterns)
          if (score.isNearMiss) nearMissCount += 1

          const sampleCandidate: VanityCandidateSample = {
            address: acct.address,
            matchedPrefixLen: score.matchedPrefixLen,
            targetLen: score.targetLen,
            isNearMiss: score.isNearMiss,
            highlightRange: score.highlightRange,
            highlightRanges: score.highlightRanges,
            ...(score.matchedPatternId ? { matchedPatternId: score.matchedPatternId } : {}),
            ...(score.matchedPatternLabel ? { matchedPatternLabel: score.matchedPatternLabel } : {}),
            ...(score.matchedPatternIndex !== undefined ? { matchedPatternIndex: score.matchedPatternIndex } : {}),
            accountIndex: acct.index,
            attempts: totalAttempts,
          }
          if (!bestMatchOverall || sampleCandidate.matchedPrefixLen > bestMatchOverall.matchedPrefixLen) bestMatchOverall = sampleCandidate
          if (!batchSample || sampleCandidate.matchedPrefixLen >= batchSample.matchedPrefixLen) batchSample = sampleCandidate

          const match = matchAddressAgainstRules(body, activePatterns, () => getAddress(acct.address).slice(2), patternStats)
          if (match) {
            let verified: string
            try {
              verified = verifySeedMatchWithViem(mnemonic, acct.path, acct.address)
            } catch {
              continue
            }
            const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
            emit({
              type: 'found', address: verified, mnemonic, seedWordCount: activeWordCount, derivationPath: acct.path, accountIndex: acct.index,
              matchedPattern: match.label, matchedPatternIds: match.matchedPatternIds, matchedLabels: match.matchedLabels, highlightRanges: match.highlightRanges,
              attempts: totalAttempts, seeds: totalSeeds, elapsedMs, nearMissCount, bestMatch: bestMatchOverall,
              patternStats: cloneStats(), ...(match.customLabel ? { matchedLabel: match.customLabel } : {}),
              ...(match.targetGroupId ? { targetGroupId: match.targetGroupId } : {}),
              ...(match.targetGroupLabel ? { targetGroupLabel: match.targetGroupLabel } : {}),
              ...(match.matchedRuleCount !== undefined ? { matchedRuleCount: match.matchedRuleCount } : {}),
              ...(match.totalGroupRules !== undefined ? { totalGroupRules: match.totalGroupRules } : {}),
              ...(match.targetQualified !== undefined ? { targetQualified: match.targetQualified } : {}),
            })
          }
        }
      }

      const now = performance.now()
      const elapsedMs = Math.max(1, Math.round(now - startTimeMs))
      const attemptsPerSecond = Math.round((totalAttempts / elapsedMs) * 1000)
      const seedsPerSecond = Math.round((totalSeeds / elapsedMs) * 1000)

      if (batchSample && now - lastSampleReportMs >= SAMPLE_INTERVAL_MS) {
        lastSampleReportMs = now
        emit({
          type: 'sample', sample: batchSample, workerAttemptsPerSec: attemptsPerSecond, workerSeedsPerSec: seedsPerSecond,
          nearMissCount, bestMatch: bestMatchOverall, patternStats: cloneStats(),
        })
      }
      if (now - lastProgressReportMs >= PROGRESS_INTERVAL_MS) {
        lastProgressReportMs = now
        emit({
          type: 'progress', attempts: totalAttempts, attemptsPerSecond, seeds: totalSeeds, seedsPerSecond,
          elapsedMs, nearMissCount, bestMatch: bestMatchOverall, patternStats: cloneStats(),
        })
      }
    } catch (err: unknown) {
      if (!isRunning || genId !== runGenerationId) return
      isRunning = false
      emit({ type: 'error', message: err instanceof Error ? err.message : 'Seed worker failure' })
      return
    }
  }
}

globalThis.onmessage = (e: MessageEvent<VanitySeedWorkerCommand>): void => {
  const cmd = e.data
  if (cmd.type === 'update-patterns') { activePatterns = cmd.patterns; return }
  if (cmd.type === 'stop') {
    isRunning = false; runGenerationId += 1; state = null
    emit({ type: 'stopped', attempts: totalAttempts, seeds: totalSeeds, elapsedMs: startTimeMs ? Math.round(performance.now() - startTimeMs) : 0 })
    return
  }
  if (cmd.type === 'start') {
    runGenerationId += 1; activePatterns = cmd.patterns; scanMaxIndex = getMaxIndexForScanMode(cmd.scanMode)
    activeWordCount = normalizeVanitySeedWordCount(cmd.wordCount)
    totalAttempts = 0; totalSeeds = 0; nearMissCount = 0; bestMatchOverall = null; patternStats = createPatternCounters(cmd.patterns)
    startTimeMs = performance.now(); lastSampleReportMs = 0; lastProgressReportMs = startTimeMs; state = createSeedDeriverState(); isRunning = true
    void runBatch(runGenerationId)
  }
}

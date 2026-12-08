// lib/vanity-seed-pool.ts — Multi-worker pool coordinator and speed benchmark for vanity seed generation
import type { ActiveWorkerPattern, VanityCandidateSample, VanityPerPatternCounters } from '@/lib/vanity'
import type { VanityPoolStatsSnapshot } from '@/lib/vanity-pool'
import { getAddressesPerSeedForScanMode, type Bip44DerivationPath } from '@/lib/vanity-seed-core'
import { normalizeVanitySeedWordCount, type VanitySeedWordCount } from '@/lib/vanity-seed-words'
import type { VanitySeedScanMode, VanitySeedWorkerCommand, VanitySeedWorkerEvent } from '@/lib/vanity-seed-worker'
import type { VanityStopReason } from '@/lib/vanity-rules'
import {
  areAllPoolTargetsSatisfied, createTargetPoolTrackerState, filterRemainingPoolPatterns, recordQualifiedPoolMatch,
} from '@/lib/vanity-target-pool'

const POOL_SAMPLE_INTERVAL_MS = 100
export interface VanitySeedPoolStatsSnapshot extends VanityPoolStatsSnapshot {
  totalSeeds: number; totalSeedsSpeed: number; perWorkerSeedSpeeds: number[]
}
export interface VanitySeedMatchHit {
  address: string; mnemonic: string; seedWordCount: VanitySeedWordCount; derivationPath: Bip44DerivationPath; accountIndex: number
  matchedPattern: string; matchedLabel?: string; matchedPatternIds: string[]; matchedLabels?: string[]
  highlightRanges: Array<[number, number]>; attempts: number; elapsedMs: number
  targetGroupId?: string; targetGroupLabel?: string; matchedRuleCount?: number; totalGroupRules?: number; targetQualified?: boolean
}

export interface CreateVanitySeedWorkerPoolOptions {
  patterns: ActiveWorkerPattern[]; workerCount: number; scanMode: VanitySeedScanMode; wordCount?: VanitySeedWordCount
  targetMatches: number; maxRunSeconds?: number; maxAttempts?: number; dropFulfilledPatterns?: boolean
  spawnWorker: () => Worker
  onProgress: (totalAttempts: number, attemptsPerSecond: number, elapsedMs: number, seedsPerSecond: number, stats: VanitySeedPoolStatsSnapshot) => void
  onSample?: (sample: VanityCandidateSample, workerAttemptsPerSec: number, stats: VanitySeedPoolStatsSnapshot, workerIndex?: number) => void
  onFound: (hit: VanitySeedMatchHit) => void
  onStopped: (totalAttempts: number, elapsedMs: number, reason: VanityStopReason) => void
  onError: (message: string) => void
}

export interface VanitySeedWorkerPoolHandle {
  stop: () => void; updatePatterns: (nextPatterns: ActiveWorkerPattern[]) => void
}

export const createVanitySeedWorkerPool = (options: CreateVanitySeedWorkerPoolOptions): VanitySeedWorkerPoolHandle => {
  const { patterns, workerCount, scanMode, targetMatches, maxRunSeconds, maxAttempts, dropFulfilledPatterns, spawnWorker, onProgress, onSample, onFound, onStopped, onError } = options
  const resolvedWordCount = normalizeVanitySeedWordCount(options.wordCount)

  const count = Math.max(1, workerCount)
  let activePatterns: ActiveWorkerPattern[] = [...patterns]
  const allKnownPatterns = new Map<string, ActiveWorkerPattern>(patterns.map((p) => [p.id, p]))
  const targetTracker = createTargetPoolTrackerState()
  const workers: Worker[] = []
  const attemptsByWorker = new Array<number>(count).fill(0)
  const seedsByWorker = new Array<number>(count).fill(0)
  const speedByWorker = new Array<number>(count).fill(0)
  const seedSpeedByWorker = new Array<number>(count).fill(0)
  const nearMissByWorker = new Array<number>(count).fill(0)
  const patternStatsByWorker: VanityPerPatternCounters[] = Array.from({ length: count }, () => ({}))
  let globalBestMatch: VanityCandidateSample | null = null
  const lastSampleByWorker = new Array<number>(count).fill(0)
  let isStopped = false
  let matchCount = 0
  const startTimeMs = performance.now()
  let maxTimeTimer: ReturnType<typeof setTimeout> | null = null

  const updatePatterns = (nextPatterns: ActiveWorkerPattern[]): void => {
    activePatterns = [...nextPatterns]
    for (const p of nextPatterns) allKnownPatterns.set(p.id, p)
    const cmd: VanitySeedWorkerCommand = { type: 'update-patterns', patterns: activePatterns }
    for (const w of workers) w.postMessage(cmd)
  }

  const updateBestMatch = (candidate: VanityCandidateSample | null | undefined): void => {
    if (candidate && (!globalBestMatch || candidate.matchedPrefixLen > globalBestMatch.matchedPrefixLen)) {
      globalBestMatch = { ...candidate }
    }
  }

  const getStatsSnapshot = (): VanitySeedPoolStatsSnapshot => {
    const totalAttempts = attemptsByWorker.reduce((s, n) => s + n, 0)
    const totalSeeds = seedsByWorker.reduce((s, n) => s + n, 0)
    const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
    const totalSpeed = speedByWorker.reduce((s, n) => s + n, 0) || Math.round((totalAttempts / elapsedMs) * 1000)
    const totalSeedsSpeed = seedSpeedByWorker.reduce((s, n) => s + n, 0) || Math.round((totalSeeds / elapsedMs) * 1000)
    const mergedPatternStats: VanityPerPatternCounters = {}
    for (const patId of allKnownPatterns.keys()) mergedPatternStats[patId] = { tested: 0, hits: 0 }
    for (const wStats of patternStatsByWorker) {
      for (const [patId, entry] of Object.entries(wStats)) {
        if (!mergedPatternStats[patId]) mergedPatternStats[patId] = { tested: 0, hits: 0 }
        mergedPatternStats[patId].tested += entry.tested
        mergedPatternStats[patId].hits += entry.hits
      }
    }
    return {
      totalAttempts, totalSpeed, totalSeeds, totalSeedsSpeed,
      perWorkerAttempts: [...attemptsByWorker], perWorkerSpeeds: [...speedByWorker], perWorkerSeedSpeeds: [...seedSpeedByWorker],
      perPatternStats: mergedPatternStats, totalNearMisses: nearMissByWorker.reduce((s, n) => s + n, 0),
      bestMatch: globalBestMatch ? { ...globalBestMatch } : null, elapsedMs,
    }
  }

  const stopAll = (reason: VanityStopReason): void => {
    if (isStopped) return
    isStopped = true
    if (maxTimeTimer) clearTimeout(maxTimeTimer)
    const snap = getStatsSnapshot()
    const stopCmd: VanitySeedWorkerCommand = { type: 'stop' }
    for (const w of workers) { w.postMessage(stopCmd); w.terminate() }
    onStopped(snap.totalAttempts, snap.elapsedMs, reason)
  }

  if (typeof maxRunSeconds === 'number' && maxRunSeconds > 0) {
    maxTimeTimer = setTimeout(() => stopAll('Time limit reached'), maxRunSeconds * 1000)
  }

  for (let idx = 0; idx < count; idx += 1) {
    const worker = spawnWorker()
    workers.push(worker)
    worker.onmessage = (e: MessageEvent<VanitySeedWorkerEvent>): void => {
      if (isStopped) return
      const ev = e.data
      if (ev.type === 'progress') {
        attemptsByWorker[idx] = ev.attempts; seedsByWorker[idx] = ev.seeds
        speedByWorker[idx] = ev.attemptsPerSecond; seedSpeedByWorker[idx] = ev.seedsPerSecond
        nearMissByWorker[idx] = ev.nearMissCount; patternStatsByWorker[idx] = ev.patternStats
        updateBestMatch(ev.bestMatch)
        const snap = getStatsSnapshot()
        onProgress(snap.totalAttempts, snap.totalSpeed, snap.elapsedMs, snap.totalSeedsSpeed, snap)
        if (typeof maxAttempts === 'number' && maxAttempts > 0 && snap.totalAttempts >= maxAttempts) stopAll('Attempts limit reached')
        return
      }
      if (ev.type === 'sample') {
        if (ev.sample.attempts !== undefined) attemptsByWorker[idx] = Math.max(attemptsByWorker[idx], ev.sample.attempts)
        speedByWorker[idx] = ev.workerAttemptsPerSec; seedSpeedByWorker[idx] = ev.workerSeedsPerSec
        nearMissByWorker[idx] = ev.nearMissCount; patternStatsByWorker[idx] = ev.patternStats
        updateBestMatch(ev.bestMatch)
        const now = performance.now()
        if (now - lastSampleByWorker[idx] >= POOL_SAMPLE_INTERVAL_MS) {
          lastSampleByWorker[idx] = now
          const snap = getStatsSnapshot()
          onSample?.(ev.sample, ev.workerAttemptsPerSec, snap, idx)
        }
        return
      }
      if (ev.type === 'found') {
        attemptsByWorker[idx] = ev.attempts; seedsByWorker[idx] = ev.seeds
        nearMissByWorker[idx] = ev.nearMissCount; patternStatsByWorker[idx] = ev.patternStats
        updateBestMatch(ev.bestMatch)
        if (ev.targetQualified !== false) {
          matchCount += 1
          recordQualifiedPoolMatch(targetTracker, ev.matchedPatternIds, allKnownPatterns, ev.targetQualified)
        }
        if (dropFulfilledPatterns) {
          const remaining = filterRemainingPoolPatterns(activePatterns, allKnownPatterns.values(), targetTracker, true)
          if (remaining.length !== activePatterns.length && remaining.length > 0) updatePatterns(remaining)
        }
        onFound({
          address: ev.address, mnemonic: ev.mnemonic, seedWordCount: ev.seedWordCount, derivationPath: ev.derivationPath, accountIndex: ev.accountIndex,
          matchedPattern: ev.matchedPattern, matchedLabel: ev.matchedLabel, matchedPatternIds: ev.matchedPatternIds,
          ...(ev.matchedLabels ? { matchedLabels: ev.matchedLabels } : {}),
          highlightRanges: ev.highlightRanges, attempts: ev.attempts, elapsedMs: ev.elapsedMs,
          ...(ev.targetGroupId ? { targetGroupId: ev.targetGroupId } : {}),
          ...(ev.targetGroupLabel ? { targetGroupLabel: ev.targetGroupLabel } : {}),
          ...(ev.matchedRuleCount !== undefined ? { matchedRuleCount: ev.matchedRuleCount } : {}),
          ...(ev.totalGroupRules !== undefined ? { totalGroupRules: ev.totalGroupRules } : {}),
          ...(ev.targetQualified !== undefined ? { targetQualified: ev.targetQualified } : {}),
        })
        if (
          dropFulfilledPatterns &&
          areAllPoolTargetsSatisfied({
            allPatterns: allKnownPatterns.values(),
            state: targetTracker,
            dropFulfilledPatterns: true,
            seenAddressCount: matchCount,
            maxMatches: targetMatches,
          })
        ) {
          stopAll('Target matches reached'); return
        }
        if (targetMatches > 0 && matchCount >= targetMatches) stopAll('Target matches reached')
        return
      }
      if (ev.type === 'error') { stopAll('User stop'); onError(ev.message) }
    }
    worker.onerror = (err): void => {
      if (isStopped) return
      stopAll('User stop'); onError(err.message || 'Worker thread error')
    }
    worker.postMessage({ type: 'start', patterns: activePatterns, scanMode, wordCount: resolvedWordCount } satisfies VanitySeedWorkerCommand)
  }

  return { stop: () => stopAll('User stop'), updatePatterns }
}

export interface RunVanitySeedBenchmarkOptions {
  workerCount: number; scanMode: VanitySeedScanMode; wordCount?: VanitySeedWordCount; durationMs?: number; spawnWorker: () => Worker
  onUpdate: (addressesPerSec: number, seedsPerSec: number) => void
  onComplete: (finalAddressesPerSec: number, finalSeedsPerSec: number) => void
}

export const runVanitySeedBenchmark = (options: RunVanitySeedBenchmarkOptions): { cancel: () => void } => {
  const { workerCount, scanMode, wordCount, durationMs = 3000, spawnWorker, onUpdate, onComplete } = options
  const addrsPerSeed = getAddressesPerSeedForScanMode(scanMode)
  const dummyPattern: ActiveWorkerPattern = {
    id: 'bench-dummy', mode: 'prefix', label: 'bench', cleanPrefix: 'deadbeef12345678', cleanSuffix: '', length: 16, freeChars: false, caseSensitive: false,
  }
  const pool = createVanitySeedWorkerPool({
    patterns: [dummyPattern], workerCount, scanMode, wordCount, targetMatches: 999999, spawnWorker,
    onProgress: (_total, rate, _elapsed, seedsRate) => onUpdate(rate, seedsRate > 0 ? seedsRate : Math.round(rate / addrsPerSeed)),
    onFound: () => {},
    onStopped: (total, elapsed) => {
      const finalRate = elapsed > 0 ? Math.round((total / elapsed) * 1000) : 0
      onComplete(finalRate, Math.round(finalRate / addrsPerSeed))
    },
    onError: () => onComplete(0, 0),
  })
  const timer = setTimeout(() => pool.stop(), durationMs)
  return { cancel: () => { clearTimeout(timer); pool.stop() } }
}

// lib/vanity-pool.ts — Multi-worker pool manager with exact stop semantics, hot pattern updates, and zero post-stop leakage
import {
  clampWorkerCount, verifyAndFormatMatch, type ActiveWorkerPattern, type VanityCandidateSample,
  type VanityPerPatternCounters, type VanityStopMode, type VanityStopReason, type VanityWorkerCommand, type VanityWorkerEvent,
} from '@/lib/vanity'
import {
  areAllPoolTargetsSatisfied, createTargetPoolTrackerState, filterRemainingPoolPatterns, recordQualifiedPoolMatch,
} from '@/lib/vanity-target-pool'

const POOL_SAMPLE_INTERVAL_MS = 100

export interface VanityPoolStatsSnapshot {
  totalAttempts: number; totalSpeed: number; perWorkerAttempts: number[]; perWorkerSpeeds: number[]
  perPatternStats: VanityPerPatternCounters; totalNearMisses: number; bestMatch: VanityCandidateSample | null; elapsedMs: number
}

export interface VanityPoolTargetMeta {
  targetGroupId?: string; targetGroupLabel?: string; matchedRuleCount?: number; totalGroupRules?: number; targetQualified?: boolean
  matchedPatternIds?: string[]; matchedLabels?: string[]
}
export interface VanityPoolCallbacks {
  onProgress: (attempts: number, attemptsPerSecond: number, elapsedMs: number, stats?: VanityPoolStatsSnapshot) => void
  onSample?: (sample: VanityCandidateSample, workerAttemptsPerSec: number, stats: VanityPoolStatsSnapshot, workerIndex?: number) => void
  onFound: (address: string, privateKey: `0x${string}`, matchedPattern: string, highlightRanges: Array<[number, number]>, attempts: number, elapsedMs: number, stats?: VanityPoolStatsSnapshot, matchedLabel?: string, matchedPatternIds?: string[], targetMeta?: VanityPoolTargetMeta) => void
  onStopped: (attempts: number, elapsedMs: number, reason: VanityStopReason, stats?: VanityPoolStatsSnapshot) => void
  onError: (message: string) => void
}

export const createVanityWorkerPool = (
  params: {
    patterns: ActiveWorkerPattern[]; workerCount?: number; stopMode?: VanityStopMode; targetMatches?: number
    targetSeconds?: number; maxRunSeconds?: number; maxAttempts?: number; dropFulfilledPatterns?: boolean; spawnWorker: () => Worker
  } & VanityPoolCallbacks
): { stop: () => void; updatePatterns: (nextPatterns: ActiveWorkerPattern[]) => void; workerCount: number; getStatsSnapshot: () => VanityPoolStatsSnapshot } => {
  const count = clampWorkerCount(params.workerCount), stopMode = params.stopMode ?? 'matches'
  const maxMatches = Math.max(1, Math.min(50, params.targetMatches ?? 5))
  const modeDurationSec = stopMode === 'duration' ? Math.max(1, Math.min(86_400, params.targetSeconds ?? 30)) : 86_400
  const hardLimitSec = Math.max(1, Math.min(86_400, params.maxRunSeconds ?? 600))
  const effectiveLimitMs = Math.min(modeDurationSec, hardLimitSec) * 1000
  const maxAttemptsCap = params.maxAttempts && params.maxAttempts > 0 ? Math.floor(params.maxAttempts) : 0
  let activePatterns: ActiveWorkerPattern[] = [...params.patterns]
  const allKnownPatterns = new Map<string, ActiveWorkerPattern>(params.patterns.map((p) => [p.id, p]))
  const workers: Worker[] = []
  const attemptsByWorker = new Array<number>(count).fill(0)
  const speedByWorker = new Array<number>(count).fill(0)
  const nearMissByWorker = new Array<number>(count).fill(0)
  const patternStatsByWorker: VanityPerPatternCounters[] = Array.from({ length: count }, () => ({}))
  let globalBestMatch: VanityCandidateSample | null = null
  const lastSampleByWorker = new Array<number>(count).fill(0)

  const seenAddresses = new Set<string>()
  const targetTracker = createTargetPoolTrackerState()
  const startTimeMs = performance.now()
  let active = true
  let durationTimer: ReturnType<typeof setTimeout> | null = null

  const updatePatterns = (nextPatterns: ActiveWorkerPattern[]): void => {
    activePatterns = [...nextPatterns]
    for (const p of nextPatterns) allKnownPatterns.set(p.id, p)
    const cmd: VanityWorkerCommand = { type: 'update-patterns', patterns: activePatterns }
    for (const w of workers) w.postMessage(cmd)
  }

  const areAllPatternTargetsSatisfied = (): boolean =>
    areAllPoolTargetsSatisfied({
      allPatterns: allKnownPatterns.values(),
      state: targetTracker,
      dropFulfilledPatterns: Boolean(params.dropFulfilledPatterns),
      seenAddressCount: seenAddresses.size,
      maxMatches,
    })

  const getTotalAttempts = (): number => attemptsByWorker.reduce((sum, n) => sum + n, 0)
  const getTotalSpeed = (): number => speedByWorker.reduce((sum, n) => sum + n, 0)
  const getTotalNearMisses = (): number => nearMissByWorker.reduce((sum, n) => sum + n, 0)
  const getMergedPatternStats = (): VanityPerPatternCounters => {
    const merged: VanityPerPatternCounters = {}
    for (const patId of allKnownPatterns.keys()) merged[patId] = { tested: 0, hits: 0 }
    for (const wStats of patternStatsByWorker) {
      for (const [patId, entry] of Object.entries(wStats)) {
        if (!merged[patId]) merged[patId] = { tested: 0, hits: 0 }
        merged[patId].tested += entry.tested
        merged[patId].hits += entry.hits
      }
    }
    return merged
  }

  const updateBestMatch = (candidate: VanityCandidateSample | null | undefined): void => {
    if (candidate && (!globalBestMatch || candidate.matchedPrefixLen > globalBestMatch.matchedPrefixLen)) {
      globalBestMatch = { ...candidate }
    }
  }

  const getStatsSnapshot = (): VanityPoolStatsSnapshot => ({
    totalAttempts: getTotalAttempts(), totalSpeed: getTotalSpeed(),
    perWorkerAttempts: [...attemptsByWorker], perWorkerSpeeds: [...speedByWorker],
    perPatternStats: getMergedPatternStats(), totalNearMisses: getTotalNearMisses(),
    bestMatch: globalBestMatch ? { ...globalBestMatch } : null,
    elapsedMs: Math.max(1, Math.round(performance.now() - startTimeMs)),
  })

  const terminateAll = (): void => {
    active = false
    if (durationTimer) { clearTimeout(durationTimer); durationTimer = null }
    while (workers.length > 0) {
      const w = workers.pop()
      if (w) { w.onmessage = null; w.onerror = null; w.terminate() }
    }
  }

  const finishWithReason = (reason: VanityStopReason): void => {
    if (!active) return
    const snap = getStatsSnapshot()
    terminateAll()
    params.onStopped(snap.totalAttempts, snap.elapsedMs, reason, snap)
  }

  durationTimer = setTimeout(() => finishWithReason('Time limit reached'), effectiveLimitMs)

  for (let idx = 0; idx < count; idx += 1) {
    const worker = params.spawnWorker()
    workers.push(worker)
    worker.onmessage = (e: MessageEvent<VanityWorkerEvent>): void => {
      if (!active) return
      const ev = e.data
      if (ev.type === 'progress') {
        if (stopMode === 'matches' && areAllPatternTargetsSatisfied()) return
        attemptsByWorker[idx] = ev.attempts; speedByWorker[idx] = ev.attemptsPerSecond
        nearMissByWorker[idx] = ev.nearMissCount; patternStatsByWorker[idx] = ev.patternStats
        updateBestMatch(ev.bestMatch)
        const snap = getStatsSnapshot()
        params.onProgress(snap.totalAttempts, snap.totalSpeed, snap.elapsedMs, snap)
        if (ev.sample) {
          const now = performance.now()
          if (now - lastSampleByWorker[idx] >= POOL_SAMPLE_INTERVAL_MS) {
            lastSampleByWorker[idx] = now
            params.onSample?.(ev.sample, ev.attemptsPerSecond, snap, idx)
          }
        }
        if (maxAttemptsCap > 0 && snap.totalAttempts >= maxAttemptsCap) finishWithReason('Attempts limit reached')
      } else if (ev.type === 'sample') {
        if (stopMode === 'matches' && areAllPatternTargetsSatisfied()) return
        if (ev.sample.attempts !== undefined) attemptsByWorker[idx] = Math.max(attemptsByWorker[idx], ev.sample.attempts)
        speedByWorker[idx] = ev.workerAttemptsPerSec; nearMissByWorker[idx] = ev.nearMissCount
        patternStatsByWorker[idx] = ev.patternStats; updateBestMatch(ev.bestMatch)
        const now = performance.now()
        if (now - lastSampleByWorker[idx] >= POOL_SAMPLE_INTERVAL_MS) {
          lastSampleByWorker[idx] = now
          const snap = getStatsSnapshot()
          params.onSample?.(ev.sample, ev.workerAttemptsPerSec, snap, idx)
        }
      } else if (ev.type === 'found') {
        if (stopMode === 'matches' && areAllPatternTargetsSatisfied()) return
        try {
          const verified = verifyAndFormatMatch(ev.privateKey, ev.address, Array.from(allKnownPatterns.values()))
          const lower = verified.toLowerCase()
          if (seenAddresses.has(lower)) return
          recordQualifiedPoolMatch(targetTracker, ev.matchedPatternIds, allKnownPatterns, ev.targetQualified)
          attemptsByWorker[idx] = ev.attempts; nearMissByWorker[idx] = ev.nearMissCount
          patternStatsByWorker[idx] = ev.patternStats; updateBestMatch(ev.bestMatch); seenAddresses.add(lower)
          if (params.dropFulfilledPatterns) {
            const remaining = filterRemainingPoolPatterns(activePatterns, allKnownPatterns.values(), targetTracker, true)
            if (remaining.length !== activePatterns.length && remaining.length > 0) updatePatterns(remaining)
          }
          const snap = getStatsSnapshot()
          const targetMeta: VanityPoolTargetMeta = {
            ...(ev.targetGroupId ? { targetGroupId: ev.targetGroupId } : {}),
            ...(ev.targetGroupLabel ? { targetGroupLabel: ev.targetGroupLabel } : {}),
            ...(ev.matchedRuleCount !== undefined ? { matchedRuleCount: ev.matchedRuleCount } : {}),
            ...(ev.totalGroupRules !== undefined ? { totalGroupRules: ev.totalGroupRules } : {}),
            ...(ev.targetQualified !== undefined ? { targetQualified: ev.targetQualified } : {}),
            matchedPatternIds: ev.matchedPatternIds,
            ...(ev.matchedLabels ? { matchedLabels: ev.matchedLabels } : {}),
          }
          params.onFound(verified, ev.privateKey, ev.matchedPattern, ev.highlightRanges, snap.totalAttempts, snap.elapsedMs, snap, ev.matchedLabel, ev.matchedPatternIds, targetMeta)
          if (stopMode === 'matches' && areAllPatternTargetsSatisfied()) { finishWithReason('Target matches reached'); return }
          if (maxAttemptsCap > 0 && snap.totalAttempts >= maxAttemptsCap) finishWithReason('Attempts limit reached')
        } catch (err: unknown) {
          terminateAll(); params.onError(err instanceof Error ? err.message : 'Verification failed')
        }
      } else if (ev.type === 'error') {
        terminateAll(); params.onError(ev.message)
      }
    }
    worker.onerror = (err: ErrorEvent): void => {
      if (!active) return
      terminateAll(); params.onError(err.message || 'Vanity worker execution error')
    }
    worker.postMessage({ type: 'start', patterns: activePatterns } satisfies VanityWorkerCommand)
  }

  return { workerCount: count, stop: (): void => finishWithReason('User stop'), updatePatterns, getStatsSnapshot }
}

export const runVanityBenchmark = (params: {
  workerCount: number; durationMs?: number; spawnWorker: () => Worker
  onUpdate?: (rate: number, elapsedMs: number) => void; onComplete: (measuredSpeed: number) => void
}): { cancel: () => void } => {
  const durationSec = Math.max(1, Math.round((params.durationMs ?? 3000) / 1000))
  let latestRate = 0
  const pool = createVanityWorkerPool({
    patterns: [{ id: 'bench', mode: 'prefix', label: 'Benchmark', cleanPrefix: 'ffffffffffff', cleanSuffix: '', length: 12, freeChars: false, caseSensitive: false }],
    workerCount: params.workerCount, stopMode: 'duration', targetSeconds: durationSec, maxRunSeconds: durationSec, spawnWorker: params.spawnWorker,
    onProgress: (_total, rate, elapsed) => { if (rate > 0) latestRate = rate; params.onUpdate?.(rate, elapsed) },
    onFound: () => {},
    onStopped: (_total, _elapsedMs, _reason, snap) => params.onComplete(Math.max(1000, snap?.totalSpeed || latestRate)),
    onError: () => params.onComplete(Math.max(1000, latestRate)),
  })
  return { cancel: () => pool.stop() }
}

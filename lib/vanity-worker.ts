// lib/vanity-worker.ts — Dedicated Web Worker for batched-affine secp256k1 vanity search with 250ms progress batching
import {
  createVanityStepper,
  type ActiveWorkerPattern,
  type VanityPerPatternCounters,
  type VanityWorkerCommand,
  type VanityWorkerEvent,
} from '@/lib/vanity'

const BATCH_SIZE = 2048
export const PROGRESS_INTERVAL_MS = 250
const SAMPLE_INTERVAL_MS = 100

let isRunning = false
let activePatterns: ActiveWorkerPattern[] = []
let totalAttempts = 0
let startTimeMs = 0
let lastProgressReportMs = 0
let lastSampleReportMs = 0
let latestPatternStats: VanityPerPatternCounters = {}
let loopTimer: ReturnType<typeof setTimeout> | null = null
let stepper: ReturnType<typeof createVanityStepper> | null = null

const emit = (event: VanityWorkerEvent): void => {
  globalThis.postMessage(event)
}

const runBatch = (): void => {
  if (!isRunning || !stepper) return

  try {
    const { matches, bestSample, bestMatchOverall, nearMissCount, attemptsDone, patternStats } = stepper.stepBatch(
      activePatterns,
      BATCH_SIZE
    )
    const baseAttempts = totalAttempts
    totalAttempts += attemptsDone
    latestPatternStats = patternStats

    const now = performance.now()
    const elapsedMs = Math.max(1, Math.round(now - startTimeMs))
    const attemptsPerSecond = Math.round((totalAttempts / elapsedMs) * 1000)

    if (bestSample && now - lastSampleReportMs >= SAMPLE_INTERVAL_MS) {
      lastSampleReportMs = now
      emit({
        type: 'sample',
        sample: bestSample,
        workerAttemptsPerSec: attemptsPerSecond,
        nearMissCount,
        bestMatch: bestMatchOverall,
        patternStats,
      })
    }

    for (const m of matches) {
      emit({
        type: 'found',
        address: m.address,
        privateKey: m.privateKey,
        matchedPattern: m.matchedPattern,
        ...(m.matchedLabel ? { matchedLabel: m.matchedLabel } : {}),
        matchedPatternIds: m.matchedPatternIds,
        matchedLabels: m.matchedLabels,
        highlightRanges: m.highlightRanges,
        attempts: baseAttempts + m.stepIndex,
        elapsedMs,
        nearMissCount,
        bestMatch: bestMatchOverall,
        patternStats,
        ...(m.targetGroupId ? { targetGroupId: m.targetGroupId } : {}),
        ...(m.targetGroupLabel ? { targetGroupLabel: m.targetGroupLabel } : {}),
        ...(m.matchedRuleCount !== undefined ? { matchedRuleCount: m.matchedRuleCount } : {}),
        ...(m.totalGroupRules !== undefined ? { totalGroupRules: m.totalGroupRules } : {}),
        ...(m.targetQualified !== undefined ? { targetQualified: m.targetQualified } : {}),
      })
    }

    if (now - lastProgressReportMs >= PROGRESS_INTERVAL_MS) {
      lastProgressReportMs = now
      emit({
        type: 'progress',
        attempts: totalAttempts,
        attemptsPerSecond,
        elapsedMs,
        nearMissCount,
        bestMatch: bestMatchOverall,
        patternStats,
      })
    }
  } catch (err: unknown) {
    isRunning = false
    emit({
      type: 'error',
      message: err instanceof Error ? err.message : 'Worker step failure',
    })
    return
  }

  if (isRunning) {
    loopTimer = setTimeout(runBatch, 0)
  }
}

globalThis.onmessage = (e: MessageEvent<VanityWorkerCommand>): void => {
  const cmd = e.data

  if (cmd.type === 'update-patterns') {
    activePatterns = cmd.patterns
    return
  }

  if (cmd.type === 'stop') {
    isRunning = false
    if (loopTimer) {
      clearTimeout(loopTimer)
      loopTimer = null
    }
    stepper = null
    const elapsedMs = startTimeMs ? Math.round(performance.now() - startTimeMs) : 0
    emit({ type: 'stopped', attempts: totalAttempts, elapsedMs, nearMissCount: 0, bestMatch: null, patternStats: latestPatternStats })
    return
  }

  if (cmd.type === 'start') {
    if (loopTimer) {
      clearTimeout(loopTimer)
      loopTimer = null
    }
    activePatterns = cmd.patterns
    totalAttempts = 0
    latestPatternStats = {}
    startTimeMs = performance.now()
    lastProgressReportMs = startTimeMs
    lastSampleReportMs = startTimeMs
    stepper = createVanityStepper()
    isRunning = true
    runBatch()
  }
}

// lib/vanity-worker.ts — Dedicated Web Worker for batched-affine secp256k1 vanity search with 250ms single-message batching and worker-side message cap
import {
  createVanityStepper,
  type ActiveWorkerPattern,
  type VanityCandidateSample,
  type VanityPerPatternCounters,
  type VanityWorkerCommand,
  type VanityWorkerEvent,
} from '@/lib/vanity'

const BATCH_SIZE = 2048
export const PROGRESS_INTERVAL_MS = 250
const MAX_MESSAGES_PER_SEC_CAP = 8

let isRunning = false
let activePatterns: ActiveWorkerPattern[] = []
let totalAttempts = 0
let startTimeMs = 0
let lastProgressReportMs = 0
let latestBatchSample: VanityCandidateSample | null = null
let latestPatternStats: VanityPerPatternCounters = {}
let loopTimer: ReturnType<typeof setTimeout> | null = null
let stepper: ReturnType<typeof createVanityStepper> | null = null

let messageWindowStartMs = 0
let messagesInCurrentWindow = 0

const emit = (event: VanityWorkerEvent): void => {
  const now = performance.now()
  if (now - messageWindowStartMs >= 1000) {
    messageWindowStartMs = now
    messagesInCurrentWindow = 0
  }

  // Cap non-essential progress messages if worker-side message rate exceeds cap
  if (event.type === 'progress') {
    if (messagesInCurrentWindow >= MAX_MESSAGES_PER_SEC_CAP) {
      return
    }
  }

  messagesInCurrentWindow += 1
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

    if (bestSample) {
      if (!latestBatchSample || bestSample.matchedPrefixLen > latestBatchSample.matchedPrefixLen) {
        latestBatchSample = bestSample
      }
    }

    const now = performance.now()
    const elapsedMs = Math.max(1, Math.round(now - startTimeMs))
    const attemptsPerSecond = Math.round((totalAttempts / elapsedMs) * 1000)

    // Send individual messages ONLY for real matches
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

    // Report attempts, near-misses, and candidate sample in a single batched message every ~250ms
    if (now - lastProgressReportMs >= PROGRESS_INTERVAL_MS) {
      lastProgressReportMs = now
      const sampleToSend = latestBatchSample
      latestBatchSample = null
      emit({
        type: 'progress',
        attempts: totalAttempts,
        attemptsPerSecond,
        elapsedMs,
        nearMissCount,
        bestMatch: bestMatchOverall,
        patternStats,
        ...(sampleToSend ? { sample: sampleToSend } : {}),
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
    // Compile patterns once when patterns change, never per batch message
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
    // Compile patterns once at start
    activePatterns = cmd.patterns
    totalAttempts = 0
    latestPatternStats = {}
    latestBatchSample = null
    startTimeMs = performance.now()
    lastProgressReportMs = startTimeMs
    messageWindowStartMs = startTimeMs
    messagesInCurrentWindow = 0
    stepper = createVanityStepper()
    isRunning = true
    runBatch()
  }
}


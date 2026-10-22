// lib/vanity-worker.ts — Dedicated Web Worker for high-speed secp256k1 point-addition vanity address search
import {
  createVanityStepper,
  validateVanityPattern,
  type VanityStepper,
  type VanityWorkerCommand,
  type VanityWorkerEvent,
} from '@/lib/vanity'

const BATCH_SIZE = 1024
const PROGRESS_INTERVAL_MS = 200

let isRunning = false
let activePrefix = ''
let activeSuffix = ''
let totalAttempts = 0
let startTimeMs = 0
let lastProgressReportMs = 0
let loopTimer: ReturnType<typeof setTimeout> | null = null
let stepper: VanityStepper | null = null

const emit = (event: VanityWorkerEvent): void => {
  globalThis.postMessage(event)
}

const runBatch = (): void => {
  if (!isRunning || !stepper) return

  try {
    const { matched, attemptsDone } = stepper.stepBatch(
      activePrefix,
      activeSuffix,
      BATCH_SIZE
    )
    totalAttempts += attemptsDone

    if (matched) {
      isRunning = false
      const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
      emit({
        type: 'found',
        address: matched.address,
        privateKey: matched.privateKey,
        attempts: totalAttempts,
        elapsedMs,
      })
      return
    }
  } catch (err: unknown) {
    isRunning = false
    emit({
      type: 'error',
      message: err instanceof Error ? err.message : 'Worker step failure',
    })
    return
  }

  const now = performance.now()
  if (now - lastProgressReportMs >= PROGRESS_INTERVAL_MS) {
    lastProgressReportMs = now
    const elapsedMs = Math.max(1, Math.round(now - startTimeMs))
    const attemptsPerSecond = Math.round((totalAttempts / elapsedMs) * 1000)
    emit({
      type: 'progress',
      attempts: totalAttempts,
      attemptsPerSecond,
      elapsedMs,
    })
  }

  loopTimer = setTimeout(runBatch, 0)
}

globalThis.onmessage = (e: MessageEvent<VanityWorkerCommand>): void => {
  const cmd = e.data

  if (cmd.type === 'stop') {
    isRunning = false
    if (loopTimer) {
      clearTimeout(loopTimer)
      loopTimer = null
    }
    const elapsedMs = startTimeMs ? Math.round(performance.now() - startTimeMs) : 0
    emit({ type: 'stopped', attempts: totalAttempts, elapsedMs })
    return
  }

  if (cmd.type === 'start') {
    const check = validateVanityPattern({ prefix: cmd.prefix, suffix: cmd.suffix })
    if (!check.valid) {
      emit({ type: 'error', message: check.error ?? 'Invalid vanity hex pattern' })
      return
    }

    if (loopTimer) {
      clearTimeout(loopTimer)
      loopTimer = null
    }

    activePrefix = check.cleanPrefix
    activeSuffix = check.cleanSuffix
    totalAttempts = 0
    startTimeMs = performance.now()
    lastProgressReportMs = startTimeMs
    stepper = createVanityStepper()
    isRunning = true
    runBatch()
  }
}

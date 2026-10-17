// lib/vanity-worker.ts — Dedicated Web Worker for generating random EVM private keys and matching vanity addresses

import {
  generateRandomCandidate,
  matchesVanityPattern,
  validateVanityPattern,
  type VanityWorkerCommand,
  type VanityWorkerEvent,
} from '@/lib/vanity'

const BATCH_SIZE = 150
const PROGRESS_INTERVAL_MS = 250

let isRunning = false
let activePrefix = ''
let activeSuffix = ''
let totalAttempts = 0
let startTimeMs = 0
let lastProgressReportMs = 0
let loopTimer: ReturnType<typeof setTimeout> | null = null

const emit = (event: VanityWorkerEvent): void => {
  globalThis.postMessage(event)
}

const runBatch = (): void => {
  if (!isRunning) {
    return
  }

  for (let i = 0; i < BATCH_SIZE; i += 1) {
    totalAttempts += 1
    const candidate = generateRandomCandidate()
    if (
      matchesVanityPattern(candidate.address, activePrefix, activeSuffix)
    ) {
      isRunning = false
      const elapsedMs: number = Math.max(1, performance.now() - startTimeMs)
      emit({
        type: 'found',
        address: candidate.address,
        privateKey: candidate.privateKey,
        attempts: totalAttempts,
        elapsedMs: Math.round(elapsedMs),
      })
      return
    }
  }

  const now: number = performance.now()
  if (now - lastProgressReportMs >= PROGRESS_INTERVAL_MS) {
    lastProgressReportMs = now
    const elapsedMs: number = Math.max(1, now - startTimeMs)
    const attemptsPerSecond: number = Math.round(
      (totalAttempts / elapsedMs) * 1000
    )
    emit({
      type: 'progress',
      attempts: totalAttempts,
      attemptsPerSecond,
      elapsedMs: Math.round(elapsedMs),
    })
  }

  loopTimer = setTimeout(runBatch, 0)
}

globalThis.onmessage = (e: MessageEvent<VanityWorkerCommand>): void => {
  const cmd: VanityWorkerCommand = e.data

  if (cmd.type === 'stop') {
    isRunning = false
    if (loopTimer) {
      clearTimeout(loopTimer)
      loopTimer = null
    }
    const elapsedMs: number = startTimeMs
      ? Math.round(performance.now() - startTimeMs)
      : 0
    emit({
      type: 'stopped',
      attempts: totalAttempts,
      elapsedMs,
    })
    return
  }

  if (cmd.type === 'start') {
    const check = validateVanityPattern({
      prefix: cmd.prefix,
      suffix: cmd.suffix,
    })
    if (!check.valid) {
      emit({
        type: 'error',
        message: check.error ?? 'Invalid vanity hex pattern',
      })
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
    isRunning = true
    runBatch()
  }
}

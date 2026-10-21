// lib/batch-generator-worker.ts — Dedicated Web Worker for offline BIP-39 batch generation with throttling
import { generate, validate } from '@/lib/bip39'
import { derive } from '@/lib/derive'
import type { MnemonicWordCount } from '@/types/wallet'

export type BatchThrottle = 'Low' | 'Medium' | 'High'

export interface GeneratedWalletResult {
  index: number
  address: string
  phrase: string
}

export type BatchGeneratorCommand =
  | {
      type: 'start'
      wordCount: MnemonicWordCount
      runMode: 'quantity' | 'duration'
      targetQuantity: number
      targetDurationSeconds: number
      throttle: BatchThrottle
    }
  | { type: 'stop' }

export type BatchGeneratorEvent =
  | {
      type: 'progress'
      count: number
      elapsedMs: number
      items: GeneratedWalletResult[]
    }
  | {
      type: 'completed'
      count: number
      elapsedMs: number
      reason: 'quantity_reached' | 'duration_reached' | 'capped' | 'stopped'
    }
  | { type: 'error'; message: string }

export const MAX_RESULTS_CAP = 1000
export const MAX_QUANTITY_CAP = 500
export const MAX_DURATION_SECONDS_CAP = 60
export const CHUNK_SIZE = 25
export const POST_CHUNK_SIZE = 50

export const THROTTLE_PAUSE_MS: Record<BatchThrottle, number> = {
  Low: 10,
  Medium: 50,
  High: 150,
}

let isRunning = false
let loopTimer: ReturnType<typeof setTimeout> | null = null
let currentCount = 0
let startTimeMs = 0
let pendingItems: GeneratedWalletResult[] = []

let activeWordCount: MnemonicWordCount = 12
let activeRunMode: 'quantity' | 'duration' = 'quantity'
let activeTargetQuantity = 100
let activeTargetDurationSeconds = 10
let activePauseMs = THROTTLE_PAUSE_MS.Medium

const emit = (event: BatchGeneratorEvent): void => {
  globalThis.postMessage(event)
}

const flushPendingItems = (elapsedMs: number): void => {
  if (pendingItems.length > 0) {
    emit({ type: 'progress', count: currentCount, elapsedMs, items: pendingItems })
    pendingItems = []
  }
}

const runBatchStep = (): void => {
  if (!isRunning) return

  const now = performance.now()
  const elapsedMs = Math.round(now - startTimeMs)

  if (activeRunMode === 'duration' && elapsedMs >= activeTargetDurationSeconds * 1000) {
    isRunning = false
    flushPendingItems(elapsedMs)
    emit({ type: 'completed', count: currentCount, elapsedMs, reason: 'duration_reached' })
    return
  }

  for (let i = 0; i < CHUNK_SIZE; i += 1) {
    if (!isRunning) break

    if (currentCount >= MAX_RESULTS_CAP) {
      isRunning = false
      flushPendingItems(elapsedMs)
      emit({ type: 'completed', count: currentCount, elapsedMs, reason: 'capped' })
      return
    }

    if (activeRunMode === 'quantity' && currentCount >= activeTargetQuantity) {
      isRunning = false
      flushPendingItems(elapsedMs)
      emit({ type: 'completed', count: currentCount, elapsedMs, reason: 'quantity_reached' })
      return
    }

    try {
      const phrase = generate(activeWordCount)
      if (!validate(phrase)) continue
      const address = derive(phrase, "m/44'/60'/0'/0/0")
      currentCount += 1
      pendingItems.push({
        index: currentCount,
        address,
        phrase,
      })
    } catch {
      // Continue next attempt if entropy generation hiccups
    }
  }

  // Post results to the main thread in chunks of 50, not per wallet
  if (pendingItems.length >= POST_CHUNK_SIZE) {
    const chunkToPost = pendingItems.slice(0, POST_CHUNK_SIZE)
    pendingItems = pendingItems.slice(POST_CHUNK_SIZE)
    emit({ type: 'progress', count: currentCount, elapsedMs, items: chunkToPost })
  }

  if (isRunning) {
    // Yield to the event loop every 25 wallets with throttle pause between chunks
    loopTimer = setTimeout(runBatchStep, activePauseMs)
  }
}

globalThis.onmessage = (e: MessageEvent<BatchGeneratorCommand>): void => {
  const cmd = e.data

  if (cmd.type === 'stop') {
    isRunning = false
    if (loopTimer) {
      clearTimeout(loopTimer)
      loopTimer = null
    }
    const elapsedMs = startTimeMs ? Math.round(performance.now() - startTimeMs) : 0
    flushPendingItems(elapsedMs)
    emit({ type: 'completed', count: currentCount, elapsedMs, reason: 'stopped' })
    return
  }

  if (cmd.type === 'start') {
    if (loopTimer) {
      clearTimeout(loopTimer)
      loopTimer = null
    }
    activeWordCount = cmd.wordCount
    activeRunMode = cmd.runMode
    activeTargetQuantity = Math.min(MAX_QUANTITY_CAP, Math.max(1, cmd.targetQuantity))
    activeTargetDurationSeconds = Math.min(MAX_DURATION_SECONDS_CAP, Math.max(1, cmd.targetDurationSeconds))
    activePauseMs = cmd.throttle ? THROTTLE_PAUSE_MS[cmd.throttle] ?? 50 : 50
    currentCount = 0
    pendingItems = []
    startTimeMs = performance.now()
    isRunning = true
    runBatchStep()
  }
}

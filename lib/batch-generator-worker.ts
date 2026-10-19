// lib/batch-generator-worker.ts — Dedicated Web Worker for offline BIP-39 mnemonic batch generation and derivation

import { generate, validate } from '@/lib/bip39'
import { derive } from '@/lib/derive'
import type { MnemonicWordCount } from '@/types/wallet'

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

const MAX_RESULTS_CAP = 5000
const CHUNK_SIZE = 15
const EMIT_INTERVAL_MS = 100

let isRunning = false
let loopTimer: ReturnType<typeof setTimeout> | null = null
let currentCount = 0
let startTimeMs = 0
let lastEmitTimeMs = 0
let pendingItems: GeneratedWalletResult[] = []

let activeWordCount: MnemonicWordCount = 12
let activeRunMode: 'quantity' | 'duration' = 'quantity'
let activeTargetQuantity = 100
let activeTargetDurationSeconds = 10

const emit = (event: BatchGeneratorEvent): void => {
  globalThis.postMessage(event)
}

const runBatchStep = (): void => {
  if (!isRunning) return

  const now = performance.now()
  const elapsedMs = Math.round(now - startTimeMs)

  if (activeRunMode === 'duration' && elapsedMs >= activeTargetDurationSeconds * 1000) {
    isRunning = false
    if (pendingItems.length > 0) {
      emit({ type: 'progress', count: currentCount, elapsedMs, items: pendingItems })
      pendingItems = []
    }
    emit({ type: 'completed', count: currentCount, elapsedMs, reason: 'duration_reached' })
    return
  }

  for (let i = 0; i < CHUNK_SIZE; i += 1) {
    if (!isRunning) break
    if (currentCount >= MAX_RESULTS_CAP) {
      isRunning = false
      if (pendingItems.length > 0) {
        emit({ type: 'progress', count: currentCount, elapsedMs, items: pendingItems })
        pendingItems = []
      }
      emit({ type: 'completed', count: currentCount, elapsedMs, reason: 'capped' })
      return
    }

    if (activeRunMode === 'quantity' && currentCount >= activeTargetQuantity) {
      isRunning = false
      if (pendingItems.length > 0) {
        emit({ type: 'progress', count: currentCount, elapsedMs, items: pendingItems })
        pendingItems = []
      }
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

  if (now - lastEmitTimeMs >= EMIT_INTERVAL_MS || pendingItems.length >= 50) {
    lastEmitTimeMs = now
    if (pendingItems.length > 0) {
      emit({ type: 'progress', count: currentCount, elapsedMs, items: pendingItems })
      pendingItems = []
    }
  }

  if (isRunning) {
    loopTimer = setTimeout(runBatchStep, 0)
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
    if (pendingItems.length > 0) {
      emit({ type: 'progress', count: currentCount, elapsedMs, items: pendingItems })
      pendingItems = []
    }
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
    activeTargetQuantity = Math.min(1000, Math.max(1, cmd.targetQuantity))
    activeTargetDurationSeconds = Math.min(300, Math.max(1, cmd.targetDurationSeconds))
    currentCount = 0
    pendingItems = []
    startTimeMs = performance.now()
    lastEmitTimeMs = startTimeMs
    isRunning = true
    runBatchStep()
  }
}

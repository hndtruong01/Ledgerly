// lib/batch-generator-worker.ts — Dedicated Web Worker for offline BIP-39 seed or 256-bit raw private key batch generation
import { generate, validate } from '@/lib/bip39'
import { samplePhraseFromCustomPool, type WordPoolSourceMode } from '@/lib/custom-pool'
import { derive } from '@/lib/derive'
import { type BatchSecretType, drawRandomSecp256k1PrivateKey } from '@/lib/secp256k1-key'
import type { MnemonicWordCount } from '@/types/wallet'

export type { BatchSecretType }
export type BatchThrottle = 'Low' | 'Medium' | 'High'
export type BatchRunMode = 'quantity' | 'duration' | 'until-stopped'

export interface GeneratedWalletResult {
  index: number
  address: string
  phrase: string
  secretType?: BatchSecretType
  attempts?: number
  matchedTarget?: boolean
}

export interface BatchSampleEvent {
  type: 'sample'
  timeIso: string
  index: number
  derivedAddress: string
  checksumStatus: 'valid' | 'invalid'
  generated: number
  valid: number
  speedPerSec: number
  elapsedMs: number
  seedPhrase?: string
}

export type BatchGeneratorCommand =
  | {
      type: 'start'
      secretType?: BatchSecretType
      wordCount: MnemonicWordCount
      runMode: BatchRunMode
      targetQuantity: number
      targetDurationSeconds: number
      throttle: BatchThrottle
      sourceMode?: WordPoolSourceMode
      customPool?: string[]
      allowRepeats?: boolean
      targetAddresses?: string[]
      includeSeedsInSample?: boolean
    }
  | { type: 'set-show-seeds'; showSeeds: boolean }
  | { type: 'stop' }

export type BatchGeneratorEvent =
  | { type: 'progress'; count: number; totalAttempts: number; attemptsPerValid: number; elapsedMs: number; items: GeneratedWalletResult[] }
  | BatchSampleEvent
  | { type: 'completed'; count: number; totalAttempts: number; attemptsPerValid: number; elapsedMs: number; reason: 'quantity_reached' | 'duration_reached' | 'capped' | 'stopped' }
  | { type: 'error'; message: string }

export const MAX_RESULTS_CAP = 1000
export const MAX_QUANTITY_CAP = 1000
export const MAX_DURATION_SECONDS_CAP = 60
export const CHUNK_SIZE = 25
export const POST_CHUNK_SIZE = 50
const MAX_REJECTION_TRIES_PER_STEP = 2500
const SAMPLE_INTERVAL_MS = 100

export const THROTTLE_PAUSE_MS: Record<BatchThrottle, number> = { Low: 10, Medium: 50, High: 150 }

let isRunning = false
let loopTimer: ReturnType<typeof setTimeout> | null = null
let currentCount = 0
let totalAttempts = 0
let sinceLastValidAttempts = 0
let startTimeMs = 0
let lastSampleMs = 0
let pendingItems: GeneratedWalletResult[] = []

let activeSecretType: BatchSecretType = 'seed'
let activeWordCount: MnemonicWordCount = 12
let activeRunMode: BatchRunMode = 'quantity'
let activeTargetQuantity = 100
let activeTargetDurationSeconds = 10
let activePauseMs = THROTTLE_PAUSE_MS.Medium
let activeSourceMode: WordPoolSourceMode = 'full-bip39'
let activeCustomPool: string[] = []
let activeAllowRepeats = true
let activeTargetSet = new Set<string>()
let activeShowSeeds = false

const getAttemptsPerValid = (): number => (currentCount > 0 ? Number((totalAttempts / currentCount).toFixed(2)) : totalAttempts)
const emit = (event: BatchGeneratorEvent): void => { globalThis.postMessage(event) }

const maybeEmitSample = (
  nowMs: number,
  index: number,
  derivedAddress: string,
  checksumStatus: 'valid' | 'invalid',
  candidateSecret?: string,
): void => {
  if (nowMs - lastSampleMs < SAMPLE_INTERVAL_MS) return
  lastSampleMs = nowMs
  const elapsedMs = Math.max(1, Math.round(nowMs - startTimeMs))
  const speedPerSec = Math.round((totalAttempts / elapsedMs) * 1000)
  emit({
    type: 'sample',
    timeIso: new Date().toISOString(),
    index,
    derivedAddress,
    checksumStatus,
    generated: totalAttempts,
    valid: currentCount,
    speedPerSec,
    elapsedMs,
    ...(activeShowSeeds && candidateSecret ? { seedPhrase: candidateSecret } : {}),
  })
}

const flushPendingItems = (elapsedMs: number): void => {
  if (pendingItems.length > 0) {
    emit({ type: 'progress', count: currentCount, totalAttempts, attemptsPerValid: getAttemptsPerValid(), elapsedMs, items: pendingItems })
    pendingItems = []
  }
}

const finishRun = (elapsedMs: number, reason: 'quantity_reached' | 'duration_reached' | 'capped' | 'stopped'): void => {
  isRunning = false
  activeShowSeeds = false
  flushPendingItems(elapsedMs)
  emit({ type: 'completed', count: currentCount, totalAttempts, attemptsPerValid: getAttemptsPerValid(), elapsedMs, reason })
}

const runBatchStep = (): void => {
  if (!isRunning) return
  const elapsedMs = Math.round(performance.now() - startTimeMs)
  if (activeRunMode === 'duration' && elapsedMs >= activeTargetDurationSeconds * 1000) { finishRun(elapsedMs, 'duration_reached'); return }

  let validInChunk = 0
  let stepAttempts = 0
  let foundTargetInStep = false

  while (validInChunk < CHUNK_SIZE && stepAttempts < MAX_REJECTION_TRIES_PER_STEP) {
    if (!isRunning) break
    if (activeRunMode !== 'until-stopped' && currentCount >= MAX_RESULTS_CAP) { finishRun(elapsedMs, 'capped'); return }
    if (activeRunMode === 'quantity' && currentCount >= activeTargetQuantity) { finishRun(elapsedMs, 'quantity_reached'); return }

    try {
      if (activeSecretType === 'private-key') {
        const drawn = drawRandomSecp256k1PrivateKey()
        stepAttempts += drawn.attempts; totalAttempts += drawn.attempts
        const isMatch = activeTargetSet.has(drawn.address.toLowerCase())
        if (isMatch) foundTargetInStep = true
        currentCount += 1; validInChunk += 1
        pendingItems.push({
          index: currentCount, address: drawn.address, phrase: drawn.privateKey,
          secretType: 'private-key', attempts: drawn.attempts, ...(isMatch ? { matchedTarget: true } : {}),
        })
        maybeEmitSample(performance.now(), currentCount, drawn.address, 'valid', drawn.privateKey)
      } else {
        stepAttempts += 1; totalAttempts += 1; sinceLastValidAttempts += 1
        const phrase = activeSourceMode === 'custom-pool' ? samplePhraseFromCustomPool(activeCustomPool, activeWordCount, activeAllowRepeats) : generate(activeWordCount)
        const nowSample = performance.now()
        if (!validate(phrase)) { maybeEmitSample(nowSample, totalAttempts, '—', 'invalid', phrase); continue }

        const address = derive(phrase, "m/44'/60'/0'/0/0")
        const isMatch = activeTargetSet.has(address.toLowerCase())
        if (isMatch) foundTargetInStep = true
        currentCount += 1; validInChunk += 1
        pendingItems.push({
          index: currentCount, address, phrase, secretType: 'seed',
          attempts: sinceLastValidAttempts, ...(isMatch ? { matchedTarget: true } : {}),
        })
        sinceLastValidAttempts = 0
        maybeEmitSample(nowSample, currentCount, address, 'valid', phrase)
      }
    } catch {}
  }

  if (foundTargetInStep || pendingItems.length >= POST_CHUNK_SIZE) {
    const chunkToPost = foundTargetInStep ? [...pendingItems] : pendingItems.slice(0, POST_CHUNK_SIZE)
    pendingItems = foundTargetInStep ? [] : pendingItems.slice(POST_CHUNK_SIZE)
    emit({ type: 'progress', count: currentCount, totalAttempts, attemptsPerValid: getAttemptsPerValid(), elapsedMs, items: chunkToPost })
  }
  if (isRunning) loopTimer = setTimeout(runBatchStep, activePauseMs)
}

globalThis.onmessage = (e: MessageEvent<BatchGeneratorCommand>): void => {
  const cmd = e.data
  if (cmd.type === 'set-show-seeds') {
    activeShowSeeds = Boolean(cmd.showSeeds)
    return
  }
  if (cmd.type === 'stop') {
    if (loopTimer) { clearTimeout(loopTimer); loopTimer = null }
    finishRun(startTimeMs ? Math.round(performance.now() - startTimeMs) : 0, 'stopped')
    return
  }
  if (cmd.type === 'start') {
    if (loopTimer) { clearTimeout(loopTimer); loopTimer = null }
    activeSecretType = cmd.secretType ?? 'seed'
    activeWordCount = cmd.wordCount; activeRunMode = cmd.runMode
    activeTargetQuantity = Math.min(MAX_QUANTITY_CAP, Math.max(1, cmd.targetQuantity))
    activeTargetDurationSeconds = Math.min(MAX_DURATION_SECONDS_CAP, Math.max(1, cmd.targetDurationSeconds))
    activePauseMs = cmd.throttle ? THROTTLE_PAUSE_MS[cmd.throttle] ?? 50 : 50
    activeSourceMode = cmd.sourceMode ?? 'full-bip39'
    activeCustomPool = cmd.customPool ?? []; activeAllowRepeats = cmd.allowRepeats ?? true
    activeTargetSet = new Set((cmd.targetAddresses ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean))
    activeShowSeeds = Boolean(cmd.includeSeedsInSample)
    if (activeSecretType === 'seed' && activeSourceMode === 'custom-pool') {
      const minRequired = activeAllowRepeats ? 12 : activeWordCount
      if (activeCustomPool.length < minRequired) {
        emit({ type: 'error', message: `Custom pool requires at least ${minRequired} distinct valid BIP-39 words.` })
        return
      }
    }
    currentCount = 0; totalAttempts = 0; sinceLastValidAttempts = 0; lastSampleMs = 0; pendingItems = []
    startTimeMs = performance.now(); isRunning = true
    runBatchStep()
  }
}

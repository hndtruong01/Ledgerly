// lib/partial-key-recovery/worker.ts — Dedicated Web Worker for sharded combinadic Partial Key Recovery (250ms batching & pause/resume)
import { privateKeyToAddress } from 'viem/accounts'
import { indexToFillIn, materializePrivateKey } from './enumerator'
import { parseKeyTemplate } from './key-template'
import type { KeyGranularity } from './recovery-types'
import type { PartialKeyRecoveryWorkerMessage } from './worker-types'

const BATCH_SIZE = 512
const PROGRESS_INTERVAL_MS = 250
const MAX_MESSAGES_PER_SEC_CAP = 8

export interface PartialKeyWorkerStartCmd {
  readonly type: 'start'
  readonly template: string
  readonly granularity: KeyGranularity
  readonly shardIndex: number
  readonly totalShards: number
  readonly startIndex: string
  readonly endIndex: string
  readonly startOffset: string
  readonly targetAddress?: string
  readonly matchAddresses?: readonly string[]
}

export type PartialKeyWorkerCommand =
  | PartialKeyWorkerStartCmd
  | { readonly type: 'pause' }
  | { readonly type: 'resume' }
  | { readonly type: 'stop' }

let isRunning = false
let isPaused = false
let loopTimer: ReturnType<typeof setTimeout> | null = null
let shardIndex = 0
let endIndex = BigInt(0)
let currentOffset = BigInt(0)
let testedCount = 0
let startTimeMs = 0
let pausedAccumMs = 0
let pauseStartedMs = 0
let lastProgressMs = 0
let msgWindowStartMs = 0
let msgWindowCount = 0
let parsedRef: ReturnType<typeof parseKeyTemplate> | null = null
let normalizedTarget: string | undefined
let matchSet = new Set<string>()

const toHex = (rawHex: string): `0x${string}` => `0x${rawHex.startsWith('0x') ? rawHex.slice(2) : rawHex}`

const emit = (msg: PartialKeyRecoveryWorkerMessage): void => {
  const now = performance.now()
  if (now - msgWindowStartMs >= 1000) {
    msgWindowStartMs = now
    msgWindowCount = 0
  }
  if (msg.type === 'progress' && msgWindowCount >= MAX_MESSAGES_PER_SEC_CAP) return
  msgWindowCount += 1
  globalThis.postMessage(msg)
}

const emitProgress = (): void => {
  const now = performance.now()
  const elapsedMs = Math.max(1, Math.round(now - startTimeMs - pausedAccumMs))
  const ratePerSec = Math.round((testedCount * 1000) / elapsedMs)
  emit({ type: 'progress', shardIndex, testedCount, currentOffset: currentOffset.toString(), elapsedMs, ratePerSec })
  lastProgressMs = now
}

const clearLoop = (): void => {
  if (loopTimer) { clearTimeout(loopTimer); loopTimer = null }
}

const runBatch = (): void => {
  if (!isRunning || isPaused || !parsedRef || !parsedRef.isValid) return
  const batchTarget = currentOffset + BigInt(BATCH_SIZE)
  const batchEnd = batchTarget > endIndex ? endIndex : batchTarget

  while (currentOffset < batchEnd) {
    const fillIn = indexToFillIn(currentOffset, parsedRef.slots)
    const privKey = materializePrivateKey(parsedRef.normalizedTemplate, parsedRef.slots, fillIn)
    const derivedAddr = privateKeyToAddress(toHex(privKey)).toLowerCase()
    const testedIdx = currentOffset
    testedCount += 1
    currentOffset += BigInt(1)

    const hitTarget = Boolean(normalizedTarget && derivedAddr === normalizedTarget)
    const hitOwnWallet = !normalizedTarget && matchSet.has(derivedAddr)
    if (hitTarget || hitOwnWallet) {
      emit({ type: 'match', shardIndex, foundKey: privKey, derivedAddress: derivedAddr, index: testedIdx.toString(), testedCount })
      if (hitTarget) {
        isRunning = false
        emit({ type: 'finished', shardIndex, testedCount, finalOffset: currentOffset.toString(), found: true })
        return
      }
    }
  }

  if (currentOffset >= endIndex) {
    isRunning = false
    emitProgress()
    emit({ type: 'finished', shardIndex, testedCount, finalOffset: currentOffset.toString(), found: false })
    return
  }

  if (performance.now() - lastProgressMs >= PROGRESS_INTERVAL_MS) emitProgress()
  if (isRunning && !isPaused) loopTimer = setTimeout(runBatch, 0)
}

globalThis.onmessage = (e: MessageEvent<PartialKeyWorkerCommand>): void => {
  const cmd = e.data
  if (cmd.type === 'stop') {
    isRunning = false; isPaused = false; clearLoop(); emitProgress(); return
  }
  if (cmd.type === 'pause') {
    if (!isRunning || isPaused) return
    isPaused = true; pauseStartedMs = performance.now(); clearLoop(); emitProgress(); return
  }
  if (cmd.type === 'resume') {
    if (!isRunning || !isPaused) return
    if (pauseStartedMs > 0) { pausedAccumMs += Math.max(0, performance.now() - pauseStartedMs); pauseStartedMs = 0 }
    isPaused = false; lastProgressMs = performance.now(); runBatch(); return
  }
  clearLoop()
  const parsed = parseKeyTemplate(cmd.template, cmd.granularity)
  if (!parsed.isValid) { emit({ type: 'error', message: parsed.error ?? 'Invalid template' }); return }

  parsedRef = parsed; shardIndex = cmd.shardIndex
  const startIdx = BigInt(cmd.startIndex)
  endIndex = BigInt(cmd.endIndex)
  const reqOff = BigInt(cmd.startOffset)
  currentOffset = reqOff >= startIdx && reqOff <= endIndex ? reqOff : startIdx
  normalizedTarget = cmd.targetAddress ? cmd.targetAddress.trim().toLowerCase() : undefined
  matchSet = new Set((cmd.matchAddresses ?? []).map((a) => a.trim().toLowerCase()))
  testedCount = 0; pausedAccumMs = 0; pauseStartedMs = 0
  startTimeMs = performance.now(); lastProgressMs = startTimeMs; msgWindowStartMs = startTimeMs; msgWindowCount = 0
  isPaused = false; isRunning = true

  if (currentOffset >= endIndex) {
    isRunning = false
    emit({ type: 'finished', shardIndex, testedCount: 0, finalOffset: currentOffset.toString(), found: false })
    return
  }
  runBatch()
}

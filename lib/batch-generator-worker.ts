// lib/batch-generator-worker.ts — Dedicated Web Worker with concurrent 32-batch WebCrypto PBKDF2-SHA512 seed derivation and fast-path raw private keys
import { generate, validate } from '@/lib/bip39'
import { addressFromPrivateKeyBytes, type BitcoinAddressType, hexToBytes } from '@/lib/btc'
import { solanaAccountFromSeedBytes } from '@/lib/chains/solana'
import { tronAccountFromPrivateKeyHex } from '@/lib/chains/tron'
import { samplePhraseFromCustomPool, type WordPoolSourceMode } from '@/lib/custom-pool'
import { deriveBatchWalletsWebCrypto32, SEED_CONCURRENCY } from '@/lib/fast-bip39-seed'
import { type BatchSecretType, drawRandomSecp256k1PrivateKey } from '@/lib/secp256k1-key'
import type { ChainFamily, MnemonicWordCount } from '@/types/wallet'

export type { BatchSecretType }
export type BatchThrottle = 'Low' | 'Medium' | 'High'
export type BatchRunMode = 'quantity' | 'duration' | 'until-stopped'

export interface GeneratedWalletResult {
  index: number
  address: string
  phrase: string
  secretType?: BatchSecretType
  chainFamily?: ChainFamily
  addressType?: BitcoinAddressType
  derivationPath?: string
  attempts?: number
  matchedTarget?: boolean
  syncStatus?: 'Saved' | 'Pending' | 'Local only' | 'Not saved' | 'Not saved, retry'
}

export interface BatchSampleEvent {
  type: 'sample'; timeIso: string; index: number; derivedAddress: string; checksumStatus: 'valid' | 'invalid'
  generated: number; valid: number; speedPerSec: number; elapsedMs: number; seedPhrase?: string
}

export type BatchGeneratorCommand =
  | {
      type: 'start'; chainFamily?: ChainFamily; addressType?: BitcoinAddressType; secretType?: BatchSecretType
      wordCount: MnemonicWordCount; runMode: BatchRunMode; targetQuantity: number; targetDurationSeconds: number
      throttle: BatchThrottle; sourceMode?: WordPoolSourceMode; customPool?: string[]; allowRepeats?: boolean
      targetAddresses?: string[]; includeSeedsInSample?: boolean
    }
  | { type: 'set-show-seeds'; showSeeds: boolean }
  | { type: 'stop' }

export type BatchGeneratorEvent =
  | { type: 'progress'; count: number; totalAttempts: number; attemptsPerValid: number; elapsedMs: number; items: GeneratedWalletResult[] }
  | BatchSampleEvent
  | { type: 'completed'; count: number; totalAttempts: number; attemptsPerValid: number; elapsedMs: number; reason: 'quantity_reached' | 'duration_reached' | 'capped' | 'stopped' }
  | { type: 'error'; message: string }

export const MAX_RESULTS_CAP = 1000, MAX_QUANTITY_CAP = 1000, MAX_DURATION_SECONDS_CAP = 60
export const CHUNK_SIZE = SEED_CONCURRENCY, POST_CHUNK_SIZE = 32
const MAX_REJECTION_TRIES_PER_STEP = 3200, SAMPLE_INTERVAL_MS = 100
export const THROTTLE_PAUSE_MS: Record<BatchThrottle, number> = { Low: 2, Medium: 25, High: 100 }

let isRunning = false, runId = 0, loopTimer: ReturnType<typeof setTimeout> | null = null
let currentCount = 0, totalAttempts = 0, sinceLastValidAttempts = 0, startTimeMs = 0, lastSampleMs = 0
let pendingItems: GeneratedWalletResult[] = []

let activeChainFamily: ChainFamily = 'evm', activeAddressType: BitcoinAddressType = 'p2wpkh', activeSecretType: BatchSecretType = 'seed'
let activeWordCount: MnemonicWordCount = 12, activeRunMode: BatchRunMode = 'quantity'
let activeTargetQuantity = 100, activeTargetDurationSeconds = 10, activePauseMs = THROTTLE_PAUSE_MS.Medium
let activeSourceMode: WordPoolSourceMode = 'full-bip39', activeCustomPool: string[] = [], activeAllowRepeats = true
let activeTargetSet = new Set<string>(), activeShowSeeds = false

const getAttemptsPerValid = (): number => (currentCount > 0 ? Number((totalAttempts / currentCount).toFixed(2)) : totalAttempts)
const emit = (event: BatchGeneratorEvent): void => { globalThis.postMessage(event) }

const maybeEmitSample = (nowMs: number, index: number, derivedAddress: string, checksumStatus: 'valid' | 'invalid', candidateSecret?: string): void => {
  if (nowMs - lastSampleMs < SAMPLE_INTERVAL_MS) return
  lastSampleMs = nowMs
  const elapsedMs = Math.max(1, Math.round(nowMs - startTimeMs))
  const speedPerSec = Math.round(((currentCount > 0 ? currentCount : totalAttempts) / elapsedMs) * 1000)
  emit({
    type: 'sample', timeIso: new Date().toISOString(), index, derivedAddress, checksumStatus,
    generated: totalAttempts, valid: currentCount, speedPerSec, elapsedMs,
    ...(activeShowSeeds && candidateSecret ? { seedPhrase: candidateSecret } : {}),
  })
}

const finishRun = (elapsedMs: number, reason: 'quantity_reached' | 'duration_reached' | 'capped' | 'stopped'): void => {
  isRunning = false; activeShowSeeds = false
  if (pendingItems.length > 0) {
    emit({ type: 'progress', count: currentCount, totalAttempts, attemptsPerValid: getAttemptsPerValid(), elapsedMs, items: pendingItems })
    pendingItems = []
  }
  emit({ type: 'completed', count: currentCount, totalAttempts, attemptsPerValid: getAttemptsPerValid(), elapsedMs, reason })
}

const runBatchStep = async (expectedRunId: number): Promise<void> => {
  if (!isRunning || expectedRunId !== runId) return
  const elapsedMs = Math.round(performance.now() - startTimeMs)
  if (activeRunMode === 'duration' && elapsedMs >= activeTargetDurationSeconds * 1000) { finishRun(elapsedMs, 'duration_reached'); return }
  if (activeRunMode !== 'until-stopped' && currentCount >= MAX_RESULTS_CAP) { finishRun(elapsedMs, 'capped'); return }
  if (activeRunMode === 'quantity' && currentCount >= activeTargetQuantity) { finishRun(elapsedMs, 'quantity_reached'); return }

  const remainingAllowed = activeRunMode === 'quantity'
    ? Math.min(CHUNK_SIZE, activeTargetQuantity - currentCount, MAX_RESULTS_CAP - currentCount)
    : activeRunMode !== 'until-stopped' ? Math.min(CHUNK_SIZE, MAX_RESULTS_CAP - currentCount) : CHUNK_SIZE

  let foundTargetInStep = false

  if (activeSecretType === 'private-key') {
    for (let i = 0; i < remainingAllowed && isRunning; i += 1) {
      let outAddress = '', outSecret = '', derivationPath = 'key/secp256k1', keyAttempts = 1
      if (activeChainFamily === 'solana') {
        const seed32 = new Uint8Array(32); crypto.getRandomValues(seed32)
        const solKey = solanaAccountFromSeedBytes(seed32, 'key/ed25519')
        outAddress = solKey.address; outSecret = solKey.secretKeyBase58; derivationPath = 'key/ed25519'; totalAttempts += 1
      } else {
        const drawn = drawRandomSecp256k1PrivateKey()
        keyAttempts = drawn.attempts; totalAttempts += drawn.attempts; outAddress = drawn.address; outSecret = drawn.privateKey
        if (activeChainFamily === 'bitcoin') {
          const btcKey = addressFromPrivateKeyBytes(hexToBytes(drawn.privateKey), activeAddressType)
          outAddress = btcKey.address; outSecret = btcKey.wif; derivationPath = `wif/${activeAddressType}`
        } else if (activeChainFamily === 'tron') {
          const trxKey = tronAccountFromPrivateKeyHex(drawn.privateKey, 'key/tron-secp256k1')
          outAddress = trxKey.address; outSecret = trxKey.privateKeyHex; derivationPath = 'key/tron-secp256k1'
        }
      }
      const isMatch = activeTargetSet.has(outAddress.toLowerCase())
      if (isMatch) foundTargetInStep = true
      currentCount += 1
      pendingItems.push({
        index: currentCount, address: outAddress, phrase: outSecret, secretType: 'private-key',
        chainFamily: activeChainFamily, ...(activeChainFamily === 'bitcoin' ? { addressType: activeAddressType } : {}),
        derivationPath, attempts: keyAttempts, ...(isMatch ? { matchedTarget: true } : {}),
      })
      maybeEmitSample(performance.now(), currentCount, outAddress, 'valid', outSecret)
    }
  } else {
    const validBatch: Array<{ phrase: string; attempts: number }> = []
    let stepAttempts = 0
    while (validBatch.length < remainingAllowed && stepAttempts < MAX_REJECTION_TRIES_PER_STEP && isRunning) {
      stepAttempts += 1; totalAttempts += 1; sinceLastValidAttempts += 1
      const phrase = activeSourceMode === 'custom-pool' ? samplePhraseFromCustomPool(activeCustomPool, activeWordCount, activeAllowRepeats) : generate(activeWordCount)
      if (!validate(phrase)) { maybeEmitSample(performance.now(), totalAttempts, '—', 'invalid', phrase); continue }
      validBatch.push({ phrase, attempts: sinceLastValidAttempts }); sinceLastValidAttempts = 0
    }
    if (validBatch.length > 0 && isRunning && expectedRunId === runId) {
      const derivedList = await deriveBatchWalletsWebCrypto32(validBatch.map((v) => v.phrase), activeChainFamily, activeAddressType)
      if (!isRunning || expectedRunId !== runId) return
      const nowSample = performance.now()
      for (let i = 0; i < derivedList.length; i += 1) {
        const d = derivedList[i], isMatch = activeTargetSet.has(d.address.toLowerCase())
        if (isMatch) foundTargetInStep = true
        currentCount += 1
        pendingItems.push({
          index: currentCount, address: d.address, phrase: d.phrase, secretType: 'seed',
          chainFamily: activeChainFamily, ...(activeChainFamily === 'bitcoin' ? { addressType: activeAddressType } : {}),
          derivationPath: d.derivationPath, attempts: validBatch[i].attempts, ...(isMatch ? { matchedTarget: true } : {}),
        })
        maybeEmitSample(nowSample, currentCount, d.address, 'valid', d.phrase)
      }
    }
  }

  const nowElapsed = Math.round(performance.now() - startTimeMs)
  if (foundTargetInStep || pendingItems.length >= POST_CHUNK_SIZE) {
    const chunkToPost = foundTargetInStep ? [...pendingItems] : pendingItems.slice(0, POST_CHUNK_SIZE)
    pendingItems = foundTargetInStep ? [] : pendingItems.slice(POST_CHUNK_SIZE)
    emit({ type: 'progress', count: currentCount, totalAttempts, attemptsPerValid: getAttemptsPerValid(), elapsedMs: nowElapsed, items: chunkToPost })
  }
  if (isRunning && expectedRunId === runId) loopTimer = setTimeout(() => { void runBatchStep(expectedRunId) }, activePauseMs)
}

globalThis.onmessage = (e: MessageEvent<BatchGeneratorCommand>): void => {
  const cmd = e.data
  if (cmd.type === 'set-show-seeds') { activeShowSeeds = Boolean(cmd.showSeeds); return }
  if (cmd.type === 'stop') {
    runId += 1; if (loopTimer) { clearTimeout(loopTimer); loopTimer = null }
    finishRun(startTimeMs ? Math.round(performance.now() - startTimeMs) : 0, 'stopped'); return
  }
  if (cmd.type === 'start') {
    runId += 1; const myRunId = runId
    if (loopTimer) { clearTimeout(loopTimer); loopTimer = null }
    activeChainFamily = cmd.chainFamily ?? 'evm'; activeAddressType = cmd.addressType ?? 'p2wpkh'; activeSecretType = cmd.secretType ?? 'seed'
    activeWordCount = cmd.wordCount; activeRunMode = cmd.runMode
    activeTargetQuantity = Math.min(MAX_QUANTITY_CAP, Math.max(1, cmd.targetQuantity))
    activeTargetDurationSeconds = Math.min(MAX_DURATION_SECONDS_CAP, Math.max(1, cmd.targetDurationSeconds))
    activePauseMs = cmd.throttle ? THROTTLE_PAUSE_MS[cmd.throttle] ?? 25 : 25
    activeSourceMode = cmd.sourceMode ?? 'full-bip39'; activeCustomPool = cmd.customPool ?? []; activeAllowRepeats = cmd.allowRepeats ?? true
    activeTargetSet = new Set((cmd.targetAddresses ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean))
    activeShowSeeds = Boolean(cmd.includeSeedsInSample)
    if (activeSecretType === 'seed' && activeSourceMode === 'custom-pool') {
      const minRequired = activeAllowRepeats ? 12 : activeWordCount
      if (activeCustomPool.length < minRequired) { emit({ type: 'error', message: `Custom pool requires at least ${minRequired} distinct valid BIP-39 words.` }); return }
    }
    currentCount = 0; totalAttempts = 0; sinceLastValidAttempts = 0; lastSampleMs = 0; pendingItems = []
    startTimeMs = performance.now(); isRunning = true; void runBatchStep(myRunId)
  }
}

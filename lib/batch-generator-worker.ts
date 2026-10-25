// lib/batch-generator-worker.ts — Dedicated Web Worker for offline EVM, Bitcoin, Solana (SLIP-0010 ed25519), and Tron (BIP-44 0x41 Base58Check) batch generation
import { generate, validate } from '@/lib/bip39'
import { addressFromPrivateKeyBytes, type BitcoinAddressType, BITCOIN_DEFAULT_PATHS, deriveBitcoinFromMnemonic, hexToBytes } from '@/lib/btc'
import { deriveSolanaFromMnemonic, SOLANA_DEFAULT_PATH, solanaAccountFromSeedBytes } from '@/lib/chains/solana'
import { deriveTronFromMnemonic, TRON_DEFAULT_PATH, tronAccountFromPrivateKeyHex } from '@/lib/chains/tron'
import { samplePhraseFromCustomPool, type WordPoolSourceMode } from '@/lib/custom-pool'
import { derive } from '@/lib/derive'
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
  syncStatus?: 'Saved' | 'Pending' | 'Local only'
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
      chainFamily?: ChainFamily
      addressType?: BitcoinAddressType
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

let activeChainFamily: ChainFamily = 'evm'
let activeAddressType: BitcoinAddressType = 'p2wpkh'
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
        let outAddress = ''
        let outSecret = ''
        let derivationPath = 'key/secp256k1'
        let keyAttempts = 1
        if (activeChainFamily === 'solana') {
          const seed32 = new Uint8Array(32)
          crypto.getRandomValues(seed32)
          const solKey = solanaAccountFromSeedBytes(seed32, 'key/ed25519')
          outAddress = solKey.address
          outSecret = solKey.secretKeyBase58
          derivationPath = 'key/ed25519'
          stepAttempts += 1; totalAttempts += 1
        } else {
          const drawn = drawRandomSecp256k1PrivateKey()
          keyAttempts = drawn.attempts
          stepAttempts += drawn.attempts; totalAttempts += drawn.attempts
          outAddress = drawn.address
          outSecret = drawn.privateKey
          if (activeChainFamily === 'bitcoin') {
            const btcKey = addressFromPrivateKeyBytes(hexToBytes(drawn.privateKey), activeAddressType)
            outAddress = btcKey.address
            outSecret = btcKey.wif
            derivationPath = `wif/${activeAddressType}`
          } else if (activeChainFamily === 'tron') {
            const trxKey = tronAccountFromPrivateKeyHex(drawn.privateKey, 'key/tron-secp256k1')
            outAddress = trxKey.address
            outSecret = trxKey.privateKeyHex
            derivationPath = 'key/tron-secp256k1'
          }
        }
        const isMatch = activeTargetSet.has(outAddress.toLowerCase())
        if (isMatch) foundTargetInStep = true
        currentCount += 1; validInChunk += 1
        pendingItems.push({
          index: currentCount, address: outAddress, phrase: outSecret,
          secretType: 'private-key', chainFamily: activeChainFamily,
          ...(activeChainFamily === 'bitcoin' ? { addressType: activeAddressType } : {}),
          derivationPath, attempts: keyAttempts, ...(isMatch ? { matchedTarget: true } : {}),
        })
        maybeEmitSample(performance.now(), currentCount, outAddress, 'valid', outSecret)
      } else {
        stepAttempts += 1; totalAttempts += 1; sinceLastValidAttempts += 1
        const phrase = activeSourceMode === 'custom-pool' ? samplePhraseFromCustomPool(activeCustomPool, activeWordCount, activeAllowRepeats) : generate(activeWordCount)
        const nowSample = performance.now()
        if (!validate(phrase)) { maybeEmitSample(nowSample, totalAttempts, '—', 'invalid', phrase); continue }

        let address = ''
        let derivationPath = "m/44'/60'/0'/0/0"
        if (activeChainFamily === 'bitcoin') {
          const btcDerived = deriveBitcoinFromMnemonic(phrase, {
            addressType: activeAddressType,
            pathTemplate: BITCOIN_DEFAULT_PATHS[activeAddressType],
            index: 0,
          })
          address = btcDerived.address
          derivationPath = btcDerived.derivationPath
        } else if (activeChainFamily === 'solana') {
          const solDerived = deriveSolanaFromMnemonic(phrase, { path: SOLANA_DEFAULT_PATH })
          address = solDerived.address
          derivationPath = solDerived.derivationPath
        } else if (activeChainFamily === 'tron') {
          const trxDerived = deriveTronFromMnemonic(phrase, { path: TRON_DEFAULT_PATH })
          address = trxDerived.address
          derivationPath = trxDerived.derivationPath
        } else {
          address = derive(phrase, "m/44'/60'/0'/0/0")
        }

        const isMatch = activeTargetSet.has(address.toLowerCase())
        if (isMatch) foundTargetInStep = true
        currentCount += 1; validInChunk += 1
        pendingItems.push({
          index: currentCount, address, phrase, secretType: 'seed',
          chainFamily: activeChainFamily,
          ...(activeChainFamily === 'bitcoin' ? { addressType: activeAddressType } : {}),
          derivationPath, attempts: sinceLastValidAttempts, ...(isMatch ? { matchedTarget: true } : {}),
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
    activeChainFamily = cmd.chainFamily ?? 'evm'
    activeAddressType = cmd.addressType ?? 'p2wpkh'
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

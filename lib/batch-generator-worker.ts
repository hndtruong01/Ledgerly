// lib/batch-generator-worker.ts — Dedicated Web Worker for Random, Sequential, and Permuted BIP-39 & raw key batch generation
import { generate, validate } from '@/lib/bip39'
import { drawFixedLastWordBatchStep, isValidBip39EnglishWord } from '@/lib/bip39-fixed-last-word'
import { addressFromPrivateKeyBytes, type BitcoinAddressType, hexToBytes } from '@/lib/btc'
import { solanaAccountFromSeedBytes } from '@/lib/chains/solana'
import { aptosAccountFromPrivateKeyBytes, suiAccountFromPrivateKeyBytes } from '@/lib/chains/sui-aptos'
import { tronAccountFromPrivateKeyHex } from '@/lib/chains/tron'
import { samplePhraseFromCustomPool, type WordPoolSourceMode } from '@/lib/custom-pool'
import { deriveBatchWalletsWebCrypto32, SEED_CONCURRENCY } from '@/lib/fast-bip39-seed'
import { type BatchSecretType, drawRandomSecp256k1PrivateKey } from '@/lib/secp256k1-key'
import { computeDateWorkerShard, cursorToMnemonic, getKnownWeakCursors, parseNonNegativeBigInt, shardVisitToCursor, type DateWorkerShardRange, type WordlistOrderingMode, type WordlistStreamPhase } from '@/lib/wordlist-sequential'
import type { ChainFamily, MnemonicWordCount } from '@/types/wallet'
export type { BatchSecretType }
export type BatchThrottle = 'Low' | 'Medium' | 'High'
export type BatchRunMode = 'quantity' | 'duration' | 'until-stopped'
export interface GeneratedWalletResult {
  index: number; address: string; phrase: string; secretType?: BatchSecretType
  chainFamily?: ChainFamily; chainSlug?: string; addressType?: BitcoinAddressType; derivationPath?: string
  attempts?: number; matchedTarget?: boolean
  syncStatus?: 'Saved' | 'Pending' | 'Local only' | 'Not saved' | 'Not saved, retry'
}
export interface BatchSampleEvent {
  type: 'sample'; timeIso: string; index: number; derivedAddress: string; checksumStatus: 'valid' | 'invalid'
  generated: number; valid: number; speedPerSec: number; elapsedMs: number; seedPhrase?: string
  shardId?: string; workerId?: number; visitIndex?: string; cursor?: string; phase?: WordlistStreamPhase
}
export type BatchGeneratorCommand =
  | {
      type: 'start'; chainFamily?: ChainFamily; chainSlug?: string; addressType?: BitcoinAddressType; secretType?: BatchSecretType
      wordCount: MnemonicWordCount; runMode: BatchRunMode; targetQuantity: number; targetDurationSeconds: number
      throttle: BatchThrottle; sourceMode?: WordPoolSourceMode; customPool?: string[]; allowRepeats?: boolean
      targetAddresses?: string[]; includeSeedsInSample?: boolean; fixedLastWord?: string
      orderingMode?: WordlistOrderingMode; workerId?: number; workerCount?: number; dateKey?: string; initialVisitIndex?: string
    }
  | { type: 'set-show-seeds'; showSeeds: boolean }
  | { type: 'stop' }
export type BatchGeneratorEvent =
  | {
      type: 'progress'; count: number; totalAttempts: number; attemptsPerValid: number; elapsedMs: number; items: GeneratedWalletResult[]
      shardId?: string; workerId?: number; visitIndex?: string; cursor?: string; phase?: WordlistStreamPhase
    }
  | BatchSampleEvent
  | {
      type: 'completed'; count: number; totalAttempts: number; attemptsPerValid: number; elapsedMs: number
      reason: 'quantity_reached' | 'duration_reached' | 'capped' | 'stopped'
      shardId?: string; workerId?: number; visitIndex?: string; cursor?: string; phase?: WordlistStreamPhase
    }
  | { type: 'error'; message: string }
export const MAX_RESULTS_CAP = 1000, MAX_QUANTITY_CAP = 1000, MAX_DURATION_SECONDS_CAP = 60
export const CHUNK_SIZE = SEED_CONCURRENCY, POST_CHUNK_SIZE = 32
const MAX_REJECTION_TRIES_PER_STEP = 3200, SAMPLE_INTERVAL_MS = 100
export const THROTTLE_PAUSE_MS: Record<BatchThrottle, number> = { Low: 2, Medium: 25, High: 100 }
let isRunning = false, runId = 0, loopTimer: ReturnType<typeof setTimeout> | null = null
let currentCount = 0, totalAttempts = 0, sinceLastValidAttempts = 0, startTimeMs = 0, lastSampleMs = 0
let pendingItems: GeneratedWalletResult[] = []
let activeChainFamily: ChainFamily = 'evm', activeChainSlug: string | undefined, activeAddressType: BitcoinAddressType = 'p2wpkh', activeSecretType: BatchSecretType = 'seed'
let activeWordCount: MnemonicWordCount = 12, activeRunMode: BatchRunMode = 'quantity', activeOrderingMode: WordlistOrderingMode = 'random'
let activeTargetQuantity = 100, activeTargetDurationSeconds = 10, activePauseMs = THROTTLE_PAUSE_MS.Medium
let activeSourceMode: WordPoolSourceMode = 'full-bip39', activeCustomPool: string[] = [], activeAllowRepeats = true
let activeTargetSet = new Set<string>(), activeShowSeeds = false, activeFixedLastWord = ''
let activeShard: DateWorkerShardRange | null = null, activeShardWeakCount = 0
let activeVisitIndex = BigInt(0), activeCursor = BigInt(0), activePhase: WordlistStreamPhase = 'main'
const getAttemptsPerValid = (): number => (currentCount > 0 ? Number((totalAttempts / currentCount).toFixed(2)) : totalAttempts)
const emit = (event: BatchGeneratorEvent): void => { globalThis.postMessage(event) }
const buildShardMeta = (): { shardId?: string; workerId?: number; visitIndex?: string; cursor?: string; phase?: WordlistStreamPhase } =>
  activeShard ? { shardId: activeShard.shardId, workerId: activeShard.workerId, visitIndex: activeVisitIndex.toString(), cursor: activeCursor.toString(), phase: activePhase } : {}
const maybeEmitSample = (nowMs: number, index: number, derivedAddress: string, checksumStatus: 'valid' | 'invalid', candidateSecret?: string, force = false): void => {
  if (!force && nowMs - lastSampleMs < SAMPLE_INTERVAL_MS) return
  lastSampleMs = nowMs
  const elapsedMs = Math.max(1, Math.round(nowMs - startTimeMs))
  const speedPerSec = Math.round(((currentCount > 0 ? currentCount : totalAttempts) / elapsedMs) * 1000)
  emit({
    type: 'sample', timeIso: new Date().toISOString(), index, derivedAddress, checksumStatus,
    generated: totalAttempts, valid: currentCount, speedPerSec, elapsedMs,
    ...(activeShowSeeds && candidateSecret ? { seedPhrase: candidateSecret } : {}), ...buildShardMeta(),
  })
}
const finishRun = (elapsedMs: number, reason: 'quantity_reached' | 'duration_reached' | 'capped' | 'stopped'): void => {
  isRunning = false; activeShowSeeds = false
  if (pendingItems.length > 0) {
    emit({ type: 'progress', count: currentCount, totalAttempts, attemptsPerValid: getAttemptsPerValid(), elapsedMs, items: pendingItems, ...buildShardMeta() })
    pendingItems = []
  }
  emit({ type: 'completed', count: currentCount, totalAttempts, attemptsPerValid: getAttemptsPerValid(), elapsedMs, reason, ...buildShardMeta() })
}
const runBatchStep = async (expectedRunId: number): Promise<void> => {
  if (!isRunning || expectedRunId !== runId) return
  const elapsedMs = Math.round(performance.now() - startTimeMs)
  if (activeRunMode === 'duration' && elapsedMs >= activeTargetDurationSeconds * 1000) { finishRun(elapsedMs, 'duration_reached'); return }
  if (activeRunMode !== 'until-stopped' && currentCount >= MAX_RESULTS_CAP) { finishRun(elapsedMs, 'capped'); return }
  if (activeRunMode === 'quantity' && currentCount >= activeTargetQuantity) { finishRun(elapsedMs, 'quantity_reached'); return }
  if (activeShard && activeVisitIndex >= activeShard.size) { finishRun(elapsedMs, 'capped'); return }
  const remainingAllowed = activeRunMode === 'quantity'
    ? Math.min(CHUNK_SIZE, activeTargetQuantity - currentCount, MAX_RESULTS_CAP - currentCount)
    : activeRunMode !== 'until-stopped' ? Math.min(CHUNK_SIZE, MAX_RESULTS_CAP - currentCount) : CHUNK_SIZE
  const stepCap = activeFixedLastWord && activeWordCount === 24 ? Math.min(remainingAllowed, 8) : remainingAllowed
  let foundTargetInStep = false, endedWeakPhaseInStep = false
  if (activeSecretType === 'private-key' && activeOrderingMode === 'random') {
    for (let i = 0; i < remainingAllowed && isRunning; i += 1) {
      let outAddress = '', outSecret = '', derivationPath = 'key/secp256k1', keyAttempts = 1
      if (activeChainFamily === 'solana' || (activeChainFamily === 'ed25519' && (activeChainSlug === 'sui' || activeChainSlug === 'aptos'))) {
        const seed32 = new Uint8Array(32); crypto.getRandomValues(seed32); totalAttempts += 1
        if (activeChainSlug === 'sui') { const acc = suiAccountFromPrivateKeyBytes(seed32, 'key/sui-ed25519'); outAddress = acc.address; outSecret = acc.privateKeyExport; derivationPath = 'key/sui-ed25519' }
        else if (activeChainSlug === 'aptos') { const acc = aptosAccountFromPrivateKeyBytes(seed32, 'key/aptos-ed25519'); outAddress = acc.address; outSecret = acc.privateKeyExport; derivationPath = 'key/aptos-ed25519' }
        else { const solKey = solanaAccountFromSeedBytes(seed32, 'key/ed25519'); outAddress = solKey.address; outSecret = solKey.secretKeyBase58; derivationPath = 'key/ed25519' }
      } else {
        const drawn = drawRandomSecp256k1PrivateKey(); keyAttempts = drawn.attempts; totalAttempts += drawn.attempts; outAddress = drawn.address; outSecret = drawn.privateKey
        if (activeChainFamily === 'bitcoin') { const btcKey = addressFromPrivateKeyBytes(hexToBytes(drawn.privateKey), activeAddressType); outAddress = btcKey.address; outSecret = btcKey.wif; derivationPath = `wif/${activeAddressType}` }
        else if (activeChainFamily === 'tron') { const trxKey = tronAccountFromPrivateKeyHex(drawn.privateKey, 'key/tron-secp256k1'); outAddress = trxKey.address; outSecret = trxKey.privateKeyHex; derivationPath = 'key/tron-secp256k1' }
      }
      const isMatch = activeTargetSet.has(outAddress.toLowerCase())
      if (isMatch) foundTargetInStep = true
      currentCount += 1
      pendingItems.push({ index: currentCount, address: outAddress, phrase: outSecret, secretType: 'private-key', chainFamily: activeChainFamily, ...(activeChainSlug ? { chainSlug: activeChainSlug } : {}), ...(activeChainFamily === 'bitcoin' ? { addressType: activeAddressType } : {}), derivationPath, attempts: keyAttempts, ...(isMatch ? { matchedTarget: true } : {}) })
      maybeEmitSample(performance.now(), currentCount, outAddress, 'valid', outSecret)
    }
  } else {
    const validBatch: Array<{ phrase: string; attempts: number }> = []
    if (activeShard && activeOrderingMode !== 'random') {
      while (validBatch.length < remainingAllowed && activeVisitIndex < activeShard.size && isRunning) {
        const mapped = shardVisitToCursor(activeShard, activeVisitIndex)
        activeCursor = mapped.cursor; activePhase = mapped.phase; activeVisitIndex += BigInt(1); totalAttempts += 1
        validBatch.push({ phrase: cursorToMnemonic(mapped.cursor, activeWordCount), attempts: 1 })
        if (mapped.phase === 'weak' && activeVisitIndex === BigInt(activeShardWeakCount)) { endedWeakPhaseInStep = true; break }
      }
    } else if (activeFixedLastWord) {
      const budget = activeWordCount === 24 ? 16384 : 4096
      const res = drawFixedLastWordBatchStep({ wordCount: activeWordCount, targetWord: activeFixedLastWord, targetCount: stepCap, budget })
      totalAttempts += res.usedAttempts; sinceLastValidAttempts += res.usedAttempts
      for (const hit of res.items) { validBatch.push({ phrase: hit.phrase, attempts: hit.attempts }); sinceLastValidAttempts = 0 }
      if (res.hitBudget && res.items.length === 0) maybeEmitSample(performance.now(), totalAttempts, '—', 'invalid')
    } else {
      let stepAttempts = 0
      while (validBatch.length < stepCap && stepAttempts < MAX_REJECTION_TRIES_PER_STEP && isRunning) {
        stepAttempts += 1; totalAttempts += 1; sinceLastValidAttempts += 1
        const phrase = activeSourceMode === 'custom-pool' ? samplePhraseFromCustomPool(activeCustomPool, activeWordCount, activeAllowRepeats) : generate(activeWordCount)
        if (!validate(phrase)) { maybeEmitSample(performance.now(), totalAttempts, '—', 'invalid', phrase); continue }
        validBatch.push({ phrase, attempts: sinceLastValidAttempts }); sinceLastValidAttempts = 0
      }
    }
    if (validBatch.length > 0 && isRunning && expectedRunId === runId) {
      const derivedList = await deriveBatchWalletsWebCrypto32(validBatch.map((v) => v.phrase), activeChainFamily, activeAddressType, activeChainSlug)
      if (!isRunning || expectedRunId !== runId) return
      const nowSample = performance.now()
      for (let i = 0; i < derivedList.length; i += 1) {
        const d = derivedList[i], isMatch = activeTargetSet.has(d.address.toLowerCase())
        if (isMatch) foundTargetInStep = true
        currentCount += 1
        pendingItems.push({ index: currentCount, address: d.address, phrase: d.phrase, secretType: 'seed', chainFamily: activeChainFamily, ...(activeChainSlug ? { chainSlug: activeChainSlug } : {}), ...(activeChainFamily === 'bitcoin' ? { addressType: activeAddressType } : {}), derivationPath: d.derivationPath, attempts: validBatch[i].attempts, ...(isMatch ? { matchedTarget: true } : {}) })
        maybeEmitSample(nowSample, currentCount, d.address, 'valid', d.phrase, endedWeakPhaseInStep && i === derivedList.length - 1)
      }
    }
  }
  const nowElapsed = Math.round(performance.now() - startTimeMs)
  if (foundTargetInStep || endedWeakPhaseInStep || pendingItems.length >= POST_CHUNK_SIZE) {
    const chunkToPost = foundTargetInStep || endedWeakPhaseInStep ? [...pendingItems] : pendingItems.slice(0, POST_CHUNK_SIZE)
    pendingItems = foundTargetInStep || endedWeakPhaseInStep ? [] : pendingItems.slice(POST_CHUNK_SIZE)
    emit({ type: 'progress', count: currentCount, totalAttempts, attemptsPerValid: getAttemptsPerValid(), elapsedMs: nowElapsed, items: chunkToPost, ...buildShardMeta() })
  }
  if (isRunning && expectedRunId === runId) loopTimer = setTimeout(() => { void runBatchStep(expectedRunId) }, activePauseMs)
}
globalThis.onmessage = (e: MessageEvent<BatchGeneratorCommand>): void => {
  const cmd = e.data
  if (cmd.type === 'set-show-seeds') { activeShowSeeds = Boolean(cmd.showSeeds); return }
  if (cmd.type === 'stop') { runId += 1; if (loopTimer) { clearTimeout(loopTimer); loopTimer = null } finishRun(startTimeMs ? Math.round(performance.now() - startTimeMs) : 0, 'stopped'); return }
  if (cmd.type === 'start') {
    runId += 1; const myRunId = runId; if (loopTimer) { clearTimeout(loopTimer); loopTimer = null }
    activeChainFamily = cmd.chainFamily ?? 'evm'; activeChainSlug = cmd.chainSlug; activeAddressType = cmd.addressType ?? 'p2wpkh'
    activeOrderingMode = cmd.orderingMode ?? 'random'; activeSecretType = activeOrderingMode !== 'random' ? 'seed' : (cmd.secretType ?? 'seed')
    activeWordCount = cmd.wordCount; activeRunMode = cmd.runMode
    activeTargetQuantity = Math.min(MAX_QUANTITY_CAP, Math.max(1, cmd.targetQuantity)); activeTargetDurationSeconds = Math.min(MAX_DURATION_SECONDS_CAP, Math.max(1, cmd.targetDurationSeconds))
    activePauseMs = cmd.throttle ? THROTTLE_PAUSE_MS[cmd.throttle] ?? 25 : 25; activeSourceMode = cmd.sourceMode ?? 'full-bip39'; activeCustomPool = cmd.customPool ?? []; activeAllowRepeats = cmd.allowRepeats ?? true
    activeTargetSet = new Set((cmd.targetAddresses ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean)); activeShowSeeds = Boolean(cmd.includeSeedsInSample)
    const rawFixed = cmd.fixedLastWord?.trim().toLowerCase() ?? ''
    if (activeOrderingMode === 'random' && activeSecretType === 'seed' && rawFixed) {
      if (!isValidBip39EnglishWord(rawFixed)) { emit({ type: 'error', message: 'Fixed last word is not in the BIP-39 English wordlist.' }); return }
      activeFixedLastWord = rawFixed
    } else activeFixedLastWord = ''
    if (activeOrderingMode === 'sequential' || activeOrderingMode === 'permuted') {
      activeShard = computeDateWorkerShard({ wordCount: activeWordCount, mode: activeOrderingMode, dateKey: cmd.dateKey, workerId: cmd.workerId ?? 0, workerCount: cmd.workerCount ?? 1 })
      activeShardWeakCount = activeOrderingMode === 'permuted' ? getKnownWeakCursors(activeWordCount).filter((c) => activeShard !== null && c >= activeShard.start && c < activeShard.end).length : 0
      const startVisit = parseNonNegativeBigInt(cmd.initialVisitIndex)
      activeVisitIndex = startVisit < activeShard.size ? startVisit : BigInt(0)
      const initMapped = shardVisitToCursor(activeShard, activeVisitIndex)
      activeCursor = initMapped.cursor; activePhase = initMapped.phase
    } else {
      activeShard = null; activeShardWeakCount = 0; activeVisitIndex = BigInt(0); activeCursor = BigInt(0); activePhase = 'main'
      if (!activeFixedLastWord && activeSecretType === 'seed' && activeSourceMode === 'custom-pool' && activeCustomPool.length < (activeAllowRepeats ? 12 : activeWordCount)) {
        emit({ type: 'error', message: `Custom pool requires at least ${activeAllowRepeats ? 12 : activeWordCount} distinct valid BIP-39 words.` }); return
      }
    }
    currentCount = 0; totalAttempts = 0; sinceLastValidAttempts = 0; lastSampleMs = 0; pendingItems = []
    startTimeMs = performance.now(); isRunning = true; void runBatchStep(myRunId)
  }
}

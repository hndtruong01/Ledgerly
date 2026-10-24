// lib/recovery-worker.ts — Resumable Web Worker for BIP-39 recovery and 3-second performance benchmarking
import { validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { buildPermutationStrides, computeOrderedPoolCombinations, unrankOrderedArrangement } from '@/lib/custom-pool'
import { DEFAULT_PATH_TEMPLATE } from '@/lib/derive'
import { BENCHMARK_DURATION_MS, matchTargetAcrossTemplates, runRecoveryBenchmarkSync } from '@/lib/recovery-benchmark'
import {
  filterWordlistByHint, MAX_RECOVERY_COMBINATIONS_CAP,
  type RecoveryCommand, type RecoveryFoundResult, type RecoveryProgressResult,
  type RecoveryStartCommand, type RecoveryWorkerEvent,
} from '@/lib/recovery-helpers'

export type { RecoveryCommand, RecoveryFoundResult, RecoveryProgressResult, RecoveryStartCommand, RecoveryWorkerEvent }

const CHUNK_SIZE = 1024
const PRESETS: Record<string, string> = {
  metamask: "m/44'/60'/0'/0/{i}",
  'ledger-live': "m/44'/60'/{i}'/0/0",
  legacy: "m/44'/60'/0'/{i}",
}

const resolveTemplate = (templateOrPreset?: string): string =>
  (templateOrPreset && PRESETS[templateOrPreset]) || templateOrPreset || DEFAULT_PATH_TEMPLATE

let isRunning = false
let isPaused = false
let loopTimer: ReturnType<typeof setTimeout> | null = null
let resumeStep: (() => void) | null = null
let accumulatedMs = 0
let lastResumeTimestamp = 0

const getElapsedMs = (): number =>
  accumulatedMs + (isRunning && !isPaused ? performance.now() - lastResumeTimestamp : 0)

const stopLoop = (): void => {
  isRunning = false; isPaused = false; resumeStep = null
  if (loopTimer !== null) clearTimeout(loopTimer)
  loopTimer = null
}

self.onmessage = (e: MessageEvent<RecoveryCommand>): void => {
  const cmd = e.data
  if (cmd.type === 'stop') return stopLoop()
  if (cmd.type === 'pause') {
    if (isRunning && !isPaused) {
      accumulatedMs = getElapsedMs(); isPaused = true
      if (loopTimer !== null) clearTimeout(loopTimer)
      loopTimer = null; resumeStep?.()
    }
    return
  }
  if (cmd.type === 'resume') {
    if (isRunning && isPaused && resumeStep) {
      isPaused = false; lastResumeTimestamp = performance.now()
      loopTimer = setTimeout(resumeStep, 0)
    }
    return
  }
  if (cmd.type === 'benchmark') {
    stopLoop()
    const templates = (cmd.pathTemplates.length > 0 ? cmd.pathTemplates : [DEFAULT_PATH_TEMPLATE]).map(resolveTemplate)
    const result = runRecoveryBenchmarkSync({
      wordCount: cmd.wordCount, pathTemplates: templates, indexFrom: cmd.indexFrom,
      indexTo: cmd.indexTo, passphrase: cmd.passphrase, durationMs: BENCHMARK_DURATION_MS,
    })
    self.postMessage({ type: 'benchmark-done', result })
    return
  }

  stopLoop()
  const {
    mode, knownWords, wordPool = [], targetWordCount = 12, targetAddress,
    pathTemplate, pathTemplates, indexFrom = 0, indexTo = mode === 'word-pool' ? 5 : 0,
    passphrase = '', wrongWordPosition = 0, hints = {},
  } = cmd

  const cleanTarget = targetAddress.trim().toLowerCase()
  if (!cleanTarget || !cleanTarget.startsWith('0x') || cleanTarget.length !== 42) {
    self.postMessage({ type: 'error', message: 'Target address must be a valid 42-character 0x EVM address.' })
    return
  }

  const baseWords = knownWords.map((w) => (w ?? '').trim().toLowerCase())
  const cleanPool = wordPool.map((w) => (w ?? '').trim().toLowerCase()).filter(Boolean)
  const missingIndices = baseWords.map((w, idx) => (!w || w === '?' ? idx : -1)).filter((i) => i !== -1)

  if (mode === 'word-pool') {
    if (cleanPool.length < 12 || cleanPool.length > 16) {
      self.postMessage({ type: 'error', message: 'Word pool mode requires between 12 and 16 known words.' })
      return
    }
  } else if (mode === 'missing' && missingIndices.length > 2) {
    self.postMessage({ type: 'error', message: 'Recovery supports at most 2 missing words.' })
    return
  } else if (mode !== 'missing' && missingIndices.length > 0) {
    self.postMessage({ type: 'error', message: 'Fill all word slots when using Wrong Word or Adjacent Swap mode.' })
    return
  }

  const effectiveTemplates = (pathTemplates && pathTemplates.length > 0 ? pathTemplates : [pathTemplate || DEFAULT_PATH_TEMPLATE]).map(resolveTemplate)
  const maxIdxCap = mode === 'word-pool' ? 5 : 20
  const clampedFrom = Math.max(0, Math.min(maxIdxCap, Math.floor(indexFrom)))
  const clampedTo = Math.max(clampedFrom, Math.min(maxIdxCap, Math.floor(indexTo)))
  const indexCount = clampedTo - clampedFrom + 1
  const cleanPassphrase = passphrase.normalize('NFKD')
  const pos = Math.max(0, Math.min(baseWords.length - 1, wrongWordPosition))

  const list0 = mode === 'missing' && missingIndices.length >= 1
    ? filterWordlistByHint(hints[missingIndices[0]])
    : mode === 'wrong-word' ? filterWordlistByHint(hints[pos]) : []
  const list1 = mode === 'missing' && missingIndices.length === 2 ? filterWordlistByHint(hints[missingIndices[1]]) : []

  const totalCandidates =
    mode === 'word-pool' ? computeOrderedPoolCombinations(cleanPool.length, targetWordCount)
    : mode === 'missing' ? (missingIndices.length === 0 ? 1 : missingIndices.length === 1 ? list0.length : list0.length * list1.length)
    : mode === 'wrong-word' ? list0.length : baseWords.length

  if (totalCandidates > MAX_RECOVERY_COMBINATIONS_CAP) {
    self.postMessage({ type: 'error', message: `Combination count (${totalCandidates.toExponential(2)}) exceeds the 10^11 limit.` })
    return
  }

  const expectedDerivations = Math.max(1, Math.round(totalCandidates / (targetWordCount === 24 ? 256 : 16))) * effectiveTemplates.length * indexCount
  const poolStrides = mode === 'word-pool' && targetWordCount <= cleanPool.length ? buildPermutationStrides(cleanPool.length, targetWordCount) : []

  isRunning = true; isPaused = false; accumulatedMs = 0; lastResumeTimestamp = performance.now()
  let cursor = 0; let validChecksums = 0; let derivationsExecuted = 0

  const emitProgress = (): void => {
    const elapsedMs = Math.max(1, Math.round(getElapsedMs()))
    const ratePerSec = Number(((cursor / elapsedMs) * 1000).toFixed(1))
    const derivationsPerSec = Number(((derivationsExecuted / elapsedMs) * 1000).toFixed(1))
    const checksumPassRatePercent = cursor > 0 ? Number(((validChecksums / cursor) * 100).toFixed(2)) : 0
    const etaSec = ratePerSec > 0 ? Math.max(0, totalCandidates - cursor) / ratePerSec : 0
    self.postMessage({
      type: 'progress', tested: cursor, total: totalCandidates, validChecksums, derivationsExecuted,
      expectedDerivations, elapsedMs, ratePerSec, derivationsPerSec, checksumPassRatePercent, etaSec, paused: isPaused,
    })
  }

  const stepChunk = (): void => {
    if (!isRunning) return
    if (isPaused) return emitProgress()

    const limit = Math.min(cursor + CHUNK_SIZE, totalCandidates)
    let workWords = [...baseWords]

    while (cursor < limit) {
      let recoveredWords: Array<{ index: number; word: string }> = []
      if (mode === 'word-pool') {
        workWords = unrankOrderedArrangement(cleanPool, targetWordCount, poolStrides, cursor)
        recoveredWords = workWords.map((word, index) => ({ index, word }))
      } else if (mode === 'missing') {
        if (missingIndices.length === 1) {
          const w0 = list0[cursor]; workWords[missingIndices[0]] = w0; recoveredWords = [{ index: missingIndices[0], word: w0 }]
        } else if (missingIndices.length === 2) {
          const w0 = list0[Math.floor(cursor / list1.length)], w1 = list1[cursor % list1.length]
          workWords[missingIndices[0]] = w0; workWords[missingIndices[1]] = w1
          recoveredWords = [{ index: missingIndices[0], word: w0 }, { index: missingIndices[1], word: w1 }]
        }
      } else if (mode === 'wrong-word') {
        workWords[pos] = list0[cursor]; recoveredWords = [{ index: pos, word: list0[cursor] }]
      } else {
        for (let k = 0; k < baseWords.length; k += 1) workWords[k] = baseWords[k]
        if (cursor > 0) {
          const s = cursor - 1; workWords[s] = baseWords[s + 1]; workWords[s + 1] = baseWords[s]
          recoveredWords = [{ index: s, word: workWords[s] }, { index: s + 1, word: workWords[s + 1] }]
        }
      }

      cursor += 1
      const candidate = workWords.join(' ')

      if (validateMnemonic(candidate, wordlist)) {
        validChecksums += 1
        try {
          const res = matchTargetAcrossTemplates({
            mnemonic: candidate, targetAddressLower: cleanTarget,
            pathTemplates: effectiveTemplates, indexFrom: clampedFrom, indexTo: clampedTo, passphrase: cleanPassphrase,
          })
          derivationsExecuted += res.derivationsRun
          if (res.matched) {
            self.postMessage({
              type: 'found', phrase: candidate, recoveredWords, address: res.matched.address,
              matchedPath: res.matched.path, matchedIndex: res.matched.index, tested: cursor,
              validChecksums, derivationsExecuted, elapsedMs: Math.max(1, Math.round(getElapsedMs())),
            })
            return stopLoop()
          }
        } catch {}
      }
    }

    emitProgress()
    if (cursor < totalCandidates) loopTimer = setTimeout(stepChunk, 0)
    else {
      self.postMessage({ type: 'finished', found: false, tested: cursor, validChecksums, derivationsExecuted, elapsedMs: Math.max(1, Math.round(getElapsedMs())) })
      stopLoop()
    }
  }

  resumeStep = stepChunk
  stepChunk()
}

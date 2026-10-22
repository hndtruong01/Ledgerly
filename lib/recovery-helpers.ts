// lib/recovery-helpers.ts — Pure BIP-39 recovery grid & word-pool validation, hint filtering, combination math, and 10^11 cap
import { ENGLISH_WORDLIST, suggestNearestWords, validate } from '@/lib/bip39'
import type { IndexedBip39Word } from '@/lib/bip39-wordlists'
import { computeOrderedPoolCombinations } from '@/lib/custom-pool'

export type RecoverySearchMode = 'missing' | 'wrong-word' | 'adjacent-swap' | 'word-pool'

export const MAX_RECOVERY_COMBINATIONS_CAP = 1e11

export interface RecoveryCellHint {
  prefix: string
  length: number | null
}

export interface RecoveryStartCommand {
  type: 'start'
  mode: RecoverySearchMode
  knownWords: string[]
  wordPool?: string[]
  targetWordCount?: 12 | 24
  targetAddress: string
  pathTemplate?: string
  indexFrom?: number
  indexTo?: number
  passphrase?: string
  wrongWordPosition?: number
  hints?: Record<number, RecoveryCellHint>
}

export type RecoveryCommand =
  | RecoveryStartCommand
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'stop' }

export interface RecoveryProgressResult {
  type: 'progress'
  tested: number
  total: number
  validChecksums: number
  elapsedMs: number
  ratePerSec: number
  etaSec: number
  paused: boolean
}

export interface RecoveryFoundResult {
  type: 'found'
  phrase: string
  recoveredWords: Array<{ index: number; word: string }>
  address: string
  matchedPath: string
  matchedIndex: number
  tested: number
  elapsedMs: number
}

export type RecoveryWorkerEvent =
  | RecoveryProgressResult
  | RecoveryFoundResult
  | { type: 'finished'; found: boolean; tested: number; elapsedMs: number }
  | { type: 'error'; message: string }

export type RecoveryChecksumState = 'valid' | 'invalid' | 'incomplete' | 'invalid-words'

export interface RecoveryGridMetrics {
  missingIndices: number[]
  missingCount: number
  invalidCells: Array<{ index: number; word: string }>
  checksumState: RecoveryChecksumState
  phraseCombinations: number
  indexCount: number
  totalCombinations: number
  estimatedValidChecksums: number
  estimatedSeconds: number
  formattedTimeEstimate: string
  exceedsMissingCap: boolean
  exceedsCombinationsCap: boolean
  poolWordCount: number
  isPoolCountValid: boolean
}

const VALID_WORD_SET = new Set<string>(ENGLISH_WORDLIST)
const DEFAULT_COMBINATIONS_PER_SEC = 28000

export const isCellMissing = (raw: string | undefined): boolean => {
  if (!raw) return true
  const trimmed = raw.trim()
  return trimmed === '' || trimmed === '?'
}

export const isValidBip39Word = (raw: string | undefined): boolean => {
  if (!raw) return false
  const clean = raw.trim().toLowerCase()
  return Boolean(clean && clean !== '?' && VALID_WORD_SET.has(clean))
}

export const getNearestBip39Suggestions = (raw: string, limit: number = 4): IndexedBip39Word[] => {
  const clean = raw.trim().toLowerCase()
  if (!clean || clean === '?' || VALID_WORD_SET.has(clean)) return []
  return suggestNearestWords(clean, 'english', limit)
}

export const filterWordlistByHint = (hint?: RecoveryCellHint): string[] => {
  if (!hint) return [...ENGLISH_WORDLIST]
  const cleanPrefix = hint.prefix.trim().toLowerCase()
  const targetLen = hint.length && hint.length > 0 ? hint.length : null
  if (!cleanPrefix && targetLen === null) return [...ENGLISH_WORDLIST]
  return ENGLISH_WORDLIST.filter((word) => {
    if (cleanPrefix && !word.startsWith(cleanPrefix)) return false
    if (targetLen !== null && word.length !== targetLen) return false
    return true
  })
}

export const formatDurationEstimate = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '< 0.1s'
  if (seconds < 1) return `${Math.max(0.1, seconds).toFixed(1)}s`
  if (seconds < 60) return `~${Math.ceil(seconds)}s`
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60)
    const secs = Math.round(seconds % 60)
    return secs > 0 ? `~${mins}m ${secs}s` : `~${mins}m`
  }
  if (seconds < 86400) return `~${(seconds / 3600).toFixed(1)} hrs`
  return `~${Math.round(seconds / 86400).toLocaleString()} days`
}

export const computeRecoveryMetrics = (params: {
  words: string[]
  poolWords?: string[]
  wordCount: 12 | 24
  hints: Record<number, RecoveryCellHint>
  mode: RecoverySearchMode
  wrongWordPosition: number
  indexFrom: number
  indexTo: number
  liveRatePerSec?: number
}): RecoveryGridMetrics => {
  const { words, poolWords = [], wordCount, hints, mode, wrongWordPosition, indexFrom, indexTo, liveRatePerSec } = params
  const activeWords = Array.from({ length: wordCount }, (_, i) => (words[i] ?? '').trim().toLowerCase())
  const missingIndices: number[] = []
  const invalidCells: Array<{ index: number; word: string }> = []

  if (mode === 'word-pool') {
    poolWords.forEach((w, idx) => {
      if (!VALID_WORD_SET.has(w)) invalidCells.push({ index: idx, word: w })
    })
  } else {
    activeWords.forEach((w, idx) => {
      if (isCellMissing(w)) missingIndices.push(idx)
      else if (!VALID_WORD_SET.has(w)) invalidCells.push({ index: idx, word: w })
    })
  }

  const missingCount = missingIndices.length
  const exceedsMissingCap = mode === 'missing' && missingCount > 2
  const poolWordCount = poolWords.length
  const isPoolCountValid = poolWordCount >= 12 && poolWordCount <= 16

  const checksumState: RecoveryChecksumState =
    invalidCells.length > 0
      ? 'invalid-words'
      : mode === 'word-pool'
        ? 'incomplete'
        : missingCount === 0
          ? validate(activeWords.join(' '), 'english')
            ? 'valid'
            : 'invalid'
          : 'incomplete'

  let phraseCombinations = 1
  if (mode === 'missing') {
    for (const idx of missingIndices) phraseCombinations *= filterWordlistByHint(hints[idx]).length
  } else if (mode === 'wrong-word') {
    const pos = Math.max(0, Math.min(wordCount - 1, wrongWordPosition))
    phraseCombinations = filterWordlistByHint(hints[pos]).length
  } else if (mode === 'word-pool') {
    phraseCombinations = isPoolCountValid ? computeOrderedPoolCombinations(poolWordCount, wordCount) : 0
  } else {
    phraseCombinations = wordCount
  }

  const clampedFrom = Math.max(0, Math.min(20, indexFrom))
  const clampedTo = Math.max(clampedFrom, Math.min(20, indexTo))
  const indexCount = clampedTo - clampedFrom + 1
  const totalCombinations = phraseCombinations * indexCount
  const exceedsCombinationsCap = phraseCombinations > MAX_RECOVERY_COMBINATIONS_CAP
  const estimatedValidChecksums = Math.max(1, Math.round(phraseCombinations / (wordCount === 24 ? 256 : 16)))
  const rate = liveRatePerSec && liveRatePerSec > 0 ? liveRatePerSec : DEFAULT_COMBINATIONS_PER_SEC
  const estimatedSeconds = phraseCombinations <= 1 ? 0.02 : phraseCombinations / rate

  return {
    missingIndices, missingCount, invalidCells, checksumState, phraseCombinations,
    indexCount, totalCombinations, estimatedValidChecksums, estimatedSeconds,
    formattedTimeEstimate: formatDurationEstimate(estimatedSeconds),
    exceedsMissingCap, exceedsCombinationsCap, poolWordCount, isPoolCountValid,
  }
}

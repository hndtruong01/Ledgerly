// lib/custom-pool.ts — Pure helpers for Custom Word Pool validation, entropy calculation, rejection sampling, and ordered permutation unranking
import { ENGLISH_WORDLIST, suggestNearestWords } from '@/lib/bip39'
import type { IndexedBip39Word } from '@/lib/bip39-wordlists'

export type WordPoolSourceMode = 'full-bip39' | 'custom-pool'

export interface ParsedPoolWord {
  position: number
  word: string
  isValid: boolean
  isDuplicate: boolean
  suggestions: IndexedBip39Word[]
}

export interface CustomPoolAnalysis {
  tokens: ParsedPoolWord[]
  validWords: string[]
  distinctValidWords: string[]
  unknownWords: ParsedPoolWord[]
  duplicateCount: number
}

const VALID_ENGLISH_SET = new Set<string>(ENGLISH_WORDLIST)

const randomUnbiasedIndex = (maxExclusive: number): number => {
  if (maxExclusive <= 1) return 0
  const maxUint32 = 0xffffffff
  const limit = maxUint32 - (maxUint32 % maxExclusive)
  const buf = new Uint32Array(1)
  while (true) {
    globalThis.crypto.getRandomValues(buf)
    if (buf[0] < limit) return buf[0] % maxExclusive
  }
}

export const tokenizePoolInput = (rawText: string): string[] =>
  rawText
    .toLowerCase()
    .split(/[\s,;|\n\r\t]+/)
    .map((w) => w.trim().replace(/^[^a-z]+|[^a-z]+$/g, ''))
    .filter(Boolean)

export const extractValidBip39WordsFromText = (rawText: string): string[] =>
  tokenizePoolInput(rawText).filter((w) => VALID_ENGLISH_SET.has(w))

export const analyzeCustomWordPool = (rawText: string): CustomPoolAnalysis => {
  const rawTokens = tokenizePoolInput(rawText)
  const seen = new Set<string>()
  const tokens: ParsedPoolWord[] = []
  const validWords: string[] = []
  const distinctValidWords: string[] = []
  const unknownWords: ParsedPoolWord[] = []
  let duplicateCount = 0

  rawTokens.forEach((word, idx) => {
    const isValid = VALID_ENGLISH_SET.has(word)
    const isDuplicate = seen.has(word)
    if (isDuplicate) duplicateCount += 1
    seen.add(word)

    const item: ParsedPoolWord = {
      position: idx + 1,
      word,
      isValid,
      isDuplicate,
      suggestions: isValid ? [] : suggestNearestWords(word, 'english', 5),
    }
    tokens.push(item)
    if (isValid) {
      validWords.push(word)
      if (!isDuplicate) distinctValidWords.push(word)
    } else {
      unknownWords.push(item)
    }
  })

  return {
    tokens,
    validWords,
    distinctValidWords,
    unknownWords,
    duplicateCount,
  }
}

export const computeCustomPoolEntropyBits = (
  distinctCount: number,
  wordCount: 12 | 24,
  allowRepeats: boolean
): number => {
  if (distinctCount <= 1) return 0
  const checksumBits = wordCount / 3
  if (allowRepeats) {
    const rawBits = wordCount * Math.log2(distinctCount)
    return Math.max(0, Number((rawBits - checksumBits).toFixed(1)))
  }
  if (distinctCount < wordCount) return 0
  let log2Permutations = 0
  for (let i = 0; i < wordCount; i += 1) {
    log2Permutations += Math.log2(distinctCount - i)
  }
  return Math.max(0, Number((log2Permutations - checksumBits).toFixed(1)))
}

export const samplePhraseFromCustomPool = (
  distinctPool: readonly string[],
  wordCount: 12 | 24,
  allowRepeats: boolean
): string => {
  if (allowRepeats) {
    const picked: string[] = new Array(wordCount)
    for (let i = 0; i < wordCount; i += 1) {
      picked[i] = distinctPool[randomUnbiasedIndex(distinctPool.length)]
    }
    return picked.join(' ')
  }
  const copy = [...distinctPool]
  const n = copy.length
  for (let i = 0; i < wordCount; i += 1) {
    const j = i + randomUnbiasedIndex(n - i)
    const tmp = copy[i]
    copy[i] = copy[j]
    copy[j] = tmp
  }
  return copy.slice(0, wordCount).join(' ')
}

export const computeOrderedPoolCombinations = (
  poolSize: number,
  wordCount: 12 | 24
): number => {
  if (poolSize < 12) return 0
  if (wordCount <= poolSize) {
    let total = 1
    for (let i = 0; i < wordCount; i += 1) {
      total *= poolSize - i
    }
    return total
  }
  return Math.pow(poolSize, wordCount)
}

export const buildPermutationStrides = (poolSize: number, wordCount: number): number[] => {
  const strides: number[] = new Array(wordCount).fill(1)
  for (let i = wordCount - 2; i >= 0; i -= 1) {
    strides[i] = strides[i + 1] * (poolSize - 1 - i)
  }
  return strides
}

export const unrankOrderedArrangement = (
  pool: readonly string[],
  wordCount: number,
  strides: readonly number[],
  rank: number
): string[] => {
  const n = pool.length
  if (wordCount <= n) {
    const avail = [...pool]
    const out: string[] = new Array(wordCount)
    let rem = rank
    for (let i = 0; i < wordCount; i += 1) {
      const stride = strides[i]
      const idx = Math.floor(rem / stride)
      rem %= stride
      out[i] = avail[idx]
      avail.splice(idx, 1)
    }
    return out
  }
  const out: string[] = new Array(wordCount)
  let rem = rank
  for (let i = wordCount - 1; i >= 0; i -= 1) {
    const idx = rem % n
    rem = Math.floor(rem / n)
    out[i] = pool[idx]
  }
  return out
}

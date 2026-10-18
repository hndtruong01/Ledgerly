// lib/bip39-inspector.ts — Detailed offline BIP-39 phrase inspector, edit-distance-1 suggestions, and final-word checksum solver

import { validateMnemonic } from '@scure/bip39'
import {
  type Bip39LanguageId,
  detectPhraseLanguage,
  format11BitBinary,
  getIndexedWordlist,
  getWordIndexMap,
  getWordlistByLanguage,
  type IndexedBip39Word,
} from '@/lib/bip39-wordlists'

export type PhraseChipStatus = 'valid' | 'duplicate' | 'unknown'

export interface PhraseWordChip {
  position: number
  word: string
  index: number | null
  binary11: string | null
  status: PhraseChipStatus
  suggestions: IndexedBip39Word[]
}

export interface DetailedPhraseInspection {
  normalizedPhrase: string
  detectedLanguage: Bip39LanguageId
  wordCount: number
  validWordCount: boolean
  entropyBits: number
  checksumBits: number
  checksumValid: boolean
  chips: PhraseWordChip[]
  unknownWords: PhraseWordChip[]
  duplicateCount: number
}

export interface FinalWordHelperResult {
  wordCount: number
  isSupportedPartialLength: boolean
  targetTotalWords: number | null
  detectedLanguage: Bip39LanguageId
  unknownWords: Array<{ position: number; word: string }>
  validLastWords: IndexedBip39Word[]
}

const VALID_MNEMONIC_LENGTHS = new Set<number>([12, 15, 18, 21, 24])
const VALID_PARTIAL_LENGTHS = new Set<number>([11, 14, 17, 20, 23])

export const isEditDistanceAtMostOne = (a: string, b: string): boolean => {
  if (a === b) return true
  const lenA = a.length
  const lenB = b.length
  if (Math.abs(lenA - lenB) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < lenA && j < lenB) {
    if (a[i] === b[j]) {
      i += 1
      j += 1
    } else {
      edits += 1
      if (edits > 1) return false
      if (lenA > lenB) i += 1
      else if (lenB > lenA) j += 1
      else {
        i += 1
        j += 1
      }
    }
  }
  return edits + (i < lenA || j < lenB ? 1 : 0) <= 1
}

export const suggestNearestWords = (
  word: string,
  lang: Bip39LanguageId,
  limit: number = 6
): IndexedBip39Word[] => {
  const clean = word.trim().toLowerCase()
  if (!clean) return []
  const indexed = getIndexedWordlist(lang)
  const results: IndexedBip39Word[] = []
  const seen = new Set<number>()
  const prefixSlice = clean.slice(0, Math.min(3, Math.max(2, clean.length)))

  for (const entry of indexed) {
    if (isEditDistanceAtMostOne(clean, entry.word)) {
      results.push(entry)
      seen.add(entry.index)
      if (results.length >= limit) return results
    }
  }
  for (const entry of indexed) {
    if (
      !seen.has(entry.index) &&
      (entry.word.startsWith(clean) || entry.word.startsWith(prefixSlice))
    ) {
      results.push(entry)
      seen.add(entry.index)
      if (results.length >= limit) break
    }
  }
  return results
}

export const inspectPhraseDetailed = (
  rawPhrase: string,
  fallbackLang: Bip39LanguageId = 'english'
): DetailedPhraseInspection => {
  const normalizedPhrase = rawPhrase
    .trim()
    .toLowerCase()
    .replace(/[\u3000\s]+/g, ' ')
  if (!normalizedPhrase) {
    return {
      normalizedPhrase: '',
      detectedLanguage: fallbackLang,
      wordCount: 0,
      validWordCount: false,
      entropyBits: 0,
      checksumBits: 0,
      checksumValid: false,
      chips: [],
      unknownWords: [],
      duplicateCount: 0,
    }
  }

  const { language: detectedLanguage } = detectPhraseLanguage(
    normalizedPhrase,
    fallbackLang
  )
  const wordMap = getWordIndexMap(detectedLanguage)
  const wordlist = getWordlistByLanguage(detectedLanguage) as string[]
  const words = normalizedPhrase.split(' ').filter(Boolean)
  const counts = new Map<string, number>()
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)

  const chips: PhraseWordChip[] = words.map((word, idx) => {
    const wordIndex = wordMap.get(word) ?? null
    const status: PhraseChipStatus =
      wordIndex === null
        ? 'unknown'
        : (counts.get(word) ?? 0) > 1
          ? 'duplicate'
          : 'valid'
    return {
      position: idx + 1,
      word,
      index: wordIndex,
      binary11: wordIndex !== null ? format11BitBinary(wordIndex) : null,
      status,
      suggestions:
        status === 'unknown'
          ? suggestNearestWords(word, detectedLanguage, 6)
          : [],
    }
  })

  const unknownWords = chips.filter((c) => c.status === 'unknown')
  const duplicateCount = chips.filter((c) => c.status === 'duplicate').length
  const wordCount = words.length
  const validWordCount = VALID_MNEMONIC_LENGTHS.has(wordCount)
  const checksumBits = validWordCount ? wordCount / 3 : 0
  const entropyBits = validWordCount ? wordCount * 11 - checksumBits : 0
  const checksumValid =
    validWordCount &&
    unknownWords.length === 0 &&
    validateMnemonic(words.join(' '), wordlist)

  return {
    normalizedPhrase: words.join(' '),
    detectedLanguage,
    wordCount,
    validWordCount,
    entropyBits,
    checksumBits,
    checksumValid,
    chips,
    unknownWords,
    duplicateCount,
  }
}

export const solveValidFinalWords = (
  rawPartialPhrase: string,
  fallbackLang: Bip39LanguageId = 'english'
): FinalWordHelperResult => {
  const normalized = rawPartialPhrase
    .trim()
    .toLowerCase()
    .replace(/[\u3000\s]+/g, ' ')
  if (!normalized) {
    return {
      wordCount: 0,
      isSupportedPartialLength: false,
      targetTotalWords: null,
      detectedLanguage: fallbackLang,
      unknownWords: [],
      validLastWords: [],
    }
  }
  const { language: detectedLanguage } = detectPhraseLanguage(
    normalized,
    fallbackLang
  )
  const words = normalized.split(' ').filter(Boolean)
  const wordCount = words.length
  const isSupportedPartialLength = VALID_PARTIAL_LENGTHS.has(wordCount)
  const wordMap = getWordIndexMap(detectedLanguage)
  const unknownWords = words
    .map((word, i) => ({ position: i + 1, word }))
    .filter((item) => !wordMap.has(item.word))

  if (!isSupportedPartialLength || unknownWords.length > 0) {
    return {
      wordCount,
      isSupportedPartialLength,
      targetTotalWords: isSupportedPartialLength ? wordCount + 1 : null,
      detectedLanguage,
      unknownWords,
      validLastWords: [],
    }
  }
  const wordlist = getWordlistByLanguage(detectedLanguage) as string[]
  const prefixPhrase = words.join(' ')
  const validLastWords = getIndexedWordlist(detectedLanguage).filter((c) =>
    validateMnemonic(`${prefixPhrase} ${c.word}`, wordlist)
  )
  return {
    wordCount,
    isSupportedPartialLength: true,
    targetTotalWords: wordCount + 1,
    detectedLanguage,
    unknownWords: [],
    validLastWords,
  }
}

export const pickRandomCandidateWord = (
  candidates: readonly IndexedBip39Word[]
): IndexedBip39Word | null => {
  if (candidates.length === 0) return null
  const buf = new Uint32Array(1)
  globalThis.crypto.getRandomValues(buf)
  return candidates[buf[0] % candidates.length]
}

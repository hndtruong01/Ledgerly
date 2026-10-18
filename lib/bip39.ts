// lib/bip39.ts — BIP-39 mnemonic generation, validation, 2048-word lookup, and offline phrase checker

import { generateMnemonic, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import {
  type Bip39LanguageId,
  getIndexedWordlist,
  type IndexedBip39Word,
} from '@/lib/bip39-wordlists'
import type { MnemonicWordCount } from '@/types/wallet'

export type { IndexedBip39Word, Bip39LanguageId }
export {
  BIP39_LANGUAGES,
  buildWordlistExportContent,
  detectPhraseLanguage,
  format11BitBinary,
  getIndexedWordlist,
  getLanguageOption,
  getWordlistByLanguage,
} from '@/lib/bip39-wordlists'
export {
  type DetailedPhraseInspection,
  type FinalWordHelperResult,
  inspectPhraseDetailed,
  pickRandomCandidateWord,
  type PhraseChipStatus,
  type PhraseWordChip,
  solveValidFinalWords,
  suggestNearestWords,
} from '@/lib/bip39-inspector'

export interface OfflinePhraseCheckResult {
  normalizedPhrase: string
  words: string[]
  wordCount: number
  unknownWords: Array<{ position: number; word: string }>
  validWordCount: boolean
  checksumValid: boolean
}

export const ENGLISH_WORDLIST: readonly string[] = wordlist

export const INDEXED_ENGLISH_WORDLIST: readonly IndexedBip39Word[] =
  getIndexedWordlist('english')

const WORD_SET = new Set<string>(wordlist)

export const normalizeMnemonic = (phrase: string): string => {
  return phrase
    .trim()
    .toLowerCase()
    .replace(/[\u3000\s]+/g, ' ')
}

export const generate = (wordCount: MnemonicWordCount = 12): string => {
  const strength: number = wordCount === 24 ? 256 : 128
  return generateMnemonic(wordlist, strength)
}

export const validate = (phrase: string): boolean => {
  const normalized: string = normalizeMnemonic(phrase)
  if (!normalized) {
    return false
  }
  return validateMnemonic(normalized, wordlist)
}

export const getWordCount = (phrase: string): number => {
  const normalized: string = normalizeMnemonic(phrase)
  if (!normalized) {
    return 0
  }
  return normalized.split(' ').length
}

export const getPrefixAutocomplete = (
  prefix: string,
  limit: number = 12,
  lang: Bip39LanguageId = 'english'
): IndexedBip39Word[] => {
  const clean: string = prefix.trim().toLowerCase()
  if (!clean) {
    return []
  }
  const matches: IndexedBip39Word[] = []
  for (const entry of getIndexedWordlist(lang)) {
    if (entry.word.startsWith(clean)) {
      matches.push(entry)
      if (matches.length >= limit) {
        break
      }
    }
  }
  return matches
}

export const checkPhraseOffline = (phrase: string): OfflinePhraseCheckResult => {
  const normalizedPhrase: string = normalizeMnemonic(phrase)
  if (!normalizedPhrase) {
    return {
      normalizedPhrase: '',
      words: [],
      wordCount: 0,
      unknownWords: [],
      validWordCount: false,
      checksumValid: false,
    }
  }

  const words: string[] = normalizedPhrase.split(' ')
  const unknownWords: Array<{ position: number; word: string }> = []

  words.forEach((word, idx) => {
    if (!WORD_SET.has(word)) {
      unknownWords.push({ position: idx + 1, word })
    }
  })

  const validLengths = new Set<number>([12, 15, 18, 21, 24])
  const validWordCount: boolean = validLengths.has(words.length)
  const checksumValid: boolean =
    unknownWords.length === 0 &&
    validWordCount &&
    validateMnemonic(normalizedPhrase, wordlist)

  return {
    normalizedPhrase,
    words,
    wordCount: words.length,
    unknownWords,
    validWordCount,
    checksumValid,
  }
}

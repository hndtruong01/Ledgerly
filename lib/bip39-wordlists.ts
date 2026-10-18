// lib/bip39-wordlists.ts — Multi-language @scure/bip39 wordlists, language auto-detection, and TXT/CSV export helpers

import { wordlist as czech } from '@scure/bip39/wordlists/czech.js'
import { wordlist as english } from '@scure/bip39/wordlists/english.js'
import { wordlist as french } from '@scure/bip39/wordlists/french.js'
import { wordlist as italian } from '@scure/bip39/wordlists/italian.js'
import { wordlist as japanese } from '@scure/bip39/wordlists/japanese.js'
import { wordlist as korean } from '@scure/bip39/wordlists/korean.js'
import { wordlist as portuguese } from '@scure/bip39/wordlists/portuguese.js'
import { wordlist as simplifiedChinese } from '@scure/bip39/wordlists/simplified-chinese.js'
import { wordlist as spanish } from '@scure/bip39/wordlists/spanish.js'
import { wordlist as traditionalChinese } from '@scure/bip39/wordlists/traditional-chinese.js'

export type Bip39LanguageId =
  | 'english'
  | 'spanish'
  | 'french'
  | 'italian'
  | 'portuguese'
  | 'czech'
  | 'japanese'
  | 'korean'
  | 'simplified-chinese'
  | 'traditional-chinese'

export interface IndexedBip39Word {
  index: number
  word: string
  prefix4: string
  binary11: string
  firstLetter: string
}

export interface Bip39LanguageOption {
  id: Bip39LanguageId
  label: string
  wordlist: readonly string[]
}

export const BIP39_LANGUAGES: readonly Bip39LanguageOption[] = [
  { id: 'english', label: 'English', wordlist: english },
  { id: 'spanish', label: 'Spanish', wordlist: spanish },
  { id: 'french', label: 'French', wordlist: french },
  { id: 'italian', label: 'Italian', wordlist: italian },
  { id: 'portuguese', label: 'Portuguese', wordlist: portuguese },
  { id: 'czech', label: 'Czech', wordlist: czech },
  { id: 'japanese', label: 'Japanese', wordlist: japanese },
  { id: 'korean', label: 'Korean', wordlist: korean },
  {
    id: 'simplified-chinese',
    label: 'Simplified Chinese',
    wordlist: simplifiedChinese,
  },
  {
    id: 'traditional-chinese',
    label: 'Traditional Chinese',
    wordlist: traditionalChinese,
  },
]

const indexedCache = new Map<Bip39LanguageId, readonly IndexedBip39Word[]>()
const wordToIndexCache = new Map<Bip39LanguageId, ReadonlyMap<string, number>>()

export const format11BitBinary = (index: number): string =>
  index.toString(2).padStart(11, '0')

export const getLanguageOption = (id: Bip39LanguageId): Bip39LanguageOption =>
  BIP39_LANGUAGES.find((lang) => lang.id === id) ?? BIP39_LANGUAGES[0]

export const getWordlistByLanguage = (
  id: Bip39LanguageId
): readonly string[] => getLanguageOption(id).wordlist

export const getIndexedWordlist = (
  id: Bip39LanguageId
): readonly IndexedBip39Word[] => {
  const cached = indexedCache.get(id)
  if (cached) {
    return cached
  }
  const list = getWordlistByLanguage(id).map((word, index) => ({
    index,
    word,
    prefix4: Array.from(word).slice(0, 4).join(''),
    binary11: format11BitBinary(index),
    firstLetter: Array.from(word)[0]?.toUpperCase() ?? '#',
  }))
  indexedCache.set(id, list)
  return list
}

export const getWordIndexMap = (
  id: Bip39LanguageId
): ReadonlyMap<string, number> => {
  const cached = wordToIndexCache.get(id)
  if (cached) {
    return cached
  }
  const map = new Map<string, number>()
  getWordlistByLanguage(id).forEach((w, idx) => {
    map.set(w, idx)
  })
  wordToIndexCache.set(id, map)
  return map
}

export const detectPhraseLanguage = (
  rawPhrase: string,
  fallback: Bip39LanguageId = 'english'
): { language: Bip39LanguageId; matchedCount: number; totalWords: number } => {
  const normalized = rawPhrase
    .trim()
    .toLowerCase()
    .replace(/[\u3000\s]+/g, ' ')
  if (!normalized) {
    return { language: fallback, matchedCount: 0, totalWords: 0 }
  }
  const words = normalized.split(' ').filter(Boolean)
  let bestLang: Bip39LanguageId = fallback
  let bestHits = -1

  for (const option of BIP39_LANGUAGES) {
    const map = getWordIndexMap(option.id)
    let hits = 0
    for (const w of words) {
      if (map.has(w)) {
        hits += 1
      }
    }
    if (hits > bestHits) {
      bestHits = hits
      bestLang = option.id
    }
  }

  return {
    language: bestHits > 0 ? bestLang : fallback,
    matchedCount: Math.max(0, bestHits),
    totalWords: words.length,
  }
}

export const buildWordlistExportContent = (
  entries: readonly IndexedBip39Word[],
  format: 'txt' | 'csv'
): string => {
  if (format === 'txt') {
    return entries.map((e) => e.word).join('\n')
  }
  const header = 'index,word,prefix4,binary11'
  const rows = entries.map(
    (e) => `${e.index},"${e.word}","${e.prefix4}",${e.binary11}`
  )
  return [header, ...rows].join('\n')
}

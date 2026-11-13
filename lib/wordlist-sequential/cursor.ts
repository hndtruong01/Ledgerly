// lib/wordlist-sequential/cursor.ts — BigInt mixed-radix BIP-39 cursor over N-1 words with SHA-256 checksum computation for the Nth word
import { sha256 } from '@noble/hashes/sha2'
import { wordlist as ENGLISH_BIP39_WORDS } from '@scure/bip39/wordlists/english.js'
import type { SequentialWordCount } from './types'

const ZERO = BigInt(0)
const BASE_2048 = BigInt(2048)
const EIGHT = BigInt(8)
const BYTE_MASK = BigInt(0xff)

const WORDLIST_SIZE = ENGLISH_BIP39_WORDS.length
const WORD_INDEX_MAP: ReadonlyMap<string, number> = new Map(
  ENGLISH_BIP39_WORDS.map((word, idx) => [word, idx]),
)

interface Bip39WidthSpec {
  prefixWords: number
  entropyBytes: number
  remainingEntropyBits: number
  checksumBits: number
}

const getWidthSpec = (wordCount: SequentialWordCount): Bip39WidthSpec => {
  if (wordCount === 24) {
    return { prefixWords: 23, entropyBytes: 32, remainingEntropyBits: 3, checksumBits: 8 }
  }
  return { prefixWords: 11, entropyBytes: 16, remainingEntropyBits: 7, checksumBits: 4 }
}

const TOTAL_12 = BASE_2048 ** BigInt(11)
const TOTAL_24 = BASE_2048 ** BigInt(23)

/**
 * Total reachable positions in the first (N - 1) word slots: 2048^(N - 1).
 */
export const total = (wordCount: SequentialWordCount = 12): bigint =>
  wordCount === 24 ? TOTAL_24 : TOTAL_12

/**
 * Computes the Nth BIP-39 word directly from the SHA-256 checksum of the entropy bytes.
 * Never enumerates or checks the last word by trial-and-error.
 */
export const computeChecksumWordFromIndices = (
  prefixIndices: readonly number[],
  wordCount: SequentialWordCount = 12,
  trailingEntropyBits = 0,
): string => {
  const spec = getWidthSpec(wordCount)
  if (prefixIndices.length !== spec.prefixWords) {
    throw new Error(`Expected ${spec.prefixWords} prefix word indices for ${wordCount}-word mnemonic`)
  }
  const remMask = (1 << spec.remainingEntropyBits) - 1
  const cleanTrailing = trailingEntropyBits & remMask
  let entropyBigInt = ZERO
  for (let i = 0; i < prefixIndices.length; i += 1) {
    const idx = prefixIndices[i]
    if (!Number.isInteger(idx) || idx < 0 || idx >= WORDLIST_SIZE) {
      throw new Error(`Word index out of range at position ${i + 1}`)
    }
    entropyBigInt = entropyBigInt * BASE_2048 + BigInt(idx)
  }
  entropyBigInt = (entropyBigInt << BigInt(spec.remainingEntropyBits)) | BigInt(cleanTrailing)

  const entropyBytes = new Uint8Array(spec.entropyBytes)
  for (let bytePos = spec.entropyBytes - 1; bytePos >= 0; bytePos -= 1) {
    entropyBytes[bytePos] = Number(entropyBigInt & BYTE_MASK)
    entropyBigInt >>= EIGHT
  }

  const hash = sha256(entropyBytes)
  const checksumMask = (1 << spec.checksumBits) - 1
  const checksumValue = (hash[0] >>> (8 - spec.checksumBits)) & checksumMask
  const finalWordIndex = (cleanTrailing << spec.checksumBits) | checksumValue
  return ENGLISH_BIP39_WORDS[finalWordIndex]
}

export const cursorToPrefixIndices = (
  cursor: bigint,
  wordCount: SequentialWordCount = 12,
): number[] => {
  const spaceTotal = total(wordCount)
  if (cursor < ZERO || cursor >= spaceTotal) {
    throw new RangeError(`Cursor out of range for ${wordCount}-word space`)
  }
  const { prefixWords } = getWidthSpec(wordCount)
  const indices = new Array<number>(prefixWords)
  let rem = cursor
  for (let pos = prefixWords - 1; pos >= 0; pos -= 1) {
    indices[pos] = Number(rem % BASE_2048)
    rem /= BASE_2048
  }
  return indices
}

/**
 * Decodes a BigInt cursor in [0, 2048^(N-1) - 1] into N BIP-39 words,
 * fixing the first N - 1 positions and computing word N from the BIP-39 checksum.
 */
export const cursorToWords = (
  cursor: bigint,
  wordCount: SequentialWordCount = 12,
): string[] => {
  const prefixIndices = cursorToPrefixIndices(cursor, wordCount)
  const lastWord = computeChecksumWordFromIndices(prefixIndices, wordCount, 0)
  const words = new Array<string>(wordCount)
  for (let i = 0; i < prefixIndices.length; i += 1) {
    words[i] = ENGLISH_BIP39_WORDS[prefixIndices[i]]
  }
  words[wordCount - 1] = lastWord
  return words
}

export const cursorToMnemonic = (
  cursor: bigint,
  wordCount: SequentialWordCount = 12,
): string => cursorToWords(cursor, wordCount).join(' ')

const normalizeWordsInput = (wordsOrPhrase: readonly string[] | string): string[] => {
  const raw = typeof wordsOrPhrase === 'string'
    ? wordsOrPhrase.normalize('NFKD').trim().toLowerCase().replace(/[\u3000\s]+/g, ' ').split(' ')
    : wordsOrPhrase.map((w) => w.normalize('NFKD').trim().toLowerCase())
  return raw.filter((w) => w.length > 0)
}

/**
 * Encodes an N-word BIP-39 mnemonic (N = 12 or 24) back into its first (N - 1) mixed-radix cursor.
 */
export const wordsToCursor = (wordsOrPhrase: readonly string[] | string): bigint => {
  const words = normalizeWordsInput(wordsOrPhrase)
  if (words.length !== 12 && words.length !== 24) {
    throw new Error(`Expected 12 or 24 words, received ${words.length}`)
  }
  const prefixLen = words.length - 1
  let acc = ZERO
  for (let i = 0; i < words.length; i += 1) {
    const idx = WORD_INDEX_MAP.get(words[i])
    if (idx === undefined) {
      throw new Error(`Unknown BIP-39 word at position ${i + 1}`)
    }
    if (i < prefixLen) {
      acc = acc * BASE_2048 + BigInt(idx)
    }
  }
  return acc
}

export const getEnglishWordIndex = (word: string): number | null => {
  const idx = WORD_INDEX_MAP.get(word.normalize('NFKD').trim().toLowerCase())
  return idx === undefined ? null : idx
}

export const formatBigIntCompact = (value: bigint): string => {
  const raw = value.toString()
  if (raw.length <= 12) return value.toLocaleString('en-US')
  const lead = raw.slice(0, 1)
  const frac = raw.slice(1, 3)
  return `${lead}.${frac}e+${raw.length - 1}`
}

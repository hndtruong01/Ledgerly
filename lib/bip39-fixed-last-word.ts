// lib/bip39-fixed-last-word.ts — Random-entropy BIP-39 generator with optional cosmetic fixed last word (checksum rejection sampling)

import { sha256 } from '@noble/hashes/sha2'
import { entropyToMnemonic, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { getWordIndexMap, normalizeMnemonic } from '@/lib/bip39'
import type { MnemonicWordCount } from '@/types/wallet'

export const DEFAULT_FIXED_LAST_WORD = 'abandon'
const DEFAULT_MAX_REJECTION_ATTEMPTS = 65536

export interface FixedLastWordGenerationResult {
  phrase: string
  attempts: number
}

export const resolveFixedLastWordIndex = (word: string): number => {
  const clean = word.trim().toLowerCase()
  if (!clean) return -1
  return getWordIndexMap('english').get(clean) ?? -1
}

export const isValidBip39EnglishWord = (word: string): boolean =>
  resolveFixedLastWordIndex(word) >= 0

export const getFixedLastWordRejectionRate = (wordCount: MnemonicWordCount): number =>
  wordCount === 24 ? 256 : 16

export const getFixedLastWordRejectionLabel = (wordCount: MnemonicWordCount): string =>
  wordCount === 24 ? '1-in-256' : '1-in-16'

export const computeFixedLastWordEntropyBits = (wordCount: MnemonicWordCount): number =>
  wordCount === 24 ? 245 : 117

export const generateFixedLastWordMnemonic = (params: {
  wordCount: MnemonicWordCount
  targetWord: string
  maxAttempts?: number
}): FixedLastWordGenerationResult | null => {
  const targetIndex = resolveFixedLastWordIndex(params.targetWord)
  if (targetIndex < 0) return null

  const is24 = params.wordCount === 24
  const entropy = new Uint8Array(is24 ? 32 : 16)
  const lastByteIndex = entropy.length - 1
  const entropyBitsOfLastWord = is24 ? (targetIndex >>> 8) & 0x07 : (targetIndex >>> 4) & 0x7f
  const targetChecksum = is24 ? targetIndex & 0xff : targetIndex & 0x0f
  const maxAttempts = Math.max(1, Math.floor(params.maxAttempts ?? DEFAULT_MAX_REJECTION_ATTEMPTS))
  const expectedWord = wordlist[targetIndex]

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    crypto.getRandomValues(entropy)
    entropy[lastByteIndex] = is24
      ? (entropy[lastByteIndex] & 0xf8) | entropyBitsOfLastWord
      : (entropy[lastByteIndex] & 0x80) | entropyBitsOfLastWord

    const digest = sha256(entropy)
    const checksum = is24 ? digest[0] : (digest[0] >>> 4)
    if (checksum !== targetChecksum) continue

    const phrase = normalizeMnemonic(entropyToMnemonic(entropy, wordlist))
    const words = phrase.split(' ')
    if (
      words.length === params.wordCount &&
      words[params.wordCount - 1] === expectedWord &&
      validateMnemonic(phrase, wordlist)
    ) {
      return { phrase, attempts: attempt }
    }
  }

  return null
}

export const drawFixedLastWordBatchStep = (params: {
  wordCount: MnemonicWordCount
  targetWord: string
  targetCount: number
  budget: number
}): { items: FixedLastWordGenerationResult[]; usedAttempts: number; hitBudget: boolean } => {
  const items: FixedLastWordGenerationResult[] = []
  let usedAttempts = 0
  let hitBudget = false

  while (items.length < params.targetCount && usedAttempts < params.budget) {
    const remainingBudget = Math.max(1, params.budget - usedAttempts)
    const hit = generateFixedLastWordMnemonic({
      wordCount: params.wordCount,
      targetWord: params.targetWord,
      maxAttempts: remainingBudget,
    })
    if (!hit) {
      usedAttempts += remainingBudget
      hitBudget = true
      break
    }
    usedAttempts += hit.attempts
    items.push(hit)
  }

  return { items, usedAttempts, hitBudget }
}

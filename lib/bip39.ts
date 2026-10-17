// lib/bip39.ts — BIP-39 mnemonic generation and validation using @scure/bip39

import { generateMnemonic, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import type { MnemonicWordCount } from '@/types/wallet'

export const normalizeMnemonic = (phrase: string): string => {
  return phrase
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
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

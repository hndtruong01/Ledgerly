// lib/wordlist-ticker.ts — Pure 24fps single-node text generators for the Wordlist Live Activity Log ticker (#index, 42-char address, secret)

import { ENGLISH_WORDLIST } from '@/lib/bip39'

export const WORDLIST_LOG_EFFECTS_STORAGE_KEY = 'ledgerly.wordlist.log_effects.v1'
export const WORDLIST_LOG_HISTORY_STORAGE_KEY = 'ledgerly.wordlist.log_show_history.v1'

export const MASKED_SEED_PLACEHOLDER = '•••• •••• •••• •••• •••• •••• •••• •••• •••• •••• •••• ••••'
export const IDLE_ADDRESS_PLACEHOLDER = '0x0000000000000000000000000000000000000000'
export const TICKER_FPS = 24
export const TICKER_FRAME_INTERVAL_MS = 1000 / TICKER_FPS
export const TICKER_SETTLE_DURATION_MS = 260
export const TICKER_HOLD_AFTER_SETTLE_MS = 400
export const TICKER_MAX_FRAME_MS = 20

const HEX_CHARS = '0123456789abcdef'
const MASKED_FILLER_CHARS = '•∗∙∶∷∼∽'

const randomHexChar = (): string => HEX_CHARS[Math.floor(Math.random() * 16)]
const randomWord = (): string => ENGLISH_WORDLIST[Math.floor(Math.random() * ENGLISH_WORDLIST.length)] ?? 'abandon'
const randomMaskToken = (): string => {
  let token = ''
  for (let i = 0; i < 4; i += 1) {
    token += MASKED_FILLER_CHARS[Math.floor(Math.random() * MASKED_FILLER_CHARS.length)]
  }
  return token
}

export const readStoredBooleanPref = (key: string, fallback: boolean): boolean => {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? fallback : raw === 'true'
  } catch {
    return fallback
  }
}

export const writeStoredBooleanPref = (key: string, value: boolean): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, String(value))
  } catch {}
}

export const buildTickerIndexText = (targetIndex: number | null, settleProgress: number | null): string => {
  const realText = targetIndex !== null ? `#${targetIndex}` : '#0000'
  if (settleProgress === null) return targetIndex !== null ? `#${targetIndex}` : '#—'
  if (settleProgress >= 1) return realText
  const digits = realText.slice(1)
  const settledCount = Math.floor(Math.max(0, settleProgress) * digits.length)
  let out = `#${digits.slice(0, settledCount)}`
  for (let i = settledCount; i < Math.max(4, digits.length); i += 1) {
    out += randomHexChar()
  }
  return out
}

export const buildTickerAddressText = (targetAddress: string | null, settleProgress: number | null): string => {
  const realAddr = targetAddress && targetAddress.length === 42 ? targetAddress : IDLE_ADDRESS_PLACEHOLDER
  if (settleProgress === null || settleProgress >= 1) return realAddr
  const body = realAddr.slice(2)
  const settledCount = Math.floor(Math.max(0, settleProgress) * body.length)
  let out = `0x${body.slice(0, settledCount)}`
  for (let i = settledCount; i < 40; i += 1) {
    out += randomHexChar()
  }
  return out
}

export const buildTickerSecretText = (
  unmaskedSecret: string | null,
  showSeeds: boolean,
  settleProgress: number | null
): string => {
  // Never touch or reveal real secret characters while masked
  if (!showSeeds || !unmaskedSecret) {
    if (settleProgress === null || settleProgress >= 1) {
      return MASKED_SEED_PLACEHOLDER
    }
    const settledSlots = Math.floor(Math.max(0, settleProgress) * 12)
    const tokens: string[] = []
    for (let i = 0; i < 12; i += 1) {
      tokens.push(i < settledSlots ? '••••' : randomMaskToken())
    }
    return tokens.join(' ')
  }

  const trimmed = unmaskedSecret.trim()
  if (settleProgress === null || settleProgress >= 1) {
    return trimmed
  }

  // Seed phrase: flicker each word slot through random BIP-39 wordlist words, settling left to right
  if (trimmed.includes(' ')) {
    const words = trimmed.split(/\s+/)
    const settledWords = Math.floor(Math.max(0, settleProgress) * words.length)
    const outWords: string[] = []
    for (let i = 0; i < words.length; i += 1) {
      outWords.push(i < settledWords ? words[i] : randomWord())
    }
    return outWords.join(' ')
  }

  // Raw hex private key: flicker each character slot through random hex, settling left to right
  const hasPrefix = trimmed.startsWith('0x')
  const rawHex = hasPrefix ? trimmed.slice(2) : trimmed
  const settledChars = Math.floor(Math.max(0, settleProgress) * rawHex.length)
  let outHex = rawHex.slice(0, settledChars)
  for (let i = settledChars; i < rawHex.length; i += 1) {
    outHex += randomHexChar()
  }
  return hasPrefix ? `0x${outHex}` : outHex
}

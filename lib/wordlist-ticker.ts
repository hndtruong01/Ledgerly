// lib/wordlist-ticker.ts — Pure 24fps single-node text generators for the Wordlist Live Activity Log ticker (#index, address decode, plain secret)

export const WORDLIST_LOG_EFFECTS_STORAGE_KEY = 'ledgerly.wordlist.log_effects.v1'
export const WORDLIST_LOG_HISTORY_STORAGE_KEY = 'ledgerly.wordlist.log_show_history.v1'
export const WORDLIST_SHOW_SEEDS_STORAGE_KEY = 'ledgerly.wordlist.show_seeds.v1'

export const STATIC_INDEX_PLACEHOLDER = '#—'
export const STATIC_ADDRESS_PLACEHOLDER = 'waiting for run'
export const STATIC_SECRET_PLACEHOLDER = '—'
export const MASKED_SEED_PLACEHOLDER = '•••• •••• •••• •••• •••• •••• •••• •••• •••• •••• •••• ••••'
export const IDLE_ADDRESS_PLACEHOLDER = STATIC_ADDRESS_PLACEHOLDER

export const TICKER_FPS = 24
export const TICKER_FRAME_INTERVAL_MS = 1000 / TICKER_FPS
export const TICKER_SETTLE_DURATION_MS = 260
export const TICKER_MAX_FRAME_MS = 20

const HEX_CHARS = '0123456789abcdef'
const randomHexChar = (): string => HEX_CHARS[Math.floor(Math.random() * 16)]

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

export const buildTickerIndexText = (
  targetIndex: number | null,
  isRunning: boolean
): string => {
  if (!isRunning || targetIndex === null) return STATIC_INDEX_PLACEHOLDER
  return `#${targetIndex}`
}

export const buildTickerAddressText = (
  targetAddress: string | null,
  settleProgress: number | null,
  isRunning = true,
  hasPreviousSample = false
): string => {
  if (!isRunning || !targetAddress) return STATIC_ADDRESS_PLACEHOLDER
  // Filler characters are ONLY used mid-transition between two real samples (0 <= settleProgress < 1)
  if (!hasPreviousSample || settleProgress === null || settleProgress >= 1 || settleProgress < 0) {
    return targetAddress
  }
  const has0x = targetAddress.startsWith('0x')
  const prefix = has0x ? '0x' : targetAddress.slice(0, 3)
  const body = targetAddress.slice(prefix.length)
  const settledCount = Math.floor(Math.max(0, settleProgress) * body.length)
  let out = `${prefix}${body.slice(0, settledCount)}`
  for (let i = settledCount; i < body.length; i += 1) {
    out += randomHexChar()
  }
  return out
}

export const buildTickerSecretText = (
  unmaskedSecret: string | null,
  showSeeds: boolean,
  isRunning = true,
  hasSample = false
): string => {
  if (!isRunning || !hasSample) return STATIC_SECRET_PLACEHOLDER
  if (!showSeeds) return MASKED_SEED_PLACEHOLDER
  const trimmed = unmaskedSecret?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : MASKED_SEED_PLACEHOLDER
}


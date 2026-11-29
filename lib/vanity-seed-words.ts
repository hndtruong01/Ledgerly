// lib/vanity-seed-words.ts — Shared BIP-39 12/24 word-count types, normalization, and entropy sizing helpers for Vanity seed mode
import type { MnemonicWordCount } from '@/types/wallet'

export type VanitySeedWordCount = MnemonicWordCount
export type VanityGenerationMode = 'raw-key' | 'seed-12'
export type VanitySeedScanModeOption = 'main' | 'fast' | 'wide'

export const VANITY_DEFAULT_SEED_WORD_COUNT: VanitySeedWordCount = 12
export const VANITY_SEED_WORD_COUNTS: readonly VanitySeedWordCount[] = [12, 24]

export const isVanitySeedWordCount = (v: unknown): v is VanitySeedWordCount =>
  v === 12 || v === 24

export const normalizeVanitySeedWordCount = (v: unknown): VanitySeedWordCount =>
  v === 24 || v === '24' ? 24 : 12

export const parseOptionalVanitySeedWordCount = (v: unknown): VanitySeedWordCount | undefined => {
  if (v === 12 || v === '12') return 12
  if (v === 24 || v === '24') return 24
  return undefined
}

export const parseOptionalGenerationMode = (v: unknown): VanityGenerationMode | undefined =>
  v === 'raw-key' || v === 'seed-12' ? v : undefined

export const parseOptionalSeedScanMode = (v: unknown): VanitySeedScanModeOption | undefined =>
  v === 'main' || v === 'fast' || v === 'wide' ? v : undefined

export const getEntropyBytesForWordCount = (wordCount: VanitySeedWordCount): 16 | 32 =>
  wordCount === 24 ? 32 : 16

export const inferSeedWordCountFromSecret = (secret: string): VanitySeedWordCount | undefined => {
  const trimmed = secret.trim()
  if (!trimmed) return undefined
  const count = trimmed.split(/\s+/).length
  if (count === 12 || count === 24) return count
  return undefined
}

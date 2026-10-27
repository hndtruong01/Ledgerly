// lib/guards/custom-pool-validator.ts — Custom pool entropy calculations, checksum rejection rates, and Recover slot hints solver
import { ENGLISH_WORDLIST } from '@/lib/bip39'

export interface CustomPoolMetrics {
  validCount: number
  uniqueCount: number
  effectiveEntropyBits12: number
  effectiveEntropyBits24: number
  checksumRejectionRate12: number // ~93.75%
  checksumRejectionRate24: number // ~99.61%
  avgAttemptsPerValidPhrase12: number // 16
  avgAttemptsPerValidPhrase24: number // 256
  isGenerationBlocked: boolean // blocked if effective entropy < 80 bits
  blockReason?: string
}

const BIP39_SET = new Set(ENGLISH_WORDLIST)

export const evaluateCustomPool = (rawWords: string[]): CustomPoolMetrics => {
  const cleaned = rawWords.map((w) => w.trim().toLowerCase()).filter(Boolean)
  const unique = Array.from(new Set(cleaned))
  const valid = unique.filter((w) => BIP39_SET.has(w))

  const S = valid.length
  // For 12 words: S^12 total configurations; 4 bits checksum filter -> S^12 / 16 valid phrases
  // Effective entropy = 12 * log2(S) - 4 bits
  const effective12 = S > 0 ? Math.max(0, 12 * Math.log2(S) - 4) : 0
  // For 24 words: S^24 total configurations; 8 bits checksum filter -> S^24 / 256 valid phrases
  // Effective entropy = 24 * log2(S) - 8 bits
  const effective24 = S > 0 ? Math.max(0, 24 * Math.log2(S) - 8) : 0

  const isBlocked = S < 12 || effective12 < 80
  let blockReason: string | undefined
  if (S < 12) {
    blockReason = `Custom pool has only ${S} distinct BIP-39 words (minimum 12 required).`
  } else if (effective12 < 80) {
    blockReason = `Effective entropy (${effective12.toFixed(1)} bits) is below the 80-bit generation security floor.`
  }

  return {
    validCount: valid.length,
    uniqueCount: unique.length,
    effectiveEntropyBits12: Number(effective12.toFixed(2)),
    effectiveEntropyBits24: Number(effective24.toFixed(2)),
    checksumRejectionRate12: 15 / 16, // 93.75%
    checksumRejectionRate24: 255 / 256, // 99.61%
    avgAttemptsPerValidPhrase12: 16,
    avgAttemptsPerValidPhrase24: 256,
    isGenerationBlocked: isBlocked,
    blockReason,
  }
}

export interface SlotHint {
  slotIndex: number // 0-indexed
  prefix?: string
  length?: number
  knownWord?: string
}

export interface RecoverSlotAnalysis {
  slotIndex: number
  candidatesCount: number
  zeroCandidateReason?: string
}

export interface RecoverCombinationsResult {
  slots: RecoverSlotAnalysis[]
  totalCombinations: number
  isBlocked: boolean // blocked if total > 10^11
  zeroCandidateSlotIndices: number[]
  blockReason?: string
}

const MAX_RECOVER_COMBINATIONS = 1e11 // 10^11

export const analyzeRecoverSlots = (
  wordCount: 12 | 24,
  hints: SlotHint[]
): RecoverCombinationsResult => {
  const hintsMap = new Map<number, SlotHint>()
  for (const h of hints) {
    hintsMap.set(h.slotIndex, h)
  }

  const slots: RecoverSlotAnalysis[] = []
  let totalCombos = 1
  const zeroSlots: number[] = []

  for (let i = 0; i < wordCount; i++) {
    const hint = hintsMap.get(i)
    let candidates = Array.from(ENGLISH_WORDLIST)

    if (hint?.knownWord) {
      const kw = hint.knownWord.trim().toLowerCase()
      candidates = BIP39_SET.has(kw) ? [kw] : []
    } else {
      if (hint?.prefix) {
        const p = hint.prefix.trim().toLowerCase()
        candidates = candidates.filter((w) => w.startsWith(p))
      }
      if (hint?.length && hint.length > 0) {
        candidates = candidates.filter((w) => w.length === hint.length)
      }
    }

    const count = candidates.length
    let zeroReason: string | undefined
    if (count === 0) {
      zeroSlots.push(i + 1)
      if (hint?.knownWord) {
        zeroReason = `Word "${hint.knownWord}" is not in BIP-39 wordlist.`
      } else {
        zeroReason = `No BIP-39 words match prefix "${hint?.prefix || ''}" and length ${hint?.length || 'any'}.`
      }
    }

    slots.push({
      slotIndex: i + 1,
      candidatesCount: count,
      zeroCandidateReason: zeroReason,
    })

    totalCombos *= count
  }

  const isBlocked = totalCombos > MAX_RECOVER_COMBINATIONS || zeroSlots.length > 0
  let blockReason: string | undefined
  if (zeroSlots.length > 0) {
    blockReason = `Slot(s) ${zeroSlots.join(', ')} have 0 matching words. Please adjust hints.`
  } else if (totalCombos > MAX_RECOVER_COMBINATIONS) {
    blockReason = `Total combinations (${totalCombos.toExponential(2)}) exceed the 10^11 feasibility threshold. Please add letter or length hints to reduce search space.`
  }

  return {
    slots,
    totalCombinations: totalCombos,
    isBlocked,
    zeroCandidateSlotIndices: zeroSlots,
    blockReason,
  }
}

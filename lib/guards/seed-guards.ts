// lib/guards/seed-guards.ts — Seed phrase guards: index runs, repeated half blocks, duplicate words, Tier 1 RNG faults, and Tier 2/3 checks
import { isPublicBlockedMnemonic } from '@/lib/guards/blocklist'
import { checkRawEntropyTier1, checkSeedStructureTier1 } from '@/lib/guards/entropy-tier1'
import type { EntropyGuardResult, GuardMetrics, GuardOptions } from '@/lib/guards/types'
import { computeEntropyLossBits } from '@/lib/guards/types'

export const validateSeedPhrase = (
  words: string[],
  wordIndexes: number[],
  rawEntropyBytes?: Uint8Array | null,
  derivedAddress?: string | null,
  options?: GuardOptions
): EntropyGuardResult => {
  const allowRepeatedWords = options?.allowRepeatedWords ?? false
  const len = words.length

  // 1. Tier 1 raw entropy check (if raw bytes provided)
  if (rawEntropyBytes) {
    const rawCheck = checkRawEntropyTier1(rawEntropyBytes)
    if (!rawCheck.accepted) return rawCheck
  }

  // 2. Tier 1 seed phrase structural checks (indices < 80, same first letter, mirror)
  if (wordIndexes.length >= 12) {
    const structCheck = checkSeedStructureTier1(wordIndexes, words)
    if (!structCheck.accepted) return structCheck
  }

  // 3. Reject all words identical (e.g. abandon abandon ... abandon)
  const firstWord = words[0]
  if (firstWord && words.every((w) => w === firstWord)) {
    return {
      accepted: false,
      reason: 'all_words_identical',
      message: `All ${len} words are identical ('${firstWord}')`,
      isRngFault: true,
      tier: 1,
    }
  }

  // 4. Strictly ascending index runs (e.g. idx[i] === idx[i-1] + 1)
  if (wordIndexes.length >= 12) {
    let isAscending = true
    let isDescending = true
    for (let i = 1; i < wordIndexes.length; i++) {
      if (wordIndexes[i] !== wordIndexes[i - 1] + 1) isAscending = false
      if (wordIndexes[i] !== wordIndexes[i - 1] - 1) isDescending = false
    }
    if (isAscending) {
      return { accepted: false, reason: 'ascending_index_run', message: 'Word indices are strictly ascending', isRngFault: true, tier: 1 }
    }
    if (isDescending) {
      return { accepted: false, reason: 'descending_index_run', message: 'Word indices are strictly descending', isRngFault: true, tier: 1 }
    }
  }

  // 5. Repeated half blocks (words.slice(0, len/2) === words.slice(len/2))
  if (len >= 12 && len % 2 === 0) {
    const half = len / 2
    const firstHalf = words.slice(0, half).join(' ')
    const secondHalf = words.slice(half).join(' ')
    if (firstHalf === secondHalf) {
      return { accepted: false, reason: 'repeated_half_blocks', message: 'First half of mnemonic equals second half', tier: 1 }
    }
  }

  // 6. Optional "no repeated words" (default ON / allowRepeatedWords = false)
  if (!allowRepeatedWords) {
    const uniqueCount = new Set(words).size
    if (uniqueCount < len) {
      return {
        accepted: false,
        reason: 'repeated_words',
        message: `Phrase contains duplicate words (${uniqueCount}/${len} unique)`,
        tier: 1,
      }
    }
  }

  // 7. Tier 2 public blocklist check
  const phraseString = words.join(' ')
  if (isPublicBlockedMnemonic(phraseString)) {
    return { accepted: false, reason: 'public_blocklist_match', message: 'Matches public test mnemonic', tier: 2 }
  }

  // 8. Tier 3 duplicate address check (within session & saved wallets)
  if (derivedAddress) {
    const cleanAddr = derivedAddress.toLowerCase()
    if (options?.sessionAddresses?.has(cleanAddr) || options?.savedAddresses?.has(cleanAddr)) {
      return { accepted: false, reason: 'duplicate_address', message: 'Address already exists in session or saved vault', tier: 3 }
    }
  }

  return { accepted: true }
}

export const updateGuardMetrics = (
  prev: GuardMetrics,
  result: EntropyGuardResult
): GuardMetrics => {
  const generated = prev.generated + 1
  const rejected = prev.rejected + (result.accepted ? 0 : 1)
  const accepted = prev.accepted + (result.accepted ? 1 : 0)
  const acceptRate = generated > 0 ? accepted / generated : 1.0
  const entropyLossBits = computeEntropyLossBits(acceptRate)
  const counts = { ...prev.rejectionCounts }

  if (!result.accepted && result.reason) {
    counts[result.reason] = (counts[result.reason] ?? 0) + 1
  }

  return {
    generated,
    rejected,
    accepted,
    acceptRate,
    entropyLossBits,
    rejectionCounts: counts,
    lastRngFault: result.isRngFault ? (result.message ?? result.reason ?? 'RNG fault') : prev.lastRngFault,
  }
}

// lib/guards/entropy-tier1.ts — Tier 1 RNG fault detectors on raw entropy bytes, scalars, and phrase structures
import type { EntropyGuardResult } from '@/lib/guards/types'

const countBits = (bytes: Uint8Array): number => {
  let count = 0
  for (let i = 0; i < bytes.length; i++) {
    let b = bytes[i]
    while (b > 0) {
      count += b & 1
      b >>= 1
    }
  }
  return count
}

const longestBitRun = (bytes: Uint8Array): number => {
  let maxRun = 0
  let currentRun = 0
  let lastBit: number | null = null

  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]
    for (let bitIdx = 7; bitIdx >= 0; bitIdx--) {
      const bit = (byte >> bitIdx) & 1
      if (bit === lastBit) {
        currentRun++
      } else {
        lastBit = bit
        currentRun = 1
      }
      if (currentRun > maxRun) {
        maxRun = currentRun
      }
    }
  }
  return maxRun
}

export const checkRawEntropyTier1 = (entropyBytes: Uint8Array): EntropyGuardResult => {
  const len = entropyBytes.length
  if (len < 16) {
    return { accepted: false, reason: 'rng_fault_low_entropy', message: 'Entropy buffer too short (<128 bits)', isRngFault: true, tier: 1 }
  }

  // 1. All zero or all 0xFF
  let allZero = true
  let allFF = true
  const firstByte = entropyBytes[0]
  let allSame = true

  for (let i = 0; i < len; i++) {
    const b = entropyBytes[i]
    if (b !== 0) allZero = false
    if (b !== 0xff) allFF = false
    if (b !== firstByte) allSame = false
  }

  if (allZero) {
    return { accepted: false, reason: 'rng_fault_constant', message: 'All entropy bytes are zero (0x00)', isRngFault: true, tier: 1 }
  }
  if (allFF) {
    return { accepted: false, reason: 'rng_fault_constant', message: 'All entropy bytes are 0xFF', isRngFault: true, tier: 1 }
  }
  if (allSame) {
    return { accepted: false, reason: 'rng_fault_constant', message: `All entropy bytes are repeated constant byte (0x${firstByte.toString(16).padStart(2, '0')})`, isRngFault: true, tier: 1 }
  }

  // 2. Sequential bytes (ascending or descending mod 256)
  let isAscending = true
  let isDescending = true
  for (let i = 1; i < len; i++) {
    if (entropyBytes[i] !== (entropyBytes[i - 1] + 1) % 256) isAscending = false
    if (entropyBytes[i] !== (entropyBytes[i - 1] - 1 + 256) % 256) isDescending = false
  }
  if (isAscending || isDescending) {
    return { accepted: false, reason: 'rng_fault_sequential', message: 'Entropy bytes are strictly sequential (counter pattern)', isRngFault: true, tier: 1 }
  }

  // 3. Popcount outside mean +- 6 standard deviations
  // Total bits N = len * 8. For fair coin, mean = N / 2, variance = N / 4, stddev = sqrt(N) / 2
  const totalBits = len * 8
  const mean = totalBits / 2
  const stddev = Math.sqrt(totalBits) / 2
  const popcount = countBits(entropyBytes)
  const zScore = Math.abs(popcount - mean) / stddev

  if (zScore > 6.0) {
    return { accepted: false, reason: 'rng_fault_popcount', message: `Popcount extreme skew (${popcount}/${totalBits} bits set, z=${zScore.toFixed(2)} > 6.0)`, isRngFault: true, tier: 1 }
  }

  // 4. Run of equal bits >= 48
  const maxRun = longestBitRun(entropyBytes)
  if (maxRun >= 48) {
    return { accepted: false, reason: 'rng_fault_bit_run', message: `Extreme run of ${maxRun} consecutive identical bits (>= 48)`, isRngFault: true, tier: 1 }
  }

  return { accepted: true }
}

export const checkSeedStructureTier1 = (wordIndexes: number[], words: string[]): EntropyGuardResult => {
  const len = wordIndexes.length
  if (len < 12) return { accepted: true }

  // 1. Every word index under 80
  const allUnder80 = wordIndexes.every((idx) => idx < 80)
  if (allUnder80) {
    return { accepted: false, reason: 'rng_fault_low_entropy', message: 'All BIP-39 word indices are under 80 (biased low range)', isRngFault: true, tier: 1 }
  }

  // 2. All words have the exact same first letter
  const firstLetter = words[0]?.[0]
  if (firstLetter && words.every((w) => w.startsWith(firstLetter))) {
    return { accepted: false, reason: 'rng_fault_low_entropy', message: `All ${len} words start with the same letter ('${firstLetter}')`, isRngFault: true, tier: 1 }
  }

  // 3. Mirror pattern (words[i] === words[len - 1 - i])
  let isMirror = true
  for (let i = 0; i < Math.floor(len / 2); i++) {
    if (words[i] !== words[len - 1 - i]) {
      isMirror = false
      break
    }
  }
  if (isMirror) {
    return { accepted: false, reason: 'rng_fault_low_entropy', message: 'Mnemonic shows palindromic mirror pattern', isRngFault: true, tier: 1 }
  }

  return { accepted: true }
}

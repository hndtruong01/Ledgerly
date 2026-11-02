// lib/wallet-analytics-checksum.ts — EIP-55 checksum-uniform letter detection, probability math (2 * (1/2)^k), and uniform-checksum hex word detection
import { keccak_256 } from '@noble/hashes/sha3'
import {
  computeRealTraitProbabilityOneIn,
  formatOneInProbabilityReadout,
} from '@/lib/wallet-analytics-descriptive'
import {
  CURATED_HEX_WORDS,
  type WalletSpecialTrait,
} from '@/lib/wallet-analytics-types'

const ASCII_ENCODER = new TextEncoder()

export const computeEip55ChecksumBody = (normalizedBody: string): string => {
  const clean = normalizedBody.trim().replace(/^0x/i, '').toLowerCase()
  if (!/^[0-9a-f]{40}$/.test(clean)) return clean
  const hashBytes = keccak_256(ASCII_ENCODER.encode(clean))
  let out = ''
  for (let i = 0; i < 40; i += 1) {
    const ch = clean[i]
    if (ch >= 'a' && ch <= 'f') {
      const byteVal = hashBytes[i >> 1] ?? 0
      const nibble = (i & 1) === 0 ? (byteVal >> 4) & 0x0f : byteVal & 0x0f
      out += nibble >= 8 ? ch.toUpperCase() : ch
    } else {
      out += ch
    }
  }
  return out
}

export const computeChecksumUniformProbability = (
  letterCount: number
): { probability: number; oneIn: number } => {
  const k = Math.max(0, Math.floor(letterCount))
  if (k <= 1) {
    return { probability: 1, oneIn: 1 }
  }
  const probability = 2 * Math.pow(0.5, k)
  const oneIn = Math.max(1, Math.round(1 / probability))
  return { probability, oneIn }
}

export interface Eip55UniformityAnalysis {
  eip55Body: string
  letterCount: number
  uppercaseCount: number
  lowercaseCount: number
  isUniform: boolean
  uniformCase: 'upper' | 'lower' | 'mixed' | 'none'
  probability: number
  oneIn: number
}

export const analyzeEip55ChecksumUniformity = (normalizedBody: string): Eip55UniformityAnalysis => {
  const clean = normalizedBody.trim().replace(/^0x/i, '').toLowerCase()
  const eip55Body = computeEip55ChecksumBody(clean)
  let uppercaseCount = 0
  let lowercaseCount = 0

  for (let i = 0; i < eip55Body.length; i += 1) {
    const ch = eip55Body[i]
    if (ch >= 'A' && ch <= 'F') uppercaseCount += 1
    else if (ch >= 'a' && ch <= 'f') lowercaseCount += 1
  }

  const letterCount = uppercaseCount + lowercaseCount
  const isAllUpper = letterCount >= 2 && uppercaseCount === letterCount && lowercaseCount === 0
  const isAllLower = letterCount >= 2 && lowercaseCount === letterCount && uppercaseCount === 0
  const isUniform = isAllUpper || isAllLower
  const uniformCase: 'upper' | 'lower' | 'mixed' | 'none' =
    letterCount === 0 ? 'none' : isAllUpper ? 'upper' : isAllLower ? 'lower' : 'mixed'

  const { probability, oneIn } = computeChecksumUniformProbability(letterCount)
  return {
    eip55Body,
    letterCount,
    uppercaseCount,
    lowercaseCount,
    isUniform,
    uniformCase,
    probability,
    oneIn,
  }
}

export const countHexLetters = (text: string): number => {
  let count = 0
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i].toLowerCase()
    if (ch >= 'a' && ch <= 'f') count += 1
  }
  return count
}

export const computeWordUniformChecksumProbability = (
  wordLen: number,
  wordLetterCount: number,
  bodyLen: number = 40
): { wordOneIn: number; caseOneIn: number; combinedOneIn: number; combinedProbability: number } => {
  const wordOneIn = computeRealTraitProbabilityOneIn('leet_word', wordLen, bodyLen)
  const { probability: caseProb, oneIn: caseOneIn } = computeChecksumUniformProbability(wordLetterCount)
  const combinedProbability = (1 / Math.max(1, wordOneIn)) * caseProb
  const combinedOneIn = Math.max(1, Math.round(wordOneIn * caseOneIn))
  return { wordOneIn, caseOneIn, combinedOneIn, combinedProbability }
}

export const detectChecksumTraits = (normalizedBody: string): WalletSpecialTrait[] => {
  const clean = normalizedBody.trim().replace(/^0x/i, '').toLowerCase()
  if (clean.length !== 40 || !/^[0-9a-f]{40}$/.test(clean)) return []

  const traits: WalletSpecialTrait[] = []
  const analysis = analyzeEip55ChecksumUniformity(clean)
  const { eip55Body, letterCount, isUniform, uniformCase, oneIn } = analysis

  if (isUniform && letterCount >= 2) {
    const caseLabel = uniformCase === 'upper' ? 'ALL UPPERCASE' : 'all lowercase'
    const rarityPoints = Math.min(48, Math.max(16, Math.round(Math.log2(oneIn) * 3.5)))
    traits.push({
      id: `checksum-uniform-${uniformCase}-${letterCount}`,
      kind: 'checksum_uniform',
      label: `Checksum-Uniform Letters (${letterCount} ${caseLabel})`,
      matchedText: eip55Body,
      startIndex: 0,
      endIndex: 40,
      rarityPoints,
      probabilityOneIn: oneIn,
      probabilityReadout: formatOneInProbabilityReadout(oneIn),
      description: `All ${letterCount} EIP-55 checksummed a–f letters are ${caseLabel} (probability 2 × (1/2)^${letterCount} = 1 in ${oneIn.toLocaleString('en-US')}) — property of the EIP-55 checksum hash itself, observed only after generation and never targeted by Vanity search`,
    })
  }

  for (const entry of CURATED_HEX_WORDS) {
    const pos = clean.indexOf(entry.word)
    if (pos === -1) continue
    const wordLen = entry.word.length
    const casedSlice = eip55Body.slice(pos, pos + wordLen)
    let upperInWord = 0
    let lowerInWord = 0
    for (let i = 0; i < casedSlice.length; i += 1) {
      const ch = casedSlice[i]
      if (ch >= 'A' && ch <= 'F') upperInWord += 1
      else if (ch >= 'a' && ch <= 'f') lowerInWord += 1
    }
    const wordLetters = upperInWord + lowerInWord
    const wordUniform =
      wordLetters >= 2 && (upperInWord === wordLetters || lowerInWord === wordLetters)

    if (wordUniform) {
      const alreadySubsumed = traits.some(
        (t) =>
          t.kind === 'leet_word_uniform_checksum' &&
          pos >= t.startIndex &&
          pos + wordLen <= t.endIndex
      )
      if (!alreadySubsumed) {
        const { caseOneIn, combinedOneIn } = computeWordUniformChecksumProbability(
          wordLen,
          wordLetters,
          40
        )
        const wordCaseDesc = upperInWord === wordLetters ? 'UPPERCASE' : 'lowercase'
        traits.push({
          id: `word-uniform-checksum-${entry.word}-${pos}`,
          kind: 'leet_word_uniform_checksum',
          label: `Uniform-Checksum Word '${casedSlice}'`,
          matchedText: casedSlice,
          startIndex: pos,
          endIndex: pos + wordLen,
          rarityPoints: Math.min(55, entry.points + Math.round(Math.log2(caseOneIn) * 4)),
          probabilityOneIn: combinedOneIn,
          probabilityReadout: formatOneInProbabilityReadout(combinedOneIn),
          description: `${entry.meaning} rendered in uniform ${wordCaseDesc} EIP-55 case ('${casedSlice}') at pos ${pos}..${pos + wordLen - 1} — extra-rare alignment of word presence and independent 1-in-${caseOneIn} EIP-55 checksum case`,
        })
      }
    }
  }

  return traits
}

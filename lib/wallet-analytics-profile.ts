// lib/wallet-analytics-profile.ts — Profile builder, logarithmic rarity Specialness Score, and character distribution metrics
import { computeEip55ChecksumBody } from '@/lib/wallet-analytics-checksum'
import {
  formatOneInProbabilityReadout,
  resolveWalletFundingState,
} from '@/lib/wallet-analytics-descriptive'
import {
  computeShannonEntropy,
  detectSpecialTraits,
  normalizeAddressParts,
} from '@/lib/wallet-analytics-traits'
import {
  HEX_ALPHABET,
  type AnalyzableWalletInput,
  type WalletAddressProfile,
} from '@/lib/wallet-analytics-types'

export const buildWalletAddressProfile = (input: AnalyzableWalletInput): WalletAddressProfile => {
  const { prefix, rawBody: initialRawBody, normalizedBody, isEvmHex } = normalizeAddressParts(
    input.address,
    input.chainFamily
  )
  const rawBody =
    isEvmHex && normalizedBody.length === 40
      ? computeEip55ChecksumBody(normalizedBody)
      : initialRawBody

  const charLength = normalizedBody.length
  let digitCount = 0
  let letterCount = 0
  let uppercaseCount = 0
  let lowercaseCount = 0
  const charCounts = new Map<string, number>()

  for (let i = 0; i < charLength; i += 1) {
    const ch = normalizedBody[i]
    const rawCh = rawBody[i] ?? ch
    if (ch >= '0' && ch <= '9') digitCount += 1
    else letterCount += 1
    if (rawCh >= 'A' && rawCh <= 'Z') uppercaseCount += 1
    else if (rawCh >= 'a' && rawCh <= 'z') lowercaseCount += 1
    charCounts.set(ch, (charCounts.get(ch) ?? 0) + 1)
  }

  const digitRatio = charLength > 0 ? digitCount / charLength : 0
  let leadingZeroNibbles = 0
  while (leadingZeroNibbles < charLength && normalizedBody[leadingZeroNibbles] === '0') {
    leadingZeroNibbles += 1
  }
  const leadingZeroBytes = Math.floor(leadingZeroNibbles / 2)

  let calldataZeroBytes = 0
  if (isEvmHex) {
    for (let i = 0; i < 40; i += 2) {
      if (normalizedBody[i] === '0' && normalizedBody[i + 1] === '0') calldataZeroBytes += 1
    }
  }

  let mostFrequentChar = { char: normalizedBody[0] ?? '0', count: 0 }
  for (const [ch, count] of charCounts.entries()) {
    if (count > mostFrequentChar.count) mostFrequentChar = { char: ch, count }
  }

  const charBreakdown = Array.from(charCounts.entries())
    .map(([char, count]) => ({ char, count }))
    .sort((a, b) => b.count - a.count || a.char.localeCompare(b.char))

  const missingHexChars = isEvmHex ? HEX_ALPHABET.filter((ch) => !charCounts.has(ch)) : []
  const shannonEntropy = computeShannonEntropy(normalizedBody)
  const traits = detectSpecialTraits(normalizedBody, isEvmHex)

  if (charLength > 0 && digitRatio >= 0.72) {
    const rarity = Math.round((digitRatio - 0.65) * 80)
    traits.push({
      id: 'numeric-heavy',
      kind: 'numeric_heavy',
      label: `${Math.round(digitRatio * 100)}% Digits`,
      matchedText: `${digitCount}/${charLength}`,
      startIndex: 0,
      endIndex: 0,
      rarityPoints: rarity,
      probabilityOneIn: 25,
      probabilityReadout: formatOneInProbabilityReadout(25),
      description: `Unusually high numeric density (${digitCount} digits vs ${letterCount} letters)`,
    })
  } else if (charLength > 0 && digitRatio <= 0.35 && isEvmHex) {
    const rarity = Math.round((0.42 - digitRatio) * 80)
    traits.push({
      id: 'alpha-heavy',
      kind: 'alpha_heavy',
      label: `${Math.round((1 - digitRatio) * 100)}% Hex Letters`,
      matchedText: `${letterCount}/${charLength}`,
      startIndex: 0,
      endIndex: 0,
      rarityPoints: rarity,
      probabilityOneIn: 30,
      probabilityReadout: formatOneInProbabilityReadout(30),
      description: `Unusually high hex letter density (${letterCount} letters vs ${digitCount} digits)`,
    })
  }

  const rarestTrait = [...traits].sort((a, b) => b.probabilityOneIn - a.probabilityOneIn)[0]
  const traitProbabilityOneIn = rarestTrait ? rarestTrait.probabilityOneIn : 1
  const traitProbabilityReadout = formatOneInProbabilityReadout(traitProbabilityOneIn)

  const logRarity = Math.log10(Math.max(1, traitProbabilityOneIn))
  const baseRarityPoints = Math.min(92, Math.round(logRarity * 8.5))
  const secondaryBonus = Math.min(8, Math.max(0, traits.length - 1) * 2)
  const missingCharBonus = missingHexChars.length >= 6 ? Math.min(5, missingHexChars.length - 5) : 0
  const specialnessScore = Math.min(100, baseRarityPoints + secondaryBonus + missingCharBonus)

  return {
    id: input.id,
    label: input.label,
    address: input.address,
    prefix,
    normalizedBody,
    rawBody,
    isEvmHex,
    chain: input.chain,
    chainFamily: input.chainFamily,
    source: input.source,
    createdAt: input.createdAt ?? null,
    fundingState: resolveWalletFundingState(input),
    batchId: input.batchId ?? null,
    batchTag: input.batchTag ?? null,
    charLength,
    digitCount,
    letterCount,
    digitRatio,
    uppercaseCount,
    lowercaseCount,
    leadingZeroNibbles,
    leadingZeroBytes,
    calldataZeroBytes,
    shannonEntropy,
    distinctCharCount: charCounts.size,
    mostFrequentChar,
    charCounts: charBreakdown,
    missingHexChars,
    uniqueOneOfOneTokens: [],
    traits,
    specialnessScore,
    traitProbabilityOneIn,
    traitProbabilityReadout,
    balance: input.balance ?? null,
    ...(input.balances ? { balances: input.balances } : {}),
  }
}

export const computeAddressCharCounts = (address: string): Array<{ char: string; count: number }> => {
  const clean = address.replace(/^0x/i, '').toLowerCase()
  const map = new Map<string, number>()
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    map.set(ch, (map.get(ch) ?? 0) + 1)
  }
  return Array.from(map.entries())
    .map(([char, count]) => ({ char, count }))
    .sort((a, b) => b.count - a.count || a.char.localeCompare(b.char))
}


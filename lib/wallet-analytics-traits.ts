// lib/wallet-analytics-traits.ts — Single-address normalization, Shannon entropy, special numbers, runs, palindromes, mirrors, real probabilities, and profile builder
import {
  computeRealTraitProbabilityOneIn,
  formatOneInProbabilityReadout,
  resolveWalletFundingState,
} from '@/lib/wallet-analytics-descriptive'
import {
  CURATED_HEX_WORDS,
  HEX_ALPHABET,
  type AnalyzableWalletInput,
  type TraitKind,
  type WalletAddressProfile,
  type WalletSpecialTrait,
} from '@/lib/wallet-analytics-types'

export const normalizeAddressParts = (
  address: string,
  chainFamily?: string
): { prefix: string; rawBody: string; normalizedBody: string; isEvmHex: boolean } => {
  const trimmed = address.trim()
  if (/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
    const rawBody = trimmed.slice(2)
    return { prefix: '0x', rawBody, normalizedBody: rawBody.toLowerCase(), isEvmHex: true }
  }
  if (/^0x[0-9a-fA-F]+$/.test(trimmed)) {
    const rawBody = trimmed.slice(2)
    return {
      prefix: '0x',
      rawBody,
      normalizedBody: rawBody.toLowerCase(),
      isEvmHex: chainFamily === 'evm' && rawBody.length === 40,
    }
  }
  return { prefix: '', rawBody: trimmed, normalizedBody: trimmed.toLowerCase(), isEvmHex: false }
}

export const computeShannonEntropy = (body: string): number => {
  const len = body.length
  if (len === 0) return 0
  const counts = new Map<string, number>()
  for (let i = 0; i < len; i += 1) {
    const ch = body[i]
    counts.set(ch, (counts.get(ch) ?? 0) + 1)
  }
  let entropy = 0
  for (const count of counts.values()) {
    const p = count / len
    entropy -= p * Math.log2(p)
  }
  return Math.round(entropy * 1000) / 1000
}

const hexCharVal = (ch: string): number => {
  const code = ch.charCodeAt(0)
  if (code >= 48 && code <= 57) return code - 48
  if (code >= 97 && code <= 102) return code - 87
  return -99
}

const makeTrait = (params: {
  id: string
  kind: TraitKind
  label: string
  matchedText: string
  startIndex: number
  endIndex: number
  rarityPoints: number
  patternLen: number
  bodyLen: number
  description: string
}): WalletSpecialTrait => {
  const probabilityOneIn = computeRealTraitProbabilityOneIn(params.kind, params.patternLen, params.bodyLen)
  return {
    id: params.id,
    kind: params.kind,
    label: params.label,
    matchedText: params.matchedText,
    startIndex: params.startIndex,
    endIndex: params.endIndex,
    rarityPoints: params.rarityPoints,
    probabilityOneIn,
    probabilityReadout: formatOneInProbabilityReadout(probabilityOneIn),
    description: params.description,
  }
}

export const detectSpecialTraits = (body: string, isHex: boolean): WalletSpecialTrait[] => {
  const traits: WalletSpecialTrait[] = []
  const len = body.length
  if (len === 0) return traits

  let leadZeros = 0
  while (leadZeros < len && body[leadZeros] === '0') leadZeros += 1
  if (leadZeros >= 2) {
    const zeroBytes = Math.floor(leadZeros / 2)
    traits.push(makeTrait({
      id: `lead-zero-${leadZeros}`, kind: 'leading_zeros',
      label: `${leadZeros} Leading Zeros (0×${leadZeros})`, matchedText: body.slice(0, leadZeros),
      startIndex: 0, endIndex: leadZeros, rarityPoints: Math.min(45, leadZeros * 8),
      patternLen: leadZeros, bodyLen: len,
      description: zeroBytes > 0 ? `Saves ${zeroBytes * 12} EVM calldata gas (${zeroBytes} zero byte${zeroBytes > 1 ? 's' : ''})` : 'Starts with double zero nibbles',
    }))
  }

  let idx = 0
  while (idx < len) {
    let end = idx + 1
    while (end < len && body[end] === body[idx]) end += 1
    const runLen = end - idx
    if (runLen >= 3 && !(idx === 0 && body[idx] === '0')) {
      const ch = body[idx]
      const isDigit = ch >= '0' && ch <= '9'
      traits.push(makeTrait({
        id: `repeat-${idx}-${end}`, kind: 'repeat',
        label: `${runLen}× '${ch.toUpperCase()}' (${body.slice(idx, end)})`, matchedText: body.slice(idx, end),
        startIndex: idx, endIndex: end, rarityPoints: Math.min(40, (runLen - 2) * (isDigit ? 11 : 9)),
        patternLen: runLen, bodyLen: len,
        description: `${runLen} identical ${isDigit ? 'digits' : 'hex letters'} in a row at pos ${idx}..${end - 1}`,
      }))
    }
    idx = end
  }

  if (isHex) {
    for (const step of [1, -1] as const) {
      let s = 0
      while (s < len - 2) {
        let e = s + 1
        while (e < len && hexCharVal(body[e]) - hexCharVal(body[e - 1]) === step) e += 1
        const seqLen = e - s
        if (seqLen >= 4 || (seqLen === 3 && (s === 0 || e === len))) {
          const slice = body.slice(s, e)
          traits.push(makeTrait({
            id: `seq-${step > 0 ? 'asc' : 'desc'}-${s}-${e}`,
            kind: step > 0 ? 'sequence_asc' : 'sequence_desc',
            label: `${step > 0 ? 'Asc' : 'Desc'} Run ${slice.toUpperCase()}`, matchedText: slice,
            startIndex: s, endIndex: e, rarityPoints: Math.min(36, (seqLen - 2) * 9),
            patternLen: seqLen, bodyLen: len,
            description: `${seqLen}-char ${step > 0 ? 'ascending' : 'descending'} sequence at pos ${s}..${e - 1}`,
          }))
        }
        s = Math.max(s + 1, e - 1)
      }
    }
  }

  let mirrorLen = 0
  while (mirrorLen < Math.floor(len / 2) && body[mirrorLen] === body[len - 1 - mirrorLen]) mirrorLen += 1
  if (mirrorLen >= 2) {
    traits.push(makeTrait({
      id: `mirror-ends-${mirrorLen}`, kind: 'mirror_ends',
      label: `Mirror Ends (${body.slice(0, mirrorLen)}…${body.slice(len - mirrorLen)})`,
      matchedText: `${body.slice(0, mirrorLen)}…${body.slice(len - mirrorLen)}`,
      startIndex: 0, endIndex: mirrorLen, rarityPoints: mirrorLen * 9,
      patternLen: mirrorLen, bodyLen: len,
      description: `First ${mirrorLen} and last ${mirrorLen} characters are true mirror reflections`,
    }))
  } else {
    for (let k = 4; k >= 2; k -= 1) {
      if (len >= k * 2 && body.slice(0, k) === body.slice(len - k)) {
        traits.push(makeTrait({
          id: `same-ends-${k}`, kind: 'same_ends',
          label: `Same Bookends (${body.slice(0, k)}…${body.slice(len - k)})`, matchedText: body.slice(0, k),
          startIndex: 0, endIndex: k, rarityPoints: k * 8,
          patternLen: k, bodyLen: len,
          description: `Starts and ends with identical ${k}-char sequence '${body.slice(0, k)}'`,
        }))
        break
      }
    }
  }

  for (let pLen = 7; pLen >= 5; pLen -= 1) {
    for (let start = 0; start <= len - pLen; start += 1) {
      const sub = body.slice(start, start + pLen)
      if (new Set(sub.split('')).size < 2) continue
      let isPal = true
      for (let k = 0; k < Math.floor(pLen / 2); k += 1) {
        if (sub[k] !== sub[pLen - 1 - k]) { isPal = false; break }
      }
      if (isPal && !traits.some((t) => t.kind === 'palindrome' && start >= t.startIndex && start + pLen <= t.endIndex)) {
        traits.push(makeTrait({
          id: `pal-${start}-${start + pLen}`, kind: 'palindrome',
          label: `Palindrome ${sub.toUpperCase()}`, matchedText: sub,
          startIndex: start, endIndex: start + pLen, rarityPoints: (pLen - 3) * 7,
          patternLen: pLen, bodyLen: len,
          description: `${pLen}-char symmetric palindrome at pos ${start}..${start + pLen - 1}`,
        }))
      }
    }
  }

  if (isHex) {
    for (const entry of CURATED_HEX_WORDS) {
      const pos = body.indexOf(entry.word)
      if (pos !== -1 && !traits.some((t) => t.kind === 'leet_word' && pos >= t.startIndex && pos + entry.word.length <= t.endIndex)) {
        traits.push(makeTrait({
          id: `word-${entry.word}-${pos}`, kind: 'leet_word',
          label: `Word '${entry.word.toUpperCase()}'`, matchedText: entry.word,
          startIndex: pos, endIndex: pos + entry.word.length, rarityPoints: entry.points,
          patternLen: entry.word.length, bodyLen: len,
          description: `${entry.meaning} at pos ${pos}..${pos + entry.word.length - 1}`,
        }))
      }
    }
  }

  return traits
}

export const buildWalletAddressProfile = (input: AnalyzableWalletInput): WalletAddressProfile => {
  const { prefix, rawBody, normalizedBody, isEvmHex } = normalizeAddressParts(input.address, input.chainFamily)
  const charLength = normalizedBody.length
  let digitCount = 0, letterCount = 0, uppercaseCount = 0, lowercaseCount = 0
  const charCounts = new Map<string, number>()

  for (let i = 0; i < charLength; i += 1) {
    const ch = normalizedBody[i], rawCh = rawBody[i] ?? ch
    if (ch >= '0' && ch <= '9') digitCount += 1
    else letterCount += 1
    if (rawCh >= 'A' && rawCh <= 'Z') uppercaseCount += 1
    else if (rawCh >= 'a' && rawCh <= 'z') lowercaseCount += 1
    charCounts.set(ch, (charCounts.get(ch) ?? 0) + 1)
  }

  const digitRatio = charLength > 0 ? digitCount / charLength : 0
  let leadingZeroNibbles = 0
  while (leadingZeroNibbles < charLength && normalizedBody[leadingZeroNibbles] === '0') leadingZeroNibbles += 1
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

  const missingHexChars = isEvmHex ? HEX_ALPHABET.filter((ch) => !charCounts.has(ch)) : []
  const shannonEntropy = computeShannonEntropy(normalizedBody)
  const traits = detectSpecialTraits(normalizedBody, isEvmHex)

  if (charLength > 0 && digitRatio >= 0.72) {
    traits.push(makeTrait({
      id: 'numeric-heavy', kind: 'numeric_heavy',
      label: `${Math.round(digitRatio * 100)}% Digits`, matchedText: `${digitCount}/${charLength}`,
      startIndex: 0, endIndex: 0, rarityPoints: Math.round((digitRatio - 0.65) * 80),
      patternLen: digitCount, bodyLen: charLength,
      description: `Unusually high numeric density (${digitCount} digits vs ${letterCount} letters)`,
    }))
  } else if (charLength > 0 && digitRatio <= 0.35 && isEvmHex) {
    traits.push(makeTrait({
      id: 'alpha-heavy', kind: 'alpha_heavy',
      label: `${Math.round((1 - digitRatio) * 100)}% Hex Letters`, matchedText: `${letterCount}/${charLength}`,
      startIndex: 0, endIndex: 0, rarityPoints: Math.round((0.42 - digitRatio) * 80),
      patternLen: letterCount, bodyLen: charLength,
      description: `Unusually high hex letter density (${letterCount} letters vs ${digitCount} digits)`,
    }))
  }

  const rawPoints = traits.reduce((sum, t) => sum + t.rarityPoints, 0) + (missingHexChars.length >= 4 ? (missingHexChars.length - 3) * 4 : 0)
  const specialnessScore = Math.min(100, Math.round(rawPoints))
  const rarestTrait = [...traits].sort((a, b) => b.probabilityOneIn - a.probabilityOneIn)[0]
  const traitProbabilityOneIn = rarestTrait ? rarestTrait.probabilityOneIn : 1
  const traitProbabilityReadout = formatOneInProbabilityReadout(traitProbabilityOneIn)

  return {
    id: input.id, label: input.label, address: input.address, prefix, normalizedBody, rawBody, isEvmHex,
    chain: input.chain, chainFamily: input.chainFamily, source: input.source,
    createdAt: input.createdAt ?? null, fundingState: resolveWalletFundingState(input),
    batchId: input.batchId ?? null, batchTag: input.batchTag ?? null, charLength, digitCount, letterCount,
    digitRatio, uppercaseCount, lowercaseCount, leadingZeroNibbles, leadingZeroBytes, calldataZeroBytes,
    shannonEntropy, distinctCharCount: charCounts.size, mostFrequentChar, missingHexChars,
    uniqueOneOfOneTokens: [], traits, specialnessScore, traitProbabilityOneIn, traitProbabilityReadout,
  }
}

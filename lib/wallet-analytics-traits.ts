// lib/wallet-analytics-traits.ts — Normalization, Shannon entropy, EIP-8117 leading zero nibbles, repeats, sequences, palindromes, mirrors, hex words, and EIP-55 checksum traits
import { buildLeadingZeroGasContext } from '@/lib/eip8117'
import { findAlternatingRuns } from '@/lib/wallet-analytics-alternating'
import { detectChecksumTraits } from '@/lib/wallet-analytics-checksum'
import {
  computeRealTraitProbabilityOneIn,
  formatOneInProbabilityReadout,
} from '@/lib/wallet-analytics-descriptive'
import {
  CURATED_HEX_WORDS,
  type TraitKind,
  type WalletSpecialTrait,
} from '@/lib/wallet-analytics-types'

export { buildWalletAddressProfile } from '@/lib/wallet-analytics-profile'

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
  if (leadZeros >= 1) {
    traits.push(makeTrait({
      id: `lead-zero-${leadZeros}`,
      kind: 'leading_zeros',
      label: `${leadZeros} Leading Zero Nibble${leadZeros === 1 ? '' : 's'} (0×${leadZeros})`,
      matchedText: body.slice(0, leadZeros),
      startIndex: 0,
      endIndex: leadZeros,
      rarityPoints: Math.min(45, leadZeros * 8),
      patternLen: leadZeros,
      bodyLen: len,
      description: buildLeadingZeroGasContext(leadZeros),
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
        id: `repeat-${idx}-${end}`,
        kind: 'repeat',
        label: `${runLen}× '${ch.toUpperCase()}' (${body.slice(idx, end)})`,
        matchedText: body.slice(idx, end),
        startIndex: idx,
        endIndex: end,
        rarityPoints: Math.min(40, (runLen - 2) * (isDigit ? 11 : 9)),
        patternLen: runLen,
        bodyLen: len,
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
            label: `${step > 0 ? 'Asc' : 'Desc'} Run ${slice.toUpperCase()}`,
            matchedText: slice,
            startIndex: s,
            endIndex: e,
            rarityPoints: Math.min(36, (seqLen - 2) * 9),
            patternLen: seqLen,
            bodyLen: len,
            description: `${seqLen}-char ${step > 0 ? 'ascending' : 'descending'} sequence at pos ${s}..${e - 1}`,
          }))
        }
        s = Math.max(s + 1, e - 1)
      }
    }

    const altRuns = findAlternatingRuns(body, 4)
    for (const alt of altRuns) {
      traits.push(makeTrait({
        id: `alt-${alt.startIndex}-${alt.endIndex}`,
        kind: 'alternating',
        label: `Alternating Run ${alt.matchedText.toUpperCase()} (Unit "${alt.unit.toUpperCase()}")`,
        matchedText: alt.matchedText,
        startIndex: alt.startIndex,
        endIndex: alt.endIndex,
        rarityPoints: Math.min(45, (alt.length - 2) * 9),
        patternLen: alt.length,
        bodyLen: len,
        description: `${alt.length}-char alternating sequence '${alt.matchedText}' with 2-char unit '${alt.unit}' at pos ${alt.startIndex}..${alt.endIndex - 1}`,
      }))
    }
  }

  let mirrorLen = 0
  while (mirrorLen < Math.floor(len / 2) && body[mirrorLen] === body[len - 1 - mirrorLen]) mirrorLen += 1
  if (mirrorLen >= 2) {
    traits.push(makeTrait({
      id: `mirror-ends-${mirrorLen}`,
      kind: 'mirror_ends',
      label: `Mirror Ends (${body.slice(0, mirrorLen)}…${body.slice(len - mirrorLen)})`,
      matchedText: `${body.slice(0, mirrorLen)}…${body.slice(len - mirrorLen)}`,
      startIndex: 0,
      endIndex: mirrorLen,
      rarityPoints: mirrorLen * 9,
      patternLen: mirrorLen,
      bodyLen: len,
      description: `First ${mirrorLen} and last ${mirrorLen} characters are true mirror reflections`,
    }))
  } else {
    for (let k = 4; k >= 2; k -= 1) {
      if (len >= k * 2 && body.slice(0, k) === body.slice(len - k)) {
        traits.push(makeTrait({
          id: `same-ends-${k}`,
          kind: 'same_ends',
          label: `Same Bookends (${body.slice(0, k)}…${body.slice(len - k)})`,
          matchedText: body.slice(0, k),
          startIndex: 0,
          endIndex: k,
          rarityPoints: k * 8,
          patternLen: k,
          bodyLen: len,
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
          id: `pal-${start}-${start + pLen}`,
          kind: 'palindrome',
          label: `Palindrome ${sub.toUpperCase()}`,
          matchedText: sub,
          startIndex: start,
          endIndex: start + pLen,
          rarityPoints: (pLen - 3) * 7,
          patternLen: pLen,
          bodyLen: len,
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
          id: `word-${entry.word}-${pos}`,
          kind: 'leet_word',
          label: `Word '${entry.word.toUpperCase()}'`,
          matchedText: entry.word,
          startIndex: pos,
          endIndex: pos + entry.word.length,
          rarityPoints: entry.points,
          patternLen: entry.word.length,
          bodyLen: len,
          description: `${entry.meaning} at pos ${pos}..${pos + entry.word.length - 1}`,
        }))
      }
    }
    if (len === 40) {
      traits.push(...detectChecksumTraits(body))
    }
  }

  return traits
}

// lib/address-traits/detect.ts — Single source of truth for per-address trait detection (structural, vocabulary, symmetry, composition, checksum)
import { buildLeadingZeroGasContext } from '@/lib/eip8117'
import { findAlternatingRuns } from '@/lib/wallet-analytics-alternating'
import { detectChecksumTraits } from '@/lib/wallet-analytics-checksum'
import { computeRealTraitProbabilityOneIn, formatOneInProbabilityReadout } from '@/lib/wallet-analytics-descriptive'
import { normalizeAddressParts } from '@/lib/wallet-analytics-normalize'
import { CURATED_HEX_WORDS, type TraitKind, type WalletSpecialTrait } from '@/lib/wallet-analytics-types'
import { buildTraitPatternMapping } from './pattern-map'
import type { TraitDetectOptions, TraitHit } from './types'

const hexVal = (ch: string): number => {
  const code = ch.charCodeAt(0)
  return code >= 48 && code <= 57 ? code - 48 : code >= 97 && code <= 102 ? code - 87 : -99
}

const makeHit = (p: {
  id: string; kind: TraitKind; label: string; matchedText: string; startIndex: number; endIndex: number
  rarityPoints: number; patternLen: number; bodyLen: number; description: string; isHex: boolean; overrideOneIn?: number
}): TraitHit => {
  const probabilityOneIn = p.overrideOneIn ?? computeRealTraitProbabilityOneIn(p.kind, p.patternLen, p.bodyLen)
  const map = buildTraitPatternMapping(p)
  return {
    id: p.id, kind: p.kind, label: p.label, matchedText: p.matchedText, startIndex: p.startIndex, endIndex: p.endIndex,
    rarityPoints: p.rarityPoints, probabilityOneIn, probabilityReadout: formatOneInProbabilityReadout(probabilityOneIn),
    description: p.description, signatureKey: map.signatureKey, isSearchable: map.isSearchable, pattern: map.pattern,
  }
}

const upgradeChecksum = (t: WalletSpecialTrait): TraitHit => {
  const map = buildTraitPatternMapping({ ...t, isHex: true })
  return { ...t, signatureKey: map.signatureKey, isSearchable: false, pattern: null }
}

export const detectFromBody = (
  body: string,
  isHex: boolean,
  options?: { includeComposition?: boolean }
): TraitHit[] => {
  const traits: TraitHit[] = [], len = body.length
  if (len === 0) return traits

  let leadZeros = 0
  while (leadZeros < len && body[leadZeros] === '0') leadZeros += 1
  if (leadZeros >= 1) {
    traits.push(makeHit({
      id: `lead-zero-${leadZeros}`, kind: 'leading_zeros',
      label: `${leadZeros} Leading Zero Nibble${leadZeros === 1 ? '' : 's'} (0×${leadZeros})`,
      matchedText: body.slice(0, leadZeros), startIndex: 0, endIndex: leadZeros,
      rarityPoints: Math.min(45, leadZeros * 8), patternLen: leadZeros, bodyLen: len,
      description: buildLeadingZeroGasContext(leadZeros), isHex,
    }))
  }

  let idx = 0
  while (idx < len) {
    let end = idx + 1
    while (end < len && body[end] === body[idx]) end += 1
    const runLen = end - idx
    if (runLen >= 3 && !(idx === 0 && body[idx] === '0')) {
      const ch = body[idx], isDigit = ch >= '0' && ch <= '9'
      traits.push(makeHit({
        id: `repeat-${idx}-${end}`, kind: 'repeat',
        label: `${runLen}× '${ch.toUpperCase()}' (${body.slice(idx, end)})`,
        matchedText: body.slice(idx, end), startIndex: idx, endIndex: end,
        rarityPoints: Math.min(40, (runLen - 2) * (isDigit ? 11 : 9)), patternLen: runLen, bodyLen: len,
        description: `${runLen} identical ${isDigit ? 'digits' : 'hex letters'} in a row at pos ${idx}..${end - 1}`, isHex,
      }))
    }
    idx = end
  }

  if (isHex) {
    const steps: number[] = [1, -1]
    for (const step of steps) {
      let s = 0
      while (s < len - 2) {
        let e = s + 1
        while (e < len && hexVal(body[e]) - hexVal(body[e - 1]) === step) e += 1
        const seqLen = e - s
        if (seqLen >= 4 || (seqLen === 3 && (s === 0 || e === len))) {
          const slice = body.slice(s, e)
          traits.push(makeHit({
            id: `seq-${step > 0 ? 'asc' : 'desc'}-${s}-${e}`, kind: step > 0 ? 'sequence_asc' : 'sequence_desc',
            label: `${step > 0 ? 'Asc' : 'Desc'} Run ${slice.toUpperCase()}`,
            matchedText: slice, startIndex: s, endIndex: e, rarityPoints: Math.min(36, (seqLen - 2) * 9),
            patternLen: seqLen, bodyLen: len, description: `${seqLen}-char ${step > 0 ? 'ascending' : 'descending'} sequence at pos ${s}..${e - 1}`, isHex,
          }))
        }
        s = Math.max(s + 1, e - 1)
      }
    }
    for (const alt of findAlternatingRuns(body, 4)) {
      traits.push(makeHit({
        id: `alt-${alt.startIndex}-${alt.endIndex}`, kind: 'alternating',
        label: `Alternating Run ${alt.matchedText.toUpperCase()} (Unit "${alt.unit.toUpperCase()}")`,
        matchedText: alt.matchedText, startIndex: alt.startIndex, endIndex: alt.endIndex,
        rarityPoints: Math.min(45, (alt.length - 2) * 9), patternLen: alt.length, bodyLen: len,
        description: `${alt.length}-char alternating sequence '${alt.matchedText}' with 2-char unit '${alt.unit}' at pos ${alt.startIndex}..${alt.endIndex - 1}`, isHex,
      }))
    }
  }

  let mirrorLen = 0
  while (mirrorLen < Math.floor(len / 2) && body[mirrorLen] === body[len - 1 - mirrorLen]) mirrorLen += 1
  if (mirrorLen >= 2) {
    traits.push(makeHit({
      id: `mirror-ends-${mirrorLen}`, kind: 'mirror_ends',
      label: `Mirror Ends (${body.slice(0, mirrorLen)}…${body.slice(len - mirrorLen)})`,
      matchedText: `${body.slice(0, mirrorLen)}…${body.slice(len - mirrorLen)}`,
      startIndex: 0, endIndex: mirrorLen, rarityPoints: mirrorLen * 9, patternLen: mirrorLen, bodyLen: len,
      description: `First ${mirrorLen} and last ${mirrorLen} characters are true mirror reflections`, isHex,
    }))
  } else {
    for (let k = 4; k >= 2; k -= 1) {
      if (len >= k * 2 && body.slice(0, k) === body.slice(len - k)) {
        traits.push(makeHit({
          id: `same-ends-${k}`, kind: 'same_ends', label: `Same Bookends (${body.slice(0, k)}…${body.slice(len - k)})`,
          matchedText: body.slice(0, k), startIndex: 0, endIndex: k, rarityPoints: k * 8, patternLen: k, bodyLen: len,
          description: `Starts and ends with identical ${k}-char sequence '${body.slice(0, k)}'`, isHex,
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
      for (let k = 0; k < Math.floor(pLen / 2); k += 1) if (sub[k] !== sub[pLen - 1 - k]) { isPal = false; break }
      if (isPal && !traits.some((t) => t.kind === 'palindrome' && start >= t.startIndex && start + pLen <= t.endIndex)) {
        traits.push(makeHit({
          id: `pal-${start}-${start + pLen}`, kind: 'palindrome', label: `Palindrome ${sub.toUpperCase()}`,
          matchedText: sub, startIndex: start, endIndex: start + pLen, rarityPoints: (pLen - 3) * 7,
          patternLen: pLen, bodyLen: len, description: `${pLen}-char symmetric palindrome at pos ${start}..${start + pLen - 1}`, isHex,
        }))
      }
    }
  }

  if (isHex) {
    for (const entry of CURATED_HEX_WORDS) {
      const pos = body.indexOf(entry.word)
      if (pos !== -1 && !traits.some((t) => t.kind === 'leet_word' && pos >= t.startIndex && pos + entry.word.length <= t.endIndex)) {
        traits.push(makeHit({
          id: `word-${entry.word}-${pos}`, kind: 'leet_word', label: `Word '${entry.word.toUpperCase()}'`,
          matchedText: entry.word, startIndex: pos, endIndex: pos + entry.word.length,
          rarityPoints: entry.points, patternLen: entry.word.length, bodyLen: len,
          description: `${entry.meaning} at pos ${pos}..${pos + entry.word.length - 1}`, isHex,
        }))
      }
    }
    if (len === 40) for (const ct of detectChecksumTraits(body)) traits.push(upgradeChecksum(ct))
  }

  if (options?.includeComposition && len > 0) {
    let digits = 0
    for (let i = 0; i < len; i += 1) if (body[i] >= '0' && body[i] <= '9') digits += 1
    const ratio = digits / len, letters = len - digits
    if (ratio >= 0.72) {
      traits.push(makeHit({
        id: 'numeric-heavy', kind: 'numeric_heavy', label: `${Math.round(ratio * 100)}% Digits`,
        matchedText: `${digits}/${len}`, startIndex: 0, endIndex: 0, rarityPoints: Math.round((ratio - 0.65) * 80),
        patternLen: digits, bodyLen: len, description: `Unusually high numeric density (${digits} digits vs ${letters} letters)`,
        isHex, overrideOneIn: 25,
      }))
    } else if (ratio <= 0.35 && isHex) {
      traits.push(makeHit({
        id: 'alpha-heavy', kind: 'alpha_heavy', label: `${Math.round((1 - ratio) * 100)}% Hex Letters`,
        matchedText: `${letters}/${len}`, startIndex: 0, endIndex: 0, rarityPoints: Math.round((0.42 - ratio) * 80),
        patternLen: letters, bodyLen: len, description: `Unusually high hex letter density (${letters} letters vs ${digits} digits)`,
        isHex, overrideOneIn: 30,
      }))
    }
  }
  return traits
}

export const detect = (addressOrBody: string, options?: TraitDetectOptions): TraitHit[] => {
  const { normalizedBody, isEvmHex } = normalizeAddressParts(addressOrBody, options?.chainFamily ?? 'evm')
  if (!normalizedBody) return []
  return detectFromBody(normalizedBody, isEvmHex, { includeComposition: options?.includeComposition ?? true })
}

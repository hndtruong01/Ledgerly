// lib/address-traits/pattern-map.ts — Canonical Vanity pattern mapping and normalized signature keys for TraitHit
import type { VanityPatternInput, VanityPatternMode } from '@/lib/vanity-rules'
import type { TraitKind } from '@/lib/wallet-analytics-types'

export interface PatternMappingResult {
  signatureKey: string
  isSearchable: boolean
  pattern: VanityPatternInput | null
}

const isHexSlice = (raw: string): boolean => /^[0-9a-f]+$/.test(raw)

export const buildTraitPatternMapping = (params: {
  id: string
  kind: TraitKind
  label: string
  matchedText: string
  startIndex: number
  endIndex: number
  isHex: boolean
}): PatternMappingResult => {
  const { id, kind, label, matchedText, startIndex, endIndex, isHex } = params
  const lowerHex = matchedText.replace(/[^0-9a-f]/gi, '').toLowerCase()

  if (kind === 'leading_zeros' && startIndex === 0 && lowerHex.length >= 1) {
    const count = matchedText.length
    const prefix = '0'.repeat(Math.min(12, count))
    return {
      signatureKey: `leading_zeros:${count}`,
      isSearchable: isHex,
      pattern: isHex
        ? { id: `trait-${id}`, mode: 'prefix', prefix, suffix: '', label: `${count} leading zeros`, labelAuto: true }
        : null,
    }
  }

  if (kind === 'leet_word' || kind === 'sequence_asc' || kind === 'sequence_desc' || kind === 'alternating') {
    const mode: VanityPatternMode = startIndex === 0 ? 'prefix' : endIndex >= 38 ? 'suffix' : 'contains'
    const clip = lowerHex.slice(0, 12)
    const searchable = isHex && clip.length >= 2 && isHexSlice(clip)
    const sigSuffix = kind === 'leet_word' ? clip : `${mode}:${clip}`
    return {
      signatureKey: `${kind}:${sigSuffix}`,
      isSearchable: searchable,
      pattern: searchable
        ? {
            id: `trait-${id}`,
            mode,
            prefix: mode === 'suffix' ? '' : clip,
            suffix: mode === 'suffix' ? clip : '',
            label: label.slice(0, 30),
            labelAuto: true,
          }
        : null,
    }
  }

  if (kind === 'repeat') {
    const ch = lowerHex[0] ?? matchedText[0]?.toLowerCase() ?? '0'
    const runLen = Math.max(3, Math.min(8, matchedText.length))
    const mode: VanityPatternMode = startIndex === 0 ? 'repeat-start' : 'repeat-anywhere'
    const searchable = isHex && isHexSlice(ch)
    return {
      signatureKey: `repeat:${ch}x${runLen}`,
      isSearchable: searchable,
      pattern: searchable
        ? {
            id: `trait-${id}`,
            mode,
            prefix: ch,
            suffix: '',
            length: runLen,
            label: `Repeat ${runLen}x '${ch}'`,
            labelAuto: true,
          }
        : null,
    }
  }

  if (kind === 'palindrome') {
    const rawLen = matchedText.length
    const searchLen = rawLen % 2 === 0 ? Math.max(3, rawLen - 1) : Math.max(3, rawLen)
    return {
      signatureKey: `palindrome:${lowerHex || rawLen}`,
      isSearchable: isHex,
      pattern: isHex
        ? {
            id: `trait-${id}`,
            mode: 'palindrome-anywhere',
            prefix: String(searchLen),
            suffix: '',
            length: searchLen,
            freeChars: true,
            palindromeLengthMode: 'min',
            label: `Palindrome (>=${searchLen})`,
            labelAuto: true,
          }
        : null,
    }
  }

  if (kind === 'mirror_ends' || kind === 'same_ends') {
    const mode: VanityPatternMode = kind === 'mirror_ends' ? 'mirror' : 'same-ends'
    const halfLen = Math.max(2, Math.min(8, endIndex - startIndex))
    const pre = lowerHex.slice(0, halfLen)
    const searchable = isHex && pre.length >= 2 && isHexSlice(pre)
    return {
      signatureKey: `${kind}:${pre || halfLen}`,
      isSearchable: searchable,
      pattern: searchable
        ? {
            id: `trait-${id}`,
            mode,
            prefix: pre,
            suffix: '',
            length: pre.length,
            freeChars: false,
            label: label.slice(0, 30),
            labelAuto: true,
          }
        : null,
    }
  }

  if (kind === 'numeric_heavy' || kind === 'alpha_heavy') {
    return {
      signatureKey: `${kind}:${matchedText}`,
      isSearchable: false,
      pattern: null,
    }
  }

  if (kind === 'leet_word_uniform_checksum') {
    return {
      signatureKey: `leet_word_uniform_checksum:${lowerHex}`,
      isSearchable: false,
      pattern: null,
    }
  }

  return {
    signatureKey: `checksum_uniform:${matchedText.length}`,
    isSearchable: false,
    pattern: null,
  }
}

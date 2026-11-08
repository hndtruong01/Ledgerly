// lib/vanity-quick-use.ts — Derives Vanity patterns (special traits or char distribution) and pre-filled URLs for any address
import { serializeUrlStateForPage } from '@/lib/url-state'
import {
  computeAddressCharCounts,
  detectSpecialTraits,
  normalizeAddressParts,
  type CharCountEntry,
  type WalletSpecialTrait,
} from '@/lib/wallet-analytics'
import type {
  VanityCharCountComparator,
  VanityPatternInput,
  VanityPatternMode,
} from '@/lib/vanity-rules'

export { computeAddressCharCounts, type CharCountEntry }
export {
  deriveAllVanityQuickUseCandidates,
  deriveNotableTraitList,
  QUICK_USE_VANITY_MODES,
  type QuickUseModeMeta,
  type QuickUseVanityCandidate,
} from '@/lib/vanity-quick-use-modes'

export interface DerivedTraitPattern {
  trait: WalletSpecialTrait
  pattern: VanityPatternInput
  label: string
}

export const deriveNotableTraitPattern = (address: string): DerivedTraitPattern | null => {
  const { normalizedBody, isEvmHex } = normalizeAddressParts(address, 'evm')
  if (!normalizedBody) return null

  const traits = detectSpecialTraits(normalizedBody, isEvmHex)
  const candidates: DerivedTraitPattern[] = []

  for (const t of traits) {
    if (t.kind === 'leading_zeros' && t.startIndex === 0 && t.matchedText.length >= 1) {
      candidates.push({
        trait: t,
        label: `${t.matchedText.length} Leading Zero Nibble${t.matchedText.length === 1 ? '' : 's'}`,
        pattern: {
          id: 'quick-trait',
          mode: 'prefix',
          prefix: '0'.repeat(t.matchedText.length),
          suffix: '',
          label: `${t.matchedText.length} leading zeros`,
          labelAuto: true,
        },
      })
    } else if (t.kind === 'leet_word') {
      const mode = t.startIndex === 0 ? 'prefix' : t.endIndex >= 38 ? 'suffix' : 'contains'
      candidates.push({
        trait: t,
        label: `Hex Word: ${t.label}`,
        pattern: {
          id: 'quick-trait',
          mode,
          prefix: mode === 'suffix' ? '' : t.matchedText,
          suffix: mode === 'suffix' ? t.matchedText : '',
          label: t.label,
          labelAuto: true,
        },
      })
    } else if (t.kind === 'palindrome') {
      const len = t.matchedText.length
      candidates.push({
        trait: t,
        label: `Palindrome (${len} chars)`,
        pattern: {
          id: 'quick-trait',
          mode: 'palindrome-anywhere',
          prefix: String(len),
          suffix: '',
          length: len,
          freeChars: true,
          label: `Palindrome (${len} chars)`,
          labelAuto: true,
        },
      })
    } else if (t.kind === 'mirror_ends') {
      const half = Math.max(2, Math.floor(t.matchedText.length / 2))
      candidates.push({
        trait: t,
        label: `Mirror Ends (${half} chars)`,
        pattern: {
          id: 'quick-trait',
          mode: 'mirror',
          prefix: '',
          suffix: '',
          length: half,
          freeChars: true,
          label: `Mirror (${half})`,
          labelAuto: true,
        },
      })
    } else if (t.kind === 'same_ends') {
      const half = Math.max(2, Math.floor(t.matchedText.length / 2))
      candidates.push({
        trait: t,
        label: `Same Ends (${half} chars)`,
        pattern: {
          id: 'quick-trait',
          mode: 'same-ends',
          prefix: '',
          suffix: '',
          length: half,
          freeChars: true,
          label: `Same ends (${half})`,
          labelAuto: true,
        },
      })
    } else if (t.kind === 'repeat' && t.matchedText.length >= 3) {
      const mode = t.startIndex === 0 ? 'repeat-start' : 'repeat-anywhere'
      candidates.push({
        trait: t,
        label: `Repeating Run (${t.matchedText.length}× '${t.matchedText[0]}')`,
        pattern: {
          id: 'quick-trait',
          mode,
          prefix: t.matchedText[0] ?? '0',
          suffix: '',
          length: t.matchedText.length,
          label: `Repeat ${t.matchedText.length}× '${t.matchedText[0]}'`,
          labelAuto: true,
        },
      })
    } else if (t.kind === 'sequence_asc' || t.kind === 'sequence_desc') {
      const mode = t.startIndex === 0 ? 'prefix' : 'contains'
      candidates.push({
        trait: t,
        label: t.label,
        pattern: {
          id: 'quick-trait',
          mode,
          prefix: t.matchedText,
          suffix: '',
          label: t.label,
          labelAuto: true,
        },
      })
    }
  }

  if (candidates.length === 0) return null
  candidates.sort((a, b) => b.trait.probabilityOneIn - a.trait.probabilityOneIn || b.trait.rarityPoints - a.trait.rarityPoints)
  return candidates[0] ?? null
}

export const deriveDefaultCharCountTargets = (charCounts: CharCountEntry[]): CharCountEntry[] => {
  const nonTrivial = charCounts.filter((c) => c.count >= 3)
  if (nonTrivial.length >= 2) return nonTrivial.slice(0, 3)
  return charCounts.slice(0, Math.min(2, charCounts.length))
}

export const deriveCharCountPattern = (
  targets: CharCountEntry[],
  comparator: VanityCharCountComparator = 'at-least'
): VanityPatternInput => {
  const cleanTargets = targets
    .filter((t) => t.count >= 1 && /^[0-9a-fA-F]$/.test(t.char))
    .map((t) => ({ char: t.char.toLowerCase(), count: t.count }))
  const prefix = cleanTargets.map((t) => `${t.char}:${t.count}`).join('+')
  const sym = comparator === 'exact' ? '=' : '≥'
  const label = `Char dist (${cleanTargets.map((t) => `${sym}${t.count}×'${t.char}'`).join(' & ') || 'none'})`

  return {
    id: 'quick-char-dist',
    mode: 'char-count',
    prefix,
    suffix: '',
    charCounts: cleanTargets,
    charCountComparator: comparator,
    label,
    labelAuto: true,
  }
}

export const buildVanityQuickUseUrl = (pattern: VanityPatternInput): string => {
  const mode: VanityPatternMode = pattern.mode ?? 'prefix'
  const normalizedPattern = {
    id: pattern.id || 'quick-pat',
    mode,
    prefix: pattern.prefix,
    suffix: pattern.suffix,
    ...(pattern.length !== undefined ? { length: pattern.length } : {}),
    ...(pattern.freeChars ? { freeChars: true } : {}),
    ...(pattern.caseSensitive ? { caseSensitive: true } : {}),
    ...(pattern.label ? { label: pattern.label, labelAuto: true } : {}),
    ...(pattern.palindromeLengthMode ? { palindromeLengthMode: pattern.palindromeLengthMode } : {}),
  }
  const query = serializeUrlStateForPage('vanity', { patterns: [normalizedPattern] })
  return query ? `/vanity?${query}` : '/vanity'
}

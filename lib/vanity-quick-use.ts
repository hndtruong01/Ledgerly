// lib/vanity-quick-use.ts — Derives Vanity patterns and ranked Quick Use suggestions via canonical @/lib/address-traits
import { detect, rank, type RankedTraitHit, type TraitRankContext } from '@/lib/address-traits'
import { serializeUrlStateForPage } from '@/lib/url-state'
import { computeAddressCharCounts, type CharCountEntry, type WalletSpecialTrait } from '@/lib/wallet-analytics'
import type { VanityCharCountComparator, VanityPatternInput, VanityPatternMode } from '@/lib/vanity-rules'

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

export const deriveRankedQuickUseTraits = (
  address: string,
  context: TraitRankContext = {}
): RankedTraitHit[] => {
  const hits = detect(address, { chainFamily: 'evm', includeComposition: false })
  return rank(hits, { ...context, searchableOnly: true })
}

export const deriveNotableTraitPattern = (
  address: string,
  context: TraitRankContext = {}
): DerivedTraitPattern | null => {
  const top = deriveRankedQuickUseTraits(address, context)[0]
  if (!top || !top.hit.pattern) return null
  return { trait: top.hit, pattern: top.hit.pattern, label: top.hit.label }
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

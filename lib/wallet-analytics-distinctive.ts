// lib/wallet-analytics-distinctive.ts — Distinctive traits & full categories audit for individual wallet profiles
import { analyzeEip55ChecksumUniformity } from '@/lib/wallet-analytics-checksum'
import {
  computeRealTraitProbabilityOneIn,
  formatOneInProbabilityReadout,
} from '@/lib/wallet-analytics-descriptive'
import type { TraitKind, WalletAddressProfile, WalletSpecialTrait } from '@/lib/wallet-analytics-types'

export interface DistinctiveTraitItem {
  id: string
  title: string
  subtitle: string
  kind: 'named_trait' | 'ngram_unique'
  matchedText: string
  probabilityOneIn: number
  probabilityReadout: string
  badge: string
  description: string
}

export interface WalletCategoryAuditItem {
  id: string
  title: string
  detected: boolean
  valueDisplay: string
  matchedText?: string
  probabilityOneIn: number
  probabilityReadout: string
  description: string
  accentClass: string
}

export const computeDistinctiveTraits = (
  target: WalletAddressProfile,
  cohort: WalletAddressProfile[]
): DistinctiveTraitItem[] => {
  const otherProfiles = cohort.filter((p) => p.id !== target.id)
  const items: DistinctiveTraitItem[] = []

  // 1. Named traits unique to this wallet across the cohort
  for (const trait of target.traits) {
    const isShared = otherProfiles.some((other) =>
      other.traits.some((ot) => ot.kind === trait.kind && ot.matchedText.toLowerCase() === trait.matchedText.toLowerCase())
    )
    if (!isShared) {
      items.push({
        id: `distinctive-trait-${trait.id}`,
        title: trait.label,
        subtitle: trait.description,
        kind: 'named_trait',
        matchedText: trait.matchedText,
        probabilityOneIn: trait.probabilityOneIn,
        probabilityReadout: trait.probabilityReadout,
        badge: otherProfiles.length > 0 ? '1-of-1 in Cohort' : 'Unique Pattern',
        description: otherProfiles.length > 0 ? `Unique among all ${cohort.length} wallets in active cohort scope.` : 'Distinctive trait pattern detected in address.',
      })
    }
  }

  // 2. N-gram 1-of-1 substrings unique to this wallet across the cohort
  const targetTokens = target.uniqueOneOfOneTokens ?? []
  for (const tok of targetTokens) {
    const cleanTok = tok.toLowerCase(), tokLen = cleanTok.length
    const tokProbOneIn = Math.round(Math.pow(16, tokLen))
    items.push({
      id: `distinctive-token-${cleanTok}`,
      title: `Unique Substring "${tok.toUpperCase()}"`,
      subtitle: `${tokLen}-hex nibble substring unique to this address in cohort`,
      kind: 'ngram_unique',
      matchedText: tok,
      probabilityOneIn: tokProbOneIn,
      probabilityReadout: formatOneInProbabilityReadout(tokProbOneIn),
      badge: '1-of-1 N-gram',
      description: `Only address in active cohort scope containing "${tok.toUpperCase()}".`,
    })
  }

  return items.sort((a, b) => b.probabilityOneIn - a.probabilityOneIn)
}

export const computeFullWalletCategoryAudit = (
  p: WalletAddressProfile
): WalletCategoryAuditItem[] => {
  const categories: WalletCategoryAuditItem[] = []
  const findTrait = (k: TraitKind): WalletSpecialTrait | undefined => p.traits.find((t) => t.kind === k)

  // 1. Leading Zero Nibbles
  const lz = findTrait('leading_zeros')
  const lzCount = p.leadingZeroNibbles
  const lzProb = lzCount > 0 ? computeRealTraitProbabilityOneIn('leading_zeros', lzCount, p.charLength) : 1
  categories.push({
    id: 'cat-leading-zeros',
    title: 'Leading Zero Nibbles (EIP-8117)',
    detected: lzCount > 0,
    valueDisplay: lzCount > 0 ? `${lzCount} nibbles (0x0‹${lzCount}›…)` : '0 leading zeros',
    matchedText: lz?.matchedText ?? (lzCount > 0 ? '0'.repeat(lzCount) : undefined),
    probabilityOneIn: lzProb,
    probabilityReadout: formatOneInProbabilityReadout(lzProb),
    description: lzCount > 0 ? `Saves ${lzCount * 12} gas in EVM calldata` : 'Standard random address start',
    accentClass: lzCount > 0 ? 'text-cyan-400 border-cyan-500/30 bg-cyan-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 2. Checksum-Uniform Letters
  const cs = findTrait('checksum_uniform')
  const eip55Analysis = p.isEvmHex && p.normalizedBody.length === 40 ? analyzeEip55ChecksumUniformity(p.normalizedBody) : null
  const csProb = eip55Analysis ? eip55Analysis.oneIn : (cs?.probabilityOneIn ?? 1)
  categories.push({
    id: 'cat-checksum-uniform',
    title: 'Checksum-Uniform Letters',
    detected: Boolean(cs || eip55Analysis?.isUniform),
    valueDisplay: eip55Analysis?.isUniform
      ? `All ${eip55Analysis.letterCount} letters are uniform ${eip55Analysis.uniformCase.toUpperCase()}`
      : `${p.uppercaseCount} uppercase / ${p.lowercaseCount} lowercase (${p.letterCount} total letters)`,
    matchedText: cs?.matchedText,
    probabilityOneIn: csProb,
    probabilityReadout: formatOneInProbabilityReadout(csProb),
    description: eip55Analysis?.isUniform ? 'Post-generation EIP-55 casing uniformity' : 'Standard mixed EIP-55 checksum casing',
    accentClass: cs || eip55Analysis?.isUniform ? 'text-fuchsia-400 border-fuchsia-500/30 bg-fuchsia-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 3. Uniform-Checksum Hex Word
  const leetCs = findTrait('leet_word_uniform_checksum')
  categories.push({
    id: 'cat-leet-word-uniform-checksum',
    title: 'Uniform-Checksum Hex Word',
    detected: Boolean(leetCs),
    valueDisplay: leetCs ? leetCs.label : 'None detected',
    matchedText: leetCs?.matchedText,
    probabilityOneIn: leetCs?.probabilityOneIn ?? 1,
    probabilityReadout: formatOneInProbabilityReadout(leetCs?.probabilityOneIn ?? 1),
    description: leetCs?.description ?? 'Recognizable hex word with uniform EIP-55 casing',
    accentClass: leetCs ? 'text-rose-400 border-rose-500/30 bg-rose-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 4. Repeating Runs
  const rep = findTrait('repeat')
  categories.push({
    id: 'cat-repeat',
    title: 'Repeating Runs',
    detected: Boolean(rep),
    valueDisplay: rep ? rep.label : 'None (max < 3 in a row)',
    matchedText: rep?.matchedText,
    probabilityOneIn: rep?.probabilityOneIn ?? 1,
    probabilityReadout: formatOneInProbabilityReadout(rep?.probabilityOneIn ?? 1),
    description: rep?.description ?? '3+ identical digits or hex letters consecutively',
    accentClass: rep ? 'text-sky-400 border-sky-500/30 bg-sky-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 5. Ascending Sequences
  const seqAsc = findTrait('sequence_asc')
  categories.push({
    id: 'cat-seq-asc',
    title: 'Ascending Sequences',
    detected: Boolean(seqAsc),
    valueDisplay: seqAsc ? seqAsc.label : 'None',
    matchedText: seqAsc?.matchedText,
    probabilityOneIn: seqAsc?.probabilityOneIn ?? 1,
    probabilityReadout: formatOneInProbabilityReadout(seqAsc?.probabilityOneIn ?? 1),
    description: seqAsc?.description ?? 'Consecutive +1 hex progressions',
    accentClass: seqAsc ? 'text-emerald-400 border-emerald-500/30 bg-emerald-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 6. Descending Sequences
  const seqDesc = findTrait('sequence_desc')
  categories.push({
    id: 'cat-seq-desc',
    title: 'Descending Sequences',
    detected: Boolean(seqDesc),
    valueDisplay: seqDesc ? seqDesc.label : 'None',
    matchedText: seqDesc?.matchedText,
    probabilityOneIn: seqDesc?.probabilityOneIn ?? 1,
    probabilityReadout: formatOneInProbabilityReadout(seqDesc?.probabilityOneIn ?? 1),
    description: seqDesc?.description ?? 'Consecutive -1 hex progressions',
    accentClass: seqDesc ? 'text-teal-400 border-teal-500/30 bg-teal-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 7. Mirror Bookends
  const mirror = findTrait('mirror_ends')
  categories.push({
    id: 'cat-mirror-ends',
    title: 'Mirror Bookends',
    detected: Boolean(mirror),
    valueDisplay: mirror ? mirror.label : 'None',
    matchedText: mirror?.matchedText,
    probabilityOneIn: mirror?.probabilityOneIn ?? 1,
    probabilityReadout: formatOneInProbabilityReadout(mirror?.probabilityOneIn ?? 1),
    description: mirror?.description ?? 'Start and end of address reflect each other in reverse',
    accentClass: mirror ? 'text-purple-400 border-purple-500/30 bg-purple-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 8. Matching Bookends
  const same = findTrait('same_ends')
  categories.push({
    id: 'cat-same-ends',
    title: 'Matching Bookends',
    detected: Boolean(same),
    valueDisplay: same ? same.label : 'None',
    matchedText: same?.matchedText,
    probabilityOneIn: same?.probabilityOneIn ?? 1,
    probabilityReadout: formatOneInProbabilityReadout(same?.probabilityOneIn ?? 1),
    description: same?.description ?? 'Identical prefix and suffix hex sequence',
    accentClass: same ? 'text-indigo-400 border-indigo-500/30 bg-indigo-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 9. Symmetric Palindromes
  const pal = findTrait('palindrome')
  categories.push({
    id: 'cat-palindrome',
    title: 'Symmetric Palindromes',
    detected: Boolean(pal),
    valueDisplay: pal ? pal.label : 'None (no 5+ char palindrome)',
    matchedText: pal?.matchedText,
    probabilityOneIn: pal?.probabilityOneIn ?? 1,
    probabilityReadout: formatOneInProbabilityReadout(pal?.probabilityOneIn ?? 1),
    description: pal?.description ?? '5+ character palindrome substring inside address',
    accentClass: pal ? 'text-pink-400 border-pink-500/30 bg-pink-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 10. Digit-Heavy / Letter-Heavy Ratio
  const numHeavy = findTrait('numeric_heavy')
  const alphaHeavy = findTrait('alpha_heavy')
  const ratioDetected = Boolean(numHeavy || alphaHeavy)
  const ratioProb = numHeavy?.probabilityOneIn ?? alphaHeavy?.probabilityOneIn ?? 1
  categories.push({
    id: 'cat-ratio',
    title: 'Digit-Heavy / Letter-Heavy Ratio',
    detected: ratioDetected,
    valueDisplay: `${Math.round(p.digitRatio * 100)}% Digits (${p.digitCount}) / ${Math.round((1 - p.digitRatio) * 100)}% Hex Alpha (${p.letterCount})`,
    matchedText: ratioDetected ? `${p.digitCount}/${p.letterCount}` : undefined,
    probabilityOneIn: ratioProb,
    probabilityReadout: formatOneInProbabilityReadout(ratioProb),
    description: numHeavy ? 'Unusually high numeric digit density (≥72%)' : alphaHeavy ? 'Unusually high hex letter density (≥65%)' : 'Balanced distribution',
    accentClass: ratioDetected ? 'text-lime-400 border-lime-500/30 bg-lime-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  // 11. Hex & Leet Vocabulary
  const word = findTrait('leet_word')
  categories.push({
    id: 'cat-leet-word',
    title: 'Hex & Leet Vocabulary',
    detected: Boolean(word),
    valueDisplay: word ? word.label : 'None detected',
    matchedText: word?.matchedText,
    probabilityOneIn: word?.probabilityOneIn ?? 1,
    probabilityReadout: formatOneInProbabilityReadout(word?.probabilityOneIn ?? 1),
    description: word?.description ?? 'Recognizable dictionary or leet word embedded',
    accentClass: word ? 'text-amber-400 border-amber-500/30 bg-amber-950/20' : 'text-slate-400 border-slate-800 bg-slate-950/40',
  })

  return categories
}

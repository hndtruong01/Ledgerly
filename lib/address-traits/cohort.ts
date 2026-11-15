// lib/address-traits/cohort.ts — Builds cohort-wide uniqueness index across all trait categories and normalized signatures
import { normalizeAddressParts } from '@/lib/wallet-analytics-normalize'
import type { TraitKind } from '@/lib/wallet-analytics-types'
import { detect } from './detect'
import type {
  CohortCategoryStat,
  CohortSignatureStat,
  CohortTraitIndex,
  CohortWalletRecord,
} from './types'

export const ALL_TRAIT_KINDS: readonly TraitKind[] = [
  'leading_zeros', 'repeat', 'sequence_asc', 'sequence_desc', 'alternating',
  'mirror_ends', 'same_ends', 'palindrome', 'leet_word', 'numeric_heavy',
  'alpha_heavy', 'checksum_uniform', 'leet_word_uniform_checksum',
]

const initKindRecord = <T>(make: () => T): Record<TraitKind, T> => ({
  leading_zeros: make(), repeat: make(), sequence_asc: make(), sequence_desc: make(),
  alternating: make(), mirror_ends: make(), same_ends: make(), palindrome: make(),
  leet_word: make(), numeric_heavy: make(), alpha_heavy: make(),
  checksum_uniform: make(), leet_word_uniform_checksum: make(),
})

export const TRAIT_KIND_META: Record<TraitKind, { title: string; group: string; isSearchableByDefault: boolean }> = {
  leading_zeros: { title: 'Leading Zeros (EIP-8117)', group: 'Zero & Gas', isSearchableByDefault: true },
  repeat: { title: 'Repeating Runs', group: 'Repetition', isSearchableByDefault: true },
  sequence_asc: { title: 'Ascending Sequence', group: 'Sequences', isSearchableByDefault: true },
  sequence_desc: { title: 'Descending Sequence', group: 'Sequences', isSearchableByDefault: true },
  alternating: { title: 'Alternating Pair', group: 'Repetition', isSearchableByDefault: true },
  mirror_ends: { title: 'Mirror Bookends', group: 'Symmetry', isSearchableByDefault: true },
  same_ends: { title: 'Same Bookends', group: 'Symmetry', isSearchableByDefault: true },
  palindrome: { title: 'Symmetric Palindrome', group: 'Symmetry', isSearchableByDefault: true },
  leet_word: { title: 'Hex / Leet Word', group: 'Vocabulary', isSearchableByDefault: true },
  numeric_heavy: { title: 'Digit-Heavy Composition', group: 'Composition', isSearchableByDefault: false },
  alpha_heavy: { title: 'Hex-Letter Composition', group: 'Composition', isSearchableByDefault: false },
  checksum_uniform: { title: 'EIP-55 Checksum Uniformity', group: 'Post-Check', isSearchableByDefault: false },
  leet_word_uniform_checksum: { title: 'Uniform-Checksum Word', group: 'Post-Check', isSearchableByDefault: false },
}

export const formatCohortExclusivity = (walletCount: number, totalWallets: number): string => {
  if (totalWallets <= 1) return walletCount === 1 ? 'Solo wallet' : 'Unobserved'
  if (walletCount === 0) return `0 of ${totalWallets.toLocaleString('en-US')} (Unseen)`
  if (walletCount === 1) return `1-of-1 in ${totalWallets.toLocaleString('en-US')}`
  const pct = (walletCount / totalWallets) * 100
  const pctText = pct < 0.1 ? '<0.1%' : `${pct.toFixed(1)}%`
  return `Shared by ${walletCount.toLocaleString('en-US')} of ${totalWallets.toLocaleString('en-US')} (${pctText})`
}

interface SigAccumulator {
  kind: TraitKind
  label: string
  sampleMatchedText: string
  isSearchable: boolean
  probabilityOneIn: number
  ownerWalletIds: string[]
  ownerLabels: string[]
  samplePattern: CohortSignatureStat['samplePattern']
}

export const buildCohortTraitIndex = (items: readonly CohortWalletRecord[]): CohortTraitIndex => {
  const seenWallets = new Set<string>()
  const uniqueWallets: CohortWalletRecord[] = []
  for (const item of items) {
    const { normalizedBody } = normalizeAddressParts(item.address, item.chainFamily ?? 'evm')
    if (!normalizedBody) continue
    const key = `${(item.chainFamily ?? 'evm').toLowerCase()}:${normalizedBody}`
    if (seenWallets.has(key)) continue
    seenWallets.add(key)
    uniqueWallets.push(item)
  }

  const totalWallets = uniqueWallets.length
  const sigMap = new Map<string, SigAccumulator>()
  const catWalletIds = initKindRecord(() => new Set<string>())
  const catHitCounts = initKindRecord(() => 0)

  let totalHits = 0
  for (const w of uniqueWallets) {
    const hits = detect(w.address, { chainFamily: w.chainFamily, includeComposition: true })
    const walletSigs = new Set<string>()
    for (const h of hits) {
      totalHits += 1
      catHitCounts[h.kind] += 1
      catWalletIds[h.kind].add(w.id)
      if (walletSigs.has(h.signatureKey)) continue
      walletSigs.add(h.signatureKey)

      const rec = sigMap.get(h.signatureKey)
      if (rec) {
        rec.ownerWalletIds.push(w.id)
        if (rec.ownerLabels.length < 30) rec.ownerLabels.push(w.label)
      } else {
        sigMap.set(h.signatureKey, {
          kind: h.kind, label: h.label, sampleMatchedText: h.matchedText,
          isSearchable: h.isSearchable, probabilityOneIn: h.probabilityOneIn,
          ownerWalletIds: [w.id], ownerLabels: [w.label], samplePattern: h.pattern,
        })
      }
    }
  }

  const signatureStats: Record<string, CohortSignatureStat> = {}
  const sortedSignatures: CohortSignatureStat[] = []
  const catDistinctSigs = initKindRecord(() => 0)
  const catUniqueSigs = initKindRecord(() => 0)

  for (const [sigKey, rec] of sigMap.entries()) {
    const walletCount = rec.ownerWalletIds.length
    catDistinctSigs[rec.kind] += 1
    if (walletCount === 1 && totalWallets > 1) catUniqueSigs[rec.kind] += 1
    const stat: CohortSignatureStat = {
      signatureKey: sigKey, kind: rec.kind, label: rec.label,
      sampleMatchedText: rec.sampleMatchedText, isSearchable: rec.isSearchable,
      probabilityOneIn: rec.probabilityOneIn, walletCount, totalWallets,
      coverageRatio: totalWallets > 0 ? walletCount / totalWallets : 0,
      exclusivityLabel: formatCohortExclusivity(walletCount, totalWallets),
      ownerWalletIds: rec.ownerWalletIds, ownerLabels: rec.ownerLabels, samplePattern: rec.samplePattern,
    }
    signatureStats[sigKey] = stat
    sortedSignatures.push(stat)
  }

  sortedSignatures.sort((a, b) =>
    a.walletCount - b.walletCount || b.probabilityOneIn - a.probabilityOneIn || a.label.localeCompare(b.label)
  )

  const makeCatStat = (kind: TraitKind): CohortCategoryStat => ({
    kind, title: TRAIT_KIND_META[kind].title, walletCount: catWalletIds[kind].size,
    hitCount: catHitCounts[kind], distinctSignatures: catDistinctSigs[kind], uniqueOneOfOneSignatures: catUniqueSigs[kind],
  })

  const categoryStats: Record<TraitKind, CohortCategoryStat> = {
    leading_zeros: makeCatStat('leading_zeros'), repeat: makeCatStat('repeat'),
    sequence_asc: makeCatStat('sequence_asc'), sequence_desc: makeCatStat('sequence_desc'),
    alternating: makeCatStat('alternating'), mirror_ends: makeCatStat('mirror_ends'),
    same_ends: makeCatStat('same_ends'), palindrome: makeCatStat('palindrome'),
    leet_word: makeCatStat('leet_word'), numeric_heavy: makeCatStat('numeric_heavy'),
    alpha_heavy: makeCatStat('alpha_heavy'), checksum_uniform: makeCatStat('checksum_uniform'),
    leet_word_uniform_checksum: makeCatStat('leet_word_uniform_checksum'),
  }

  return {
    totalWallets, signatureStats, sortedSignatures, categoryStats, totalHits,
    totalUniqueSignatures: sortedSignatures.filter((s) => totalWallets > 1 && s.walletCount === 1).length,
  }
}

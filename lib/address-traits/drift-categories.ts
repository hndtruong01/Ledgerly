// lib/address-traits/drift-categories.ts — Per-category momentum computation for Rarity Drift
import type { TraitKind } from '@/lib/wallet-analytics-types'
import { ALL_TRAIT_KINDS, TRAIT_KIND_META } from './cohort'
import type { CategoryDriftItem, DriftMomentum, TraitHit } from './types'

export const buildCategoryDriftItems = (params: {
  earlyHitsList: ReadonlyArray<TraitHit[]>
  recentHitsList: ReadonlyArray<TraitHit[]>
  earlySeen: ReadonlySet<string>
}): CategoryDriftItem[] => {
  const { earlyHitsList, recentHitsList, earlySeen } = params
  const items: CategoryDriftItem[] = []
  const earlyDiv = Math.max(1, earlyHitsList.length)
  const recentDiv = Math.max(1, recentHitsList.length)

  for (const kind of ALL_TRAIT_KINDS) {
    const earlyHits = earlyHitsList.flat().filter((h) => h.kind === kind)
    const recentHits = recentHitsList.flat().filter((h) => h.kind === kind)
    if (earlyHits.length === 0 && recentHits.length === 0) continue

    const earlyRate = earlyHits.length / earlyDiv
    const recentRate = recentHits.length / recentDiv
    const earlyMeanOneIn = earlyHits.length > 0
      ? Math.round(earlyHits.reduce((s, h) => s + h.probabilityOneIn, 0) / earlyHits.length)
      : 1
    const recentMeanOneIn = recentHits.length > 0
      ? Math.round(recentHits.reduce((s, h) => s + h.probabilityOneIn, 0) / recentHits.length)
      : 1
    const deltaRatio = earlyRate > 0 ? Number((recentRate / earlyRate).toFixed(2)) : recentRate > 0 ? 2 : 1
    const novelCount = recentHits.filter((h) => !earlySeen.has(h.signatureKey)).length
    const catNovelRatio = recentHits.length > 0 ? novelCount / recentHits.length : 0

    let momentum: DriftMomentum = 'steady'
    let note = 'Hit rate consistent with earlier baseline'
    if (recentMeanOneIn > earlyMeanOneIn * 1.35 || (deltaRatio >= 1.25 && catNovelRatio >= 0.4)) {
      momentum = 'emerging'
      note = `${Math.round(catNovelRatio * 100)}% new signatures vs earlier baseline`
    } else if (recentHits.length === 0 || (deltaRatio <= 0.7 && catNovelRatio < 0.25)) {
      momentum = 'exhausted'
      note = recentHits.length === 0 ? 'No hits in recent window' : 'Mostly repeat signatures from earlier runs'
    }

    items.push({
      kind,
      title: TRAIT_KIND_META[kind].title,
      earlyRate,
      recentRate,
      earlyMeanOneIn,
      recentMeanOneIn,
      earlyHits: earlyHits.length,
      recentHits: recentHits.length,
      deltaRatio,
      momentum,
      note,
    })
  }

  return items.sort((a, b) => (b.recentHits + b.earlyHits) - (a.recentHits + a.earlyHits))
}

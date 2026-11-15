// lib/address-traits/rank.ts — Feasibility-weighted and cohort-uniqueness ranking for Quick Use and Analytics cross-reference
import { computePatternPositionCount, feasibilityForPattern } from '@/lib/vanity-positions/feasibility'
import type { FeasibilityResult } from '@/lib/vanity-positions/types'
import { formatCohortExclusivity } from './cohort'
import { resolveTraitSpeedCalibration } from './speed-store'
import type {
  CohortTraitIndex,
  FeasibilityCrossRefItem,
  FeasibilityQuadrant,
  RankedTraitHit,
  TraitHit,
  TraitRankContext,
  TraitSpeedCalibration,
} from './types'

export const classifyFeasibilityQuadrant = (
  probabilityOneIn: number,
  timeSeconds: number,
  isSearchable: boolean
): { quadrant: FeasibilityQuadrant; label: string } => {
  if (!isSearchable) return { quadrant: 'rare-luck', label: 'Post-Check / Observational' }
  if (timeSeconds > 86_400) return { quadrant: 'impractical', label: 'Impractical (> 24h)' }
  if (timeSeconds > 600) return { quadrant: 'rare-luck', label: 'Hard / Extended' }
  if (probabilityOneIn >= 256) return { quadrant: 'high-value', label: 'High-Value Target' }
  return { quadrant: 'trivial-quirk', label: 'Trivial Quirk' }
}

const computeFeasibilityForHit = (
  hit: TraitHit,
  speed: number,
  attemptsCap?: number
): FeasibilityResult => {
  if (!hit.isSearchable || !hit.pattern) {
    return {
      tries: Math.max(1, Math.round(hit.probabilityOneIn)),
      timeSeconds: Number.POSITIVE_INFINITY,
      formattedTime: 'Post-check',
      probability: 1 / Math.max(1, hit.probabilityOneIn),
      band: 'red',
      label: 'Unrealistic',
      positionCount: 0,
      blocked: true,
    }
  }
  const posCount = Math.max(1, computePatternPositionCount(hit.pattern))
  return feasibilityForPattern({
    probability: 1 / Math.max(1, hit.probabilityOneIn),
    positionCount: posCount,
    speed,
    attemptsCap,
    confirmed: false,
  })
}

const computeFeasibilityWeight = (
  hit: TraitHit,
  feasibility: FeasibilityResult
): number => {
  if (!hit.isSearchable) return 0.05
  if (feasibility.blocked || feasibility.timeSeconds > 86_400) return 0.1
  if (feasibility.timeSeconds > 3_600) return 0.42
  if (feasibility.timeSeconds > 300) return 0.88
  return hit.probabilityOneIn >= 256 ? 1.35 : 0.62
}

const computeCohortRarityScore = (
  probabilityOneIn: number,
  cohortCount: number,
  totalCohortWallets: number
): number => {
  const logProb = Math.max(1, Math.log10(Math.max(10, probabilityOneIn)))
  if (totalCohortWallets <= 1) return logProb
  const exclusivityLog = Math.log2(2 + totalCohortWallets / Math.max(0.5, cohortCount))
  const saturationDamping = Math.pow(Math.max(0.05, 1 - cohortCount / (totalCohortWallets + 1)), 0.85)
  return logProb * exclusivityLog * saturationDamping
}

export const rank = (
  hits: readonly TraitHit[],
  context: TraitRankContext = {}
): RankedTraitHit[] => {
  const calibration: TraitSpeedCalibration = context.speedCalibration ?? (
    context.speed && context.speed > 0
      ? { speed: Math.round(context.speed), source: 'measured-benchmark', updatedAt: null }
      : resolveTraitSpeedCalibration()
  )
  const cohortIndex = context.cohortIndex
  const totalCohortWallets = cohortIndex?.totalWallets ?? 0
  const filtered = context.searchableOnly ? hits.filter((h) => h.isSearchable && h.pattern !== null) : [...hits]

  const seenPatterns = new Set<string>()
  const scored: RankedTraitHit[] = []

  for (const hit of filtered) {
    if (hit.pattern) {
      const dedupKey = `${hit.pattern.mode ?? 'prefix'}|${hit.pattern.prefix}|${hit.pattern.suffix}|${hit.pattern.length ?? 0}`
      if (seenPatterns.has(dedupKey)) continue
      seenPatterns.add(dedupKey)
    }

    const stat = cohortIndex?.signatureStats[hit.signatureKey]
    const cohortCount = stat?.walletCount ?? 0
    const isUniqueInCohort = totalCohortWallets > 1 && cohortCount === 1
    const isNovelToCohort = totalCohortWallets > 0 && cohortCount === 0
    const exclusivityLabel = cohortIndex
      ? (isNovelToCohort ? `New (0 in ${totalCohortWallets.toLocaleString('en-US')})` : formatCohortExclusivity(cohortCount, totalCohortWallets))
      : 'Global baseline'

    const cohortRarityScore = computeCohortRarityScore(hit.probabilityOneIn, cohortCount, totalCohortWallets)
    const feasibility = computeFeasibilityForHit(hit, calibration.speed, context.attemptsCap)
    const feasibilityWeight = computeFeasibilityWeight(hit, feasibility)
    const score = Number((cohortRarityScore * feasibilityWeight).toFixed(4))
    const { quadrant, label: quadrantLabel } = classifyFeasibilityQuadrant(
      hit.probabilityOneIn,
      feasibility.timeSeconds,
      hit.isSearchable
    )

    scored.push({
      hit,
      rankIndex: 0,
      score,
      cohortCount,
      totalCohortWallets,
      isUniqueInCohort,
      isNovelToCohort,
      cohortRarityScore: Number(cohortRarityScore.toFixed(3)),
      exclusivityLabel,
      feasibility,
      feasibilityWeight,
      quadrant,
      quadrantLabel,
      speedCalibration: calibration,
    })
  }

  scored.sort((a, b) =>
    b.score - a.score || b.hit.probabilityOneIn - a.hit.probabilityOneIn || a.hit.label.localeCompare(b.hit.label)
  )

  return scored.map((entry, idx) => ({ ...entry, rankIndex: idx + 1 }))
}

export const buildFeasibilityCrossRef = (
  cohortIndex: CohortTraitIndex,
  speedCalibration: TraitSpeedCalibration
): FeasibilityCrossRefItem[] => {
  const safeSpeed = Math.max(1, speedCalibration.speed)
  return cohortIndex.sortedSignatures.map((sig) => {
    const posCount = sig.samplePattern ? Math.max(1, computePatternPositionCount(sig.samplePattern)) : 4
    const postCheckFeas: FeasibilityResult = {
      tries: sig.probabilityOneIn,
      timeSeconds: Number.POSITIVE_INFINITY,
      formattedTime: 'Post-check',
      probability: 1 / Math.max(1, sig.probabilityOneIn),
      band: 'red',
      label: 'Unrealistic',
      positionCount: 0,
      blocked: true,
    }
    const feas = sig.isSearchable && sig.samplePattern
      ? feasibilityForPattern({
          probability: 1 / Math.max(1, sig.probabilityOneIn),
          positionCount: posCount,
          speed: safeSpeed,
        })
      : postCheckFeas
    const { quadrant, label: quadrantLabel } = classifyFeasibilityQuadrant(
      sig.probabilityOneIn,
      feas.timeSeconds,
      sig.isSearchable
    )
    return {
      signatureKey: sig.signatureKey,
      label: sig.label,
      kind: sig.kind,
      isSearchable: sig.isSearchable,
      probabilityOneIn: sig.probabilityOneIn,
      cohortCount: sig.walletCount,
      totalWallets: sig.totalWallets,
      isUniqueInCohort: sig.totalWallets > 1 && sig.walletCount === 1,
      estimatedSeconds: feas.timeSeconds,
      formattedTime: feas.formattedTime,
      band: feas.band,
      quadrant,
      quadrantLabel,
      pattern: sig.samplePattern,
    }
  })
}

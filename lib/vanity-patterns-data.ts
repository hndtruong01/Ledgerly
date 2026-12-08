// lib/vanity-patterns-data.ts — Data layer for collapsible Vanity patterns: source & target tagging, auto/manual view mode, group stats, and highlight ranges
import { getPatternRowError, isPatternRowEmpty } from '@/lib/vanity-pattern-row-validate'
import {
  resolvePatternSource, type VanityPatternInput, type VanityPatternSource, type VanityTargetGroup,
} from '@/lib/vanity-rules'
import {
  buildPlanEntrySummaries,
  type PlanEntrySummary,
} from '@/lib/vanity-plan-summaries'
import {
  computeTargetGroupStats, sortGroupStatsResultsFirst,
  type TaggedVanityPattern, type TargetGroupStats, type TargetGroupStatus, type VanityMatchSummaryInput,
} from '@/lib/vanity-patterns-stats'

export {
  buildPlanEntrySummaries, computeTargetGroupStats, sortGroupStatsResultsFirst,
  type PlanEntrySummary, type TaggedVanityPattern, type TargetGroupStats, type TargetGroupStatus, type VanityMatchSummaryInput,
}
export {
  computeMatchHighlightRanges, computePatternHighlightRanges, normalizeHighlightRanges, resolveMatchHighlightEncoding,
  type HighlightablePattern, type HighlightEncoding,
} from '@/lib/vanity-match-highlight'

export const PATTERNS_AUTO_FULL_MAX = 10

export type PatternsViewOverride = 'auto' | 'full' | 'summary'
export type ResolvedPatternsViewMode = 'full' | 'summary'

export interface PatternsViewModeResolution {
  mode: ResolvedPatternsViewMode
  isAuto: boolean
  override: PatternsViewOverride
  threshold: number
}

export const resolvePatternsViewMode = (
  patternCount: number,
  override: PatternsViewOverride = 'auto'
): PatternsViewModeResolution => {
  if (override === 'full' || override === 'summary') {
    return { mode: override, isAuto: false, override, threshold: PATTERNS_AUTO_FULL_MAX }
  }
  return {
    mode: patternCount <= PATTERNS_AUTO_FULL_MAX ? 'full' : 'summary',
    isAuto: true,
    override: 'auto',
    threshold: PATTERNS_AUTO_FULL_MAX,
  }
}

export const tagPatternItem = (
  pattern: VanityPatternInput,
  index: number,
  groupLabelById?: ReadonlyMap<string, string>
): TaggedVanityPattern => {
  const rowId = pattern.id || `pat-${index}`
  const source: VanityPatternSource = resolvePatternSource(pattern)
  const targetGroupId = pattern.targetGroupId?.trim() || null
  const targetGroupLabel = targetGroupId
    ? ((groupLabelById?.get(targetGroupId) ?? pattern.targetGroupLabel?.trim()) || targetGroupId)
    : null
  const isEmpty = isPatternRowEmpty(pattern)
  const error = getPatternRowError(pattern, index)
  return {
    pattern: pattern.source === source ? pattern : { ...pattern, source },
    originalIndex: index,
    rowId,
    source,
    sourceAddress: pattern.sourceAddress?.trim() || null,
    targetGroupId,
    targetGroupLabel,
    isEmpty,
    error,
    isInvalid: Boolean(error),
  }
}

export const tagVanityPatterns = (
  patterns: readonly VanityPatternInput[],
  targetGroups: readonly VanityTargetGroup[] = []
): TaggedVanityPattern[] => {
  const groupLabelById = new Map<string, string>(targetGroups.map((g) => [g.id, g.label]))
  return patterns.map((pat, idx) => tagPatternItem(pat, idx, groupLabelById))
}

export interface PartitionedPatternSections {
  planItems: TaggedVanityPattern[]
  manualItems: TaggedVanityPattern[]
  invalidItems: TaggedVanityPattern[]
  emptyItems: TaggedVanityPattern[]
  invalidOrEmptyIndices: ReadonlySet<number>
}

export const partitionPatternSections = (tagged: readonly TaggedVanityPattern[]): PartitionedPatternSections => {
  const planItems: TaggedVanityPattern[] = []
  const manualItems: TaggedVanityPattern[] = []
  const invalidItems: TaggedVanityPattern[] = []
  const emptyItems: TaggedVanityPattern[] = []
  const invalidOrEmptyIndices = new Set<number>()

  for (const item of tagged) {
    if (item.isInvalid) {
      invalidItems.push(item)
      invalidOrEmptyIndices.add(item.originalIndex)
    } else if (item.isEmpty) {
      emptyItems.push(item)
      invalidOrEmptyIndices.add(item.originalIndex)
    } else if (item.source === 'plan') {
      planItems.push(item)
    } else {
      manualItems.push(item)
    }
  }
  return { planItems, manualItems, invalidItems, emptyItems, invalidOrEmptyIndices }
}

export const matchHasTargetOrPatternResults = (
  pattern: Pick<VanityPatternInput, 'id' | 'targetGroupId'>,
  index: number,
  results: readonly VanityMatchSummaryInput[],
  groupStatsById?: ReadonlyMap<string, TargetGroupStats>
): boolean => {
  const rowId = pattern.id || `pat-${index}`
  if (pattern.targetGroupId && (groupStatsById?.get(pattern.targetGroupId)?.hits ?? 0) > 0) return true
  return results.some((r) => r.targetQualified !== false && Boolean(r.matchedPatternIds?.includes(rowId)))
}

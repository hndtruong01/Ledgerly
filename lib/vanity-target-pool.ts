// lib/vanity-target-pool.ts — Pure shared target tracker for Target Groups (ALL, ANY shared-target, Min-K) and standalone patterns
import type { VanityTargetGroupMode } from '@/lib/vanity-rules'

export interface PoolTargetablePattern {
  id: string
  targetMatches?: number
  targetGroupId?: string
  targetGroupMode?: VanityTargetGroupMode
  targetGroupTargetMatches?: number
}

export interface TargetPoolTrackerState {
  perPatternHits: Record<string, number>
  perGroupHits: Record<string, number>
}

export const createTargetPoolTrackerState = (): TargetPoolTrackerState => ({
  perPatternHits: {},
  perGroupHits: {},
})

export const getGoalForStandalonePattern = (
  pat: Pick<PoolTargetablePattern, 'targetMatches'>,
  dropFulfilledPatterns: boolean
): number =>
  typeof pat.targetMatches === 'number' && pat.targetMatches > 0
    ? pat.targetMatches
    : dropFulfilledPatterns
      ? 1
      : 0

export const getGoalForTargetGroup = (
  members: readonly PoolTargetablePattern[],
  dropFulfilledPatterns: boolean
): number => {
  if (members.length === 0) return 0
  const explicitGroupGoal = members[0].targetGroupTargetMatches
  if (typeof explicitGroupGoal === 'number' && explicitGroupGoal > 0) return explicitGroupGoal
  let maxMemberGoal = 0
  for (const m of members) {
    if (typeof m.targetMatches === 'number' && m.targetMatches > maxMemberGoal) maxMemberGoal = m.targetMatches
  }
  if (maxMemberGoal > 0) return maxMemberGoal
  return dropFulfilledPatterns ? 1 : 0
}

export const hasAnyTargetGoals = (
  allPatterns: Iterable<PoolTargetablePattern>,
  dropFulfilledPatterns: boolean
): boolean => {
  if (dropFulfilledPatterns) return true
  for (const pat of allPatterns) {
    if (typeof pat.targetMatches === 'number' && pat.targetMatches > 0) return true
    if (typeof pat.targetGroupTargetMatches === 'number' && pat.targetGroupTargetMatches > 0) return true
  }
  return false
}

export const recordQualifiedPoolMatch = (
  state: TargetPoolTrackerState,
  matchedPatternIds: readonly string[],
  knownPatterns: ReadonlyMap<string, PoolTargetablePattern>,
  targetQualified: boolean | undefined
): void => {
  if (targetQualified === false) return
  const hitGroupIds = new Set<string>()
  for (const patId of matchedPatternIds) {
    state.perPatternHits[patId] = (state.perPatternHits[patId] ?? 0) + 1
    const pat = knownPatterns.get(patId)
    if (pat?.targetGroupId) hitGroupIds.add(pat.targetGroupId)
  }
  for (const gid of hitGroupIds) {
    state.perGroupHits[gid] = (state.perGroupHits[gid] ?? 0) + 1
  }
}

const groupMembersMap = (patterns: Iterable<PoolTargetablePattern>): Map<string, PoolTargetablePattern[]> => {
  const groups = new Map<string, PoolTargetablePattern[]>()
  for (const pat of patterns) {
    if (!pat.targetGroupId) continue
    const list = groups.get(pat.targetGroupId)
    if (list) list.push(pat)
    else groups.set(pat.targetGroupId, [pat])
  }
  return groups
}

export const areAllPoolTargetsSatisfied = (params: {
  allPatterns: Iterable<PoolTargetablePattern>
  state: TargetPoolTrackerState
  dropFulfilledPatterns: boolean
  seenAddressCount: number
  maxMatches: number
}): boolean => {
  const { allPatterns, state, dropFulfilledPatterns, seenAddressCount, maxMatches } = params
  if (!hasAnyTargetGoals(allPatterns, dropFulfilledPatterns)) return seenAddressCount >= maxMatches

  const groups = groupMembersMap(allPatterns)
  for (const [gid, members] of groups.entries()) {
    const goal = getGoalForTargetGroup(members, dropFulfilledPatterns)
    if (goal > 0 && (state.perGroupHits[gid] ?? 0) < goal) return false
  }
  for (const pat of allPatterns) {
    if (pat.targetGroupId) continue
    const goal = getGoalForStandalonePattern(pat, dropFulfilledPatterns)
    if (goal > 0 && (state.perPatternHits[pat.id] ?? 0) < goal) return false
  }
  return true
}

export const filterRemainingPoolPatterns = <T extends PoolTargetablePattern>(
  activePatterns: readonly T[],
  allPatterns: Iterable<PoolTargetablePattern>,
  state: TargetPoolTrackerState,
  dropFulfilledPatterns: boolean
): T[] => {
  if (!dropFulfilledPatterns) return [...activePatterns]
  const groups = groupMembersMap(allPatterns)
  const satisfiedGroupIds = new Set<string>()
  for (const [gid, members] of groups.entries()) {
    const goal = getGoalForTargetGroup(members, dropFulfilledPatterns)
    if (goal > 0 && (state.perGroupHits[gid] ?? 0) >= goal) satisfiedGroupIds.add(gid)
  }
  return activePatterns.filter((pat) => {
    if (pat.targetGroupId) return !satisfiedGroupIds.has(pat.targetGroupId)
    const goal = getGoalForStandalonePattern(pat, dropFulfilledPatterns)
    return goal <= 0 || (state.perPatternHits[pat.id] ?? 0) < goal
  })
}

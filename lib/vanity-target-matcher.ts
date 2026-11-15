// lib/vanity-target-matcher.ts — Two-level Target Group evaluator (All AND / Min-K / Save-Gate + Standalone OR) shared by workers and string verifier
import type {
  VanityPatternMatchResult,
  VanityPerPatternCounters,
  VanityTargetGroupEnforcement,
  VanityTargetGroupMode,
} from '@/lib/vanity-rules'

export interface TargetMatchablePattern {
  id: string; label: string; customLabel?: string; mode: string; caseSensitive: boolean
  sourceAddress?: string; patternKind?: string; batchTag?: string
  targetGroupId?: string; targetGroupLabel?: string
  targetGroupMode?: VanityTargetGroupMode; targetGroupMinRules?: number; targetGroupEnforcement?: VanityTargetGroupEnforcement
}

export interface SingleRuleEvalHit {
  label: string; highlightRanges: Array<[number, number]>
}

interface EvaluatedGroupOutcome {
  groupId: string; groupLabel: string; matchedRuleCount: number; totalGroupRules: number
  qualified: boolean; matchedIds: string[]; matchedLabels: string[]; matchedCustomLabels: string[]
  hasCustomLabel: boolean; highlightRanges: Array<[number, number]>
  sourceAddress?: string; patternKind?: string; batchTag?: string
}

const bumpTested = (counters: VanityPerPatternCounters | undefined, patId: string): void => {
  if (!counters) return
  if (!counters[patId]) counters[patId] = { tested: 0, hits: 0 }
  counters[patId].tested += 1
}

export const hasAnyTargetGroup = <T extends TargetMatchablePattern>(patterns: readonly T[]): boolean =>
  patterns.some((p) => Boolean(p.targetGroupId))

export const evaluateTargetGroupsAndStandalone = <T extends TargetMatchablePattern>(
  patterns: readonly T[],
  evalSingle: (pat: T) => SingleRuleEvalHit | null,
  counters?: VanityPerPatternCounters,
): VanityPatternMatchResult | null => {
  const groups = new Map<string, T[]>()
  const standalone: T[] = []
  for (const p of patterns) {
    if (p.targetGroupId) {
      const list = groups.get(p.targetGroupId)
      if (list) list.push(p)
      else groups.set(p.targetGroupId, [p])
    } else {
      standalone.push(p)
    }
  }

  const qualifiedGroups: EvaluatedGroupOutcome[] = []
  const unqualifiedGateGroups: EvaluatedGroupOutcome[] = []

  for (const [groupId, members] of groups.entries()) {
    const mode: VanityTargetGroupMode = members[0].targetGroupMode ?? 'and-all'
    const enforcement: VanityTargetGroupEnforcement = members[0].targetGroupEnforcement ?? 'worker'
    const total = members.length
    const req = mode === 'and-all' ? total : Math.max(1, Math.min(total, members[0].targetGroupMinRules ?? 2))
    const groupLabel = members[0].targetGroupLabel?.trim() || groupId

    const matchedIds: string[] = []
    const matchedLabels: string[] = []
    const matchedCustomLabels: string[] = []
    const highlightRanges: Array<[number, number]> = []
    let hasCustomLabel = false
    let sourceAddress: string | undefined
    let patternKind: string | undefined
    let batchTag: string | undefined

    for (let i = 0; i < total; i += 1) {
      const pat = members[i]
      const patId = pat.id || `pat-${i}`
      bumpTested(counters, patId)
      const hit = evalSingle(pat)
      if (hit) {
        matchedIds.push(patId)
        matchedLabels.push(hit.label)
        const cleanCustom = pat.customLabel?.trim()
        if (cleanCustom) { hasCustomLabel = true; matchedCustomLabels.push(cleanCustom) }
        else matchedCustomLabels.push(hit.label)
        for (const r of hit.highlightRanges) highlightRanges.push(r)
        if (!sourceAddress && pat.sourceAddress) sourceAddress = pat.sourceAddress
        if (!patternKind) patternKind = pat.patternKind ?? pat.mode
        if (!batchTag && pat.batchTag) batchTag = pat.batchTag
      } else if (enforcement === 'worker') {
        if (mode === 'and-all') break
        const remaining = total - 1 - i
        if (matchedIds.length + remaining < req) break
      }
    }

    const qualified = matchedIds.length >= req
    if (!qualified && (enforcement === 'worker' || matchedIds.length === 0)) continue

    const outcome: EvaluatedGroupOutcome = {
      groupId, groupLabel, matchedRuleCount: matchedIds.length, totalGroupRules: total,
      qualified, matchedIds, matchedLabels, matchedCustomLabels, hasCustomLabel, highlightRanges,
      sourceAddress, patternKind, batchTag,
    }
    if (qualified) qualifiedGroups.push(outcome)
    else unqualifiedGateGroups.push(outcome)
  }

  const standaloneIds: string[] = []
  const standaloneLabels: string[] = []
  const standaloneCustomLabels: string[] = []
  const standaloneRanges: Array<[number, number]> = []
  let standaloneHasCustom = false
  let sSource: string | undefined
  let sKind: string | undefined
  let sBatch: string | undefined

  for (let i = 0; i < standalone.length; i += 1) {
    const pat = standalone[i]
    const patId = pat.id || `pat-${i}`
    bumpTested(counters, patId)
    const hit = evalSingle(pat)
    if (!hit) continue
    standaloneIds.push(patId)
    standaloneLabels.push(hit.label)
    const cleanCustom = pat.customLabel?.trim()
    if (cleanCustom) { standaloneHasCustom = true; standaloneCustomLabels.push(cleanCustom) }
    else standaloneCustomLabels.push(hit.label)
    for (const r of hit.highlightRanges) standaloneRanges.push(r)
    if (!sSource && pat.sourceAddress) sSource = pat.sourceAddress
    if (!sKind) sKind = pat.patternKind ?? pat.mode
    if (!sBatch && pat.batchTag) sBatch = pat.batchTag
  }

  if (qualifiedGroups.length > 0 || standaloneIds.length > 0) {
    const allIds: string[] = []
    const allLabels: string[] = []
    const allCustomLabels: string[] = []
    const allRanges: Array<[number, number]> = []
    let anyCustom = standaloneHasCustom

    for (const g of qualifiedGroups) {
      allIds.push(...g.matchedIds)
      allLabels.push(...g.matchedLabels)
      allCustomLabels.push(...g.matchedCustomLabels)
      allRanges.push(...g.highlightRanges)
      if (g.hasCustomLabel) anyCustom = true
    }
    allIds.push(...standaloneIds)
    allLabels.push(...standaloneLabels)
    allCustomLabels.push(...standaloneCustomLabels)
    allRanges.push(...standaloneRanges)

    if (counters) for (const id of allIds) if (counters[id]) counters[id].hits += 1
    const primary = qualifiedGroups[0]
    return {
      label: allLabels.join(' + '),
      ...(anyCustom ? { customLabel: allCustomLabels.join(' + ') } : {}),
      matchedPatternIds: allIds, matchedLabels: allLabels, matchedCustomLabels: allCustomLabels, highlightRanges: allRanges,
      ...(primary ? {
        targetGroupId: primary.groupId, targetGroupLabel: primary.groupLabel,
        matchedRuleCount: primary.matchedRuleCount, totalGroupRules: primary.totalGroupRules, targetQualified: true,
      } : { targetQualified: true }),
      ...(primary?.sourceAddress ?? sSource ? { sourceAddress: primary?.sourceAddress ?? sSource } : {}),
      ...(primary?.patternKind ?? sKind ? { patternKind: primary?.patternKind ?? sKind } : {}),
      ...(primary?.batchTag ?? sBatch ? { batchTag: primary?.batchTag ?? sBatch } : {}),
    }
  }

  if (unqualifiedGateGroups.length > 0) {
    const best = unqualifiedGateGroups.sort((a, b) => b.matchedRuleCount - a.matchedRuleCount)[0]
    if (counters) for (const id of best.matchedIds) if (counters[id]) counters[id].hits += 1
    return {
      label: best.matchedLabels.join(' + '),
      ...(best.hasCustomLabel ? { customLabel: best.matchedCustomLabels.join(' + ') } : {}),
      matchedPatternIds: best.matchedIds, matchedLabels: best.matchedLabels,
      matchedCustomLabels: best.matchedCustomLabels, highlightRanges: best.highlightRanges,
      targetGroupId: best.groupId, targetGroupLabel: best.groupLabel,
      matchedRuleCount: best.matchedRuleCount, totalGroupRules: best.totalGroupRules, targetQualified: false,
      ...(best.sourceAddress ? { sourceAddress: best.sourceAddress } : {}),
      ...(best.patternKind ? { patternKind: best.patternKind } : {}),
      ...(best.batchTag ? { batchTag: best.batchTag } : {}),
    }
  }

  return null
}

export interface DigestCompiledLike {
  id: string
  raw: {
    targetGroupId?: string
    targetGroupMode?: VanityTargetGroupMode
    targetGroupMinRules?: number
    targetGroupEnforcement?: VanityTargetGroupEnforcement
  }
}

export const shouldCheckDigestCandidateWithTargets = <C extends DigestCompiledLike>(
  compiled: readonly C[],
  checkOne: (cp: C) => boolean,
  counters: VanityPerPatternCounters,
): boolean => {
  const groups = new Map<string, C[]>()
  const standalone: C[] = []
  for (const cp of compiled) {
    const gid = cp.raw.targetGroupId
    if (gid) {
      const list = groups.get(gid)
      if (list) list.push(cp)
      else groups.set(gid, [cp])
    } else {
      standalone.push(cp)
    }
  }

  let anyHit = false
  for (const members of groups.values()) {
    const mode: VanityTargetGroupMode = members[0].raw.targetGroupMode ?? 'and-all'
    const enforcement: VanityTargetGroupEnforcement = members[0].raw.targetGroupEnforcement ?? 'worker'
    const total = members.length
    const req = mode === 'and-all' ? total : Math.max(1, Math.min(total, members[0].raw.targetGroupMinRules ?? 2))

    let hits = 0
    for (let i = 0; i < total; i += 1) {
      const cp = members[i]
      bumpTested(counters, cp.id)
      if (checkOne(cp)) {
        hits += 1
        if (enforcement === 'save-gate') { anyHit = true; break }
        if (hits >= req) { anyHit = true; break }
      } else if (enforcement === 'worker') {
        if (mode === 'and-all') break
        if (hits + (total - 1 - i) < req) break
      }
    }
  }

  if (anyHit) return true
  for (let i = 0; i < standalone.length; i += 1) {
    const cp = standalone[i]
    bumpTested(counters, cp.id)
    if (checkOne(cp)) return true
  }
  return false
}

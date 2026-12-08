// lib/vanity-patterns-stats.ts — Pure per-group statistics and result-float sorting for collapsible Vanity UI
import type { CompiledVanityPattern, VanityPatternInput, VanityPatternSource, VanityPerPatternCounters, VanityTargetGroup, VanityTargetGroupEnforcement, VanityTargetGroupMode } from '@/lib/vanity-rules'

export type TargetGroupStatus = 'searching' | 'done' | 'idle'

export interface VanityMatchSummaryInput {
  id: string
  address: string
  matchedPattern: string
  matchedLabel?: string
  matchedLabels?: string[]
  matchedPatternIds?: string[]
  attempts: number
  elapsedMs: number
  foundAtMs?: number
  targetGroupId?: string
  targetGroupLabel?: string
  targetQualified?: boolean
  sourceAddress?: string
  patternKind?: string
  highlightRanges?: Array<[number, number]>
}

export interface TaggedVanityPattern {
  pattern: VanityPatternInput
  originalIndex: number
  rowId: string
  source: VanityPatternSource
  sourceAddress: string | null
  targetGroupId: string | null
  targetGroupLabel: string | null
  isEmpty: boolean
  error: string | null
  isInvalid: boolean
}

export interface TargetGroupStats {
  groupId: string
  label: string
  mode: VanityTargetGroupMode
  enforcement: VanityTargetGroupEnforcement
  status: TargetGroupStatus
  hits: number
  target: number
  hasExplicitTarget: boolean
  progress: number
  lastHitAtMs: number | null
  matchedPatternLabels: string[]
  patternCount: number
  activePatternCount: number
  hasResults: boolean
}

const resolvePatternDisplayLabel = (pat: VanityPatternInput, idx: number, compiled?: CompiledVanityPattern): string => {
  if (pat.label?.trim()) return pat.label.trim()
  if (compiled?.label) return compiled.label
  const mode = pat.mode ?? 'prefix'
  if (mode === 'prefix' && pat.prefix) return `0x${pat.prefix}…`
  if (mode === 'suffix' && pat.suffix) return `…${pat.suffix}`
  if (mode === 'both') return `0x${pat.prefix}…${pat.suffix}`
  return `Pattern #${idx + 1}`
}

export const computeTargetGroupStats = (params: {
  patterns: readonly VanityPatternInput[]
  targetGroups: readonly VanityTargetGroup[]
  compiledById?: ReadonlyMap<string, CompiledVanityPattern>
  patternStats?: VanityPerPatternCounters
  results?: readonly VanityMatchSummaryInput[]
  isRunning?: boolean
  defaultGroupTarget?: number
}): TargetGroupStats[] => {
  const { patterns, targetGroups, compiledById, patternStats = {}, results = [], isRunning = false, defaultGroupTarget = 1 } = params
  const membersByGroup = new Map<string, Array<{ pat: VanityPatternInput; idx: number; rowId: string }>>()
  const groupDefs = new Map<string, VanityTargetGroup>()
  const orderedIds: string[] = []

  for (const g of targetGroups) {
    groupDefs.set(g.id, g)
    membersByGroup.set(g.id, [])
    orderedIds.push(g.id)
  }
  for (let i = 0; i < patterns.length; i += 1) {
    const p = patterns[i]
    const gid = p.targetGroupId?.trim()
    if (!gid) continue
    if (!groupDefs.has(gid)) {
      groupDefs.set(gid, { id: gid, label: p.targetGroupLabel?.trim() || gid, mode: 'and-all', minRules: 2, enforcement: 'worker' })
      membersByGroup.set(gid, [])
      orderedIds.push(gid)
    }
    membersByGroup.get(gid)?.push({ pat: p, idx: i, rowId: p.id || `pat-${i}` })
  }

  const resultsByGroup = new Map<string, VanityMatchSummaryInput[]>()
  for (const r of results) {
    if (!r.targetGroupId || r.targetQualified === false) continue
    const list = resultsByGroup.get(r.targetGroupId)
    if (list) list.push(r)
    else resultsByGroup.set(r.targetGroupId, [r])
  }

  return orderedIds.map((gid) => {
    const def = groupDefs.get(gid)!
    const members = membersByGroup.get(gid) ?? []
    const activeMembers = members.filter((m) => !m.pat.disabled)
    const groupResults = resultsByGroup.get(gid) ?? []
    const memberTargets = members.map((m) => m.pat.targetMatches ?? 0).filter((t) => t > 0)
    const hasExplicitTarget = Boolean(def.targetMatches && def.targetMatches > 0) || memberTargets.length > 0
    const target = def.targetMatches && def.targetMatches > 0
      ? def.targetMatches
      : memberTargets.length > 0 ? Math.max(...memberTargets) : Math.max(1, defaultGroupTarget)

    let counterHits = 0
    if (groupResults.length === 0 && activeMembers.length > 0) {
      const memberHits = activeMembers.map((m) => patternStats[m.rowId]?.hits ?? 0)
      counterHits = def.mode === 'and-all' ? Math.min(...memberHits) : memberHits.reduce((a, b) => a + b, 0)
    }
    const hits = groupResults.length > 0 ? groupResults.length : counterHits
    const progress = target > 0 ? Math.min(1, hits / target) : hits > 0 ? 1 : 0

    let lastHitAtMs: number | null = null
    const matchedLabelsSet = new Set<string>()
    for (const r of groupResults) {
      const ts = typeof r.foundAtMs === 'number' && Number.isFinite(r.foundAtMs) ? r.foundAtMs : r.elapsedMs
      if (lastHitAtMs === null || ts > lastHitAtMs) lastHitAtMs = ts
      if (r.matchedLabels && r.matchedLabels.length > 0) {
        for (const lbl of r.matchedLabels) if (lbl.trim()) matchedLabelsSet.add(lbl.trim())
      } else if (r.matchedLabel?.trim()) {
        matchedLabelsSet.add(r.matchedLabel.trim())
      } else if (r.matchedPattern.trim()) {
        matchedLabelsSet.add(r.matchedPattern.trim())
      }
    }
    for (const m of members) {
      if ((patternStats[m.rowId]?.hits ?? 0) > 0) {
        matchedLabelsSet.add(resolvePatternDisplayLabel(m.pat, m.idx, compiledById?.get(m.rowId)))
      }
    }

    const done = hasExplicitTarget ? hits >= target : false
    const status: TargetGroupStatus = done ? 'done' : (isRunning && activeMembers.length > 0 ? 'searching' : 'idle')
    return {
      groupId: gid, label: def.label, mode: def.mode, enforcement: def.enforcement, status,
      hits, target, hasExplicitTarget, progress, lastHitAtMs,
      matchedPatternLabels: Array.from(matchedLabelsSet),
      patternCount: members.length, activePatternCount: activeMembers.length, hasResults: hits > 0,
    }
  })
}

export const sortGroupStatsResultsFirst = (stats: readonly TargetGroupStats[]): TargetGroupStats[] =>
  stats
    .map((s, order) => ({ s, order }))
    .sort((a, b) => {
      const aHas = a.s.hits > 0 ? 1 : 0
      const bHas = b.s.hits > 0 ? 1 : 0
      if (aHas !== bHas) return bHas - aHas
      if (aHas && bHas) {
        const aTime = a.s.lastHitAtMs ?? -1
        const bTime = b.s.lastHitAtMs ?? -1
        if (aTime !== bTime) return bTime - aTime
        if (a.s.hits !== b.s.hits) return b.s.hits - a.s.hits
      }
      return a.order - b.order
    })
    .map((x) => x.s)

// lib/vanity-plan-summaries.ts — Compact Address Plan entry summary aggregator for collapsible summary cards
import { formatShortPlanAddress } from '@/lib/vanity-plan/build-plan'
import { computePatternPositionCount, formatDurationSeconds } from '@/lib/vanity-positions'
import type { CompiledVanityPattern, VanityPerPatternCounters } from '@/lib/vanity-rules'
import type { TaggedVanityPattern, TargetGroupStats, TargetGroupStatus, VanityMatchSummaryInput } from '@/lib/vanity-patterns-stats'

export interface PlanEntrySummary {
  sourceAddress: string
  sourceShort: string
  label: string
  enabledKinds: string[]
  patternCount: number
  activePatternCount: number
  hardestTries: number
  difficultyLabel: string
  targetGroupId: string | null
  status: TargetGroupStatus
  hits: number
  target: number
  progress: number
  hasResults: boolean
  items: TaggedVanityPattern[]
}

export const buildPlanEntrySummaries = (params: {
  taggedPatterns: readonly TaggedVanityPattern[]
  groupStatsById: ReadonlyMap<string, TargetGroupStats>
  compiledById?: ReadonlyMap<string, CompiledVanityPattern>
  patternStats?: VanityPerPatternCounters
  results?: readonly VanityMatchSummaryInput[]
  effectiveSpeed?: number
  isRunning?: boolean
}): PlanEntrySummary[] => {
  const { taggedPatterns, groupStatsById, compiledById, patternStats = {}, results = [], effectiveSpeed = 45_000, isRunning = false } = params
  const byAddr = new Map<string, TaggedVanityPattern[]>()
  const order: string[] = []
  for (const item of taggedPatterns) {
    if (item.source !== 'plan') continue
    const key = (item.sourceAddress ?? item.targetGroupLabel ?? `group:${item.targetGroupId ?? item.rowId}`).toLowerCase()
    const list = byAddr.get(key)
    if (list) list.push(item)
    else { byAddr.set(key, [item]); order.push(key) }
  }

  return order.map((key) => {
    const items = byAddr.get(key) ?? []
    const first = items[0]
    const rawAddr = first?.sourceAddress ?? first?.targetGroupLabel ?? key
    const shortAddr = /^0x[0-9a-fA-F]{40}$/.test(rawAddr) ? formatShortPlanAddress(rawAddr) : rawAddr
    const kindList: string[] = []
    const kindSeen = new Set<string>()
    let activeCount = 0
    let hardestTries = 1
    let sumRowHits = 0
    let rowTarget = 1
    let customName: string | undefined

    for (const it of items) {
      const k = it.pattern.patternKind ?? it.pattern.mode ?? 'prefix'
      if (!kindSeen.has(k)) { kindSeen.add(k); kindList.push(k) }
      if (!it.pattern.disabled) activeCount += 1
      const c = compiledById?.get(it.rowId)
      const tries = c ? c.oddsOneIn : Math.pow(16, Math.max(1, computePatternPositionCount(it.pattern)))
      if (tries > hardestTries) hardestTries = tries
      sumRowHits += patternStats[it.rowId]?.hits ?? 0
      if (it.pattern.targetMatches && it.pattern.targetMatches > rowTarget) rowTarget = it.pattern.targetMatches
      if (!customName && it.targetGroupLabel && !it.targetGroupLabel.startsWith('0x')) customName = it.targetGroupLabel
    }

    const gid = first?.targetGroupId ?? null
    const gStat = gid ? groupStatsById.get(gid) : undefined
    const matchingResults = results.filter((r) => (r.sourceAddress && r.sourceAddress.toLowerCase() === rawAddr.toLowerCase()) || (gid && r.targetGroupId === gid && r.targetQualified !== false))
    const hits = gStat ? gStat.hits : matchingResults.length > 0 ? matchingResults.length : sumRowHits
    const target = gStat ? gStat.target : rowTarget
    const status: TargetGroupStatus = gStat ? gStat.status : hits >= target ? 'done' : isRunning && activeCount > 0 ? 'searching' : 'idle'
    const progress = target > 0 ? Math.min(1, hits / target) : hits > 0 ? 1 : 0
    const etaSec = hardestTries / Math.max(1, effectiveSpeed)

    return {
      sourceAddress: rawAddr, sourceShort: shortAddr, label: customName || shortAddr,
      enabledKinds: kindList, patternCount: items.length, activePatternCount: activeCount,
      hardestTries, difficultyLabel: `~${formatDurationSeconds(etaSec)}`,
      targetGroupId: gid, status, hits, target, progress, hasResults: hits > 0, items,
    }
  })
}

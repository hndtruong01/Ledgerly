// lib/vanity-found-matches.ts — Non-secret Found Match card mapper, target-group bucketing, and list windowing helpers
import { computeMatchHighlightRanges } from '@/lib/vanity-match-highlight'
import type { TargetGroupStats, VanityMatchSummaryInput } from '@/lib/vanity-patterns-stats'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'

export interface FoundMatchCardData {
  id: string
  address: string
  highlightRanges: Array<[number, number]>
  groupId: string
  groupName: string
  matchedPatternLabel: string
  matchedLabels: string[]
  attempts: number
  elapsedMs: number
  isNew: boolean
  patternKind?: string
  sourceAddress?: string
}

export interface FoundMatchGroupBucket {
  groupId: string
  groupName: string
  hitCount: number
  unseenCount: number
  latestTimeMs: number
  cards: FoundMatchCardData[]
}

export type FoundVirtualItem =
  | { kind: 'header'; key: string; groupId: string; groupName: string; hitCount: number; unseenCount: number }
  | { kind: 'card'; key: string; card: FoundMatchCardData }

export interface FoundWindowSlice {
  visibleItems: FoundVirtualItem[]
  startIndex: number
  endIndex: number
  topSpacerPx: number
  bottomSpacerPx: number
  totalHeightPx: number
}

export const FOUND_WINDOW_THRESHOLD = 16
export const FOUND_ITEM_HEIGHT_PX = 76

const normalizeLabelList = (match: VanityMatchSummaryInput): string[] => {
  const out: string[] = []
  const seen = new Set<string>()
  const push = (raw: string | undefined): void => {
    const clean = raw?.trim()
    if (!clean || seen.has(clean)) return
    seen.add(clean)
    out.push(clean)
  }
  if (match.matchedLabels && match.matchedLabels.length > 0) {
    for (const lbl of match.matchedLabels) push(lbl)
  }
  push(match.matchedLabel)
  if (out.length === 0) push(match.matchedPattern)
  if (out.length === 0) push('Matched pattern')
  return out
}

const resolveContributingPatterns = (
  match: VanityMatchSummaryInput,
  patternsById: ReadonlyMap<string, VanityPatternInput>,
  allPatterns: readonly VanityPatternInput[]
): VanityPatternInput[] => {
  const out: VanityPatternInput[] = []
  if (match.matchedPatternIds && match.matchedPatternIds.length > 0) {
    for (const pid of match.matchedPatternIds) {
      const found = patternsById.get(pid)
      if (found) out.push(found)
    }
  }
  if (out.length > 0) return out
  if (match.targetGroupId) {
    return allPatterns.filter((p) => p.targetGroupId === match.targetGroupId && !p.disabled)
  }
  const needle = match.matchedPattern.trim().toLowerCase()
  return allPatterns.filter((p) => {
    if (p.disabled) return false
    const lbl = p.label?.trim().toLowerCase()
    const pre = p.prefix.trim().toLowerCase()
    const suf = p.suffix.trim().toLowerCase()
    return (lbl && lbl === needle) || (pre && pre === needle) || (suf && suf === needle)
  })
}

export const toSafeFoundMatchCardData = (
  match: VanityMatchSummaryInput,
  patterns: readonly VanityPatternInput[],
  groupLabelById: ReadonlyMap<string, string>,
  seenIds: ReadonlySet<string>
): FoundMatchCardData => {
  const patternsById = new Map<string, VanityPatternInput>()
  for (let i = 0; i < patterns.length; i += 1) {
    patternsById.set(patterns[i].id || `pat-${i}`, patterns[i])
  }
  const matchedPats = resolveContributingPatterns(match, patternsById, patterns)
  const computedRanges = matchedPats.length > 0 ? computeMatchHighlightRanges(match.address, matchedPats) : []
  const fallbackRanges: Array<[number, number]> = (match.highlightRanges ?? [])
    .filter((r) => Array.isArray(r) && r.length >= 2 && Number.isFinite(r[0]) && Number.isFinite(r[1]) && r[1] > r[0])
    .map((r) => [Math.floor(r[0]), Math.floor(r[1])])
  const highlightRanges = computedRanges.length > 0 ? computedRanges : fallbackRanges

  const groupId = match.targetGroupId?.trim() || 'ungrouped'
  const groupName = groupId === 'ungrouped'
    ? 'Standalone'
    : (groupLabelById.get(groupId) || match.targetGroupLabel?.trim() || groupId)
  const matchedLabels = normalizeLabelList(match)

  return {
    id: match.id,
    address: match.address,
    highlightRanges,
    groupId,
    groupName,
    matchedPatternLabel: matchedLabels.join(' + '),
    matchedLabels,
    attempts: match.attempts,
    elapsedMs: match.elapsedMs,
    isNew: !seenIds.has(match.id),
    ...(match.patternKind ? { patternKind: match.patternKind } : {}),
    ...(match.sourceAddress ? { sourceAddress: match.sourceAddress } : {}),
  }
}

export const buildFoundMatchGroups = (params: {
  results: readonly VanityMatchSummaryInput[]
  patterns?: readonly VanityPatternInput[]
  targetGroups?: readonly VanityTargetGroup[]
  groupStats?: readonly TargetGroupStats[]
  seenIds?: ReadonlySet<string>
  onlyHasResults?: boolean
}): FoundMatchGroupBucket[] => {
  const { results, patterns = [], targetGroups = [], groupStats = [], seenIds = new Set<string>(), onlyHasResults = false } = params
  const groupLabelById = new Map<string, string>(targetGroups.map((g) => [g.id, g.label]))
  for (const s of groupStats) {
    if (!groupLabelById.has(s.groupId)) groupLabelById.set(s.groupId, s.label)
  }

  const buckets = new Map<string, FoundMatchGroupBucket>()
  for (const match of results) {
    if (match.targetQualified === false && onlyHasResults) continue
    const card = toSafeFoundMatchCardData(match, patterns, groupLabelById, seenIds)
    const timeMs = typeof match.foundAtMs === 'number' && Number.isFinite(match.foundAtMs) ? match.foundAtMs : match.elapsedMs
    const existing = buckets.get(card.groupId)
    if (existing) {
      existing.cards.push(card)
      existing.hitCount += 1
      if (card.isNew) existing.unseenCount += 1
      if (timeMs > existing.latestTimeMs) existing.latestTimeMs = timeMs
    } else {
      buckets.set(card.groupId, {
        groupId: card.groupId,
        groupName: card.groupName,
        hitCount: 1,
        unseenCount: card.isNew ? 1 : 0,
        latestTimeMs: timeMs,
        cards: [card],
      })
    }
  }

  return Array.from(buckets.values()).sort((a, b) => {
    if (a.groupId === 'ungrouped' && b.groupId !== 'ungrouped') return 1
    if (b.groupId === 'ungrouped' && a.groupId !== 'ungrouped') return -1
    if (b.latestTimeMs !== a.latestTimeMs) return b.latestTimeMs - a.latestTimeMs
    return b.hitCount - a.hitCount
  })
}

export const flattenFoundMatchGroups = (buckets: readonly FoundMatchGroupBucket[]): FoundVirtualItem[] => {
  const items: FoundVirtualItem[] = []
  for (const b of buckets) {
    items.push({ kind: 'header', key: `hdr:${b.groupId}`, groupId: b.groupId, groupName: b.groupName, hitCount: b.hitCount, unseenCount: b.unseenCount })
    for (const card of b.cards) items.push({ kind: 'card', key: `card:${card.id}`, card })
  }
  return items
}

export const computeFoundWindow = (
  items: readonly FoundVirtualItem[], scrollTop: number, viewportHeightPx: number = 380, rowHeightPx: number = FOUND_ITEM_HEIGHT_PX, overscan: number = 4
): FoundWindowSlice => {
  const total = items.length
  if (total <= FOUND_WINDOW_THRESHOLD) {
    return { visibleItems: [...items], startIndex: 0, endIndex: total, topSpacerPx: 0, bottomSpacerPx: 0, totalHeightPx: total * rowHeightPx }
  }
  const safeRow = Math.max(24, rowHeightPx)
  const startIndex = Math.max(0, Math.floor(Math.max(0, scrollTop) / safeRow) - overscan)
  const visibleCount = Math.ceil(Math.max(safeRow, viewportHeightPx) / safeRow) + overscan * 2
  const endIndex = Math.min(total, startIndex + visibleCount)
  return {
    visibleItems: items.slice(startIndex, endIndex), startIndex, endIndex,
    topSpacerPx: startIndex * safeRow, bottomSpacerPx: Math.max(0, (total - endIndex) * safeRow), totalHeightPx: total * safeRow,
  }
}

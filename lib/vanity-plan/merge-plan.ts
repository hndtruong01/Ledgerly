// lib/vanity-plan/merge-plan.ts — Pure helper to append Address Plan patterns & target groups into existing Vanity rows up to MAX_VANITY_PATTERNS
import { serializeFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityTargetGroup } from '@/lib/vanity-rules'

export interface MergePlanPatternsResult {
  patterns: VanityPatternInput[]
  targetGroups: VanityTargetGroup[]
  addedCount: number
  skippedDuplicates: number
  capped: boolean
}

const isSingleEmptyPlaceholder = (rows: readonly VanityPatternInput[]): boolean => {
  if (rows.length !== 1) return false
  const first = rows[0]
  if (!first) return false
  return (
    !(first.prefix || '').trim()
    && !(first.suffix || '').trim()
    && first.mode !== 'palindrome-anywhere'
    && (!first.charCounts || first.charCounts.length === 0)
    && (!first.fixedPositions || Object.keys(first.fixedPositions).length === 0)
  )
}

const patternDedupeKey = (p: VanityPatternInput): string => {
  const mode = p.mode ?? 'prefix'
  const pre = (p.prefix || '').trim().toLowerCase()
  const suf = (p.suffix || '').trim().toLowerCase()
  const fix = p.fixedPositions ? serializeFixedPositionsSpec(p.fixedPositions).toLowerCase() : ''
  return `${mode}|${pre}|${suf}|${fix}|${p.length ?? 0}|${Boolean(p.caseSensitive)}`
}

export const mergePlanPatternsIntoRows = (params: {
  existingPatterns: readonly VanityPatternInput[]
  existingGroups: readonly VanityTargetGroup[]
  incomingPatterns: readonly VanityPatternInput[]
  incomingGroups?: readonly VanityTargetGroup[]
  maxPatterns?: number
}): MergePlanPatternsResult => {
  const maxPatterns = params.maxPatterns ?? MAX_VANITY_PATTERNS
  const basePatterns = isSingleEmptyPlaceholder(params.existingPatterns) ? [] : [...params.existingPatterns]
  const seenKeys = new Set<string>(basePatterns.map(patternDedupeKey))
  const usedIds = new Set<string>(basePatterns.map((p) => p.id))
  const merged = [...basePatterns]
  let addedCount = 0
  let skippedDuplicates = 0
  let capped = false

  for (let i = 0; i < params.incomingPatterns.length; i += 1) {
    const item = params.incomingPatterns[i]
    if (!item) continue
    const key = patternDedupeKey(item)
    if (seenKeys.has(key)) {
      skippedDuplicates += 1
      continue
    }
    if (merged.length >= maxPatterns) {
      capped = true
      break
    }
    let id = item.id || `plan-add-${merged.length}`
    let suffix = 1
    while (usedIds.has(id)) {
      id = `${item.id || 'plan-add'}-${suffix}`
      suffix += 1
    }
    seenKeys.add(key)
    usedIds.add(id)
    merged.push({ ...item, id })
    addedCount += 1
  }

  const groupById = new Map<string, VanityTargetGroup>(params.existingGroups.map((g) => [g.id, g]))
  for (const g of params.incomingGroups ?? []) {
    if (!groupById.has(g.id)) groupById.set(g.id, g)
  }

  return {
    patterns: merged,
    targetGroups: Array.from(groupById.values()),
    addedCount,
    skippedDuplicates,
    capped,
  }
}

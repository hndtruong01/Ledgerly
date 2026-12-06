// lib/vanity-bulk-actions.ts — Pure capped bulk-paste append, filtered multi-select, delete, duplicate, move-to-group, and enable/disable state helpers
import type { IndexedPatternItem } from '@/lib/vanity-pattern-list-helpers'
import { MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityTargetGroup } from '@/lib/vanity-rules'
import { extractLabelGroupKey } from '@/lib/vanity-target-groups'
import { createNewTargetGroup } from '@/lib/vanity-target-ui-actions'

const makeUniqueId = (prefix: string, idx: number, salt: number): string => `${prefix}-${salt}-${idx}`

export const appendBulkParsedPatterns = (
  existing: readonly VanityPatternInput[],
  validPatterns: readonly VanityPatternInput[],
  maxCap: number = MAX_VANITY_PATTERNS,
): { nextPatterns: VanityPatternInput[]; addedCount: number; skippedOverCap: number } => {
  const remaining = Math.max(0, maxCap - existing.length)
  const slice = validPatterns.slice(0, remaining)
  const salt = Date.now()
  const nextEntries = slice.map((p, i) => ({ ...p, id: makeUniqueId('pat', existing.length + i, salt) }))
  return {
    nextPatterns: [...existing, ...nextEntries],
    addedCount: nextEntries.length,
    skippedOverCap: Math.max(0, validPatterns.length - nextEntries.length),
  }
}

export const toggleSelectFilteredRows = (
  currentSelected: ReadonlySet<string>,
  filteredItems: readonly IndexedPatternItem[],
): Set<string> => {
  const next = new Set<string>(currentSelected)
  if (filteredItems.length === 0) return next
  const allFilteredSelected = filteredItems.every((it) => next.has(it.rowId))
  if (allFilteredSelected) {
    for (const it of filteredItems) next.delete(it.rowId)
  } else {
    for (const it of filteredItems) next.add(it.rowId)
  }
  return next
}

export const bulkDeleteSelectedPatterns = (
  patterns: readonly VanityPatternInput[],
  selectedIds: ReadonlySet<string>,
): { nextPatterns: VanityPatternInput[]; deletedCount: number } => {
  let deletedCount = 0
  const nextPatterns = patterns.filter((p, idx) => {
    const id = p.id || `pat-${idx}`
    if (selectedIds.has(id)) {
      deletedCount += 1
      return false
    }
    return true
  })
  return { nextPatterns, deletedCount }
}

export const bulkDuplicateSelectedPatterns = (
  patterns: readonly VanityPatternInput[],
  selectedIds: ReadonlySet<string>,
  maxCap: number = MAX_VANITY_PATTERNS,
): { nextPatterns: VanityPatternInput[]; duplicatedCount: number; skippedOverCap: number } => {
  const salt = Date.now()
  const nextPatterns: VanityPatternInput[] = []
  let remaining = Math.max(0, maxCap - patterns.length)
  let duplicatedCount = 0
  let skippedOverCap = 0

  for (let i = 0; i < patterns.length; i += 1) {
    const p = patterns[i]
    const id = p.id || `pat-${i}`
    nextPatterns.push(p)
    if (!selectedIds.has(id)) continue
    if (remaining > 0) {
      remaining -= 1
      duplicatedCount += 1
      nextPatterns.push({ ...p, id: makeUniqueId('dup', i, salt) })
    } else {
      skippedOverCap += 1
    }
  }
  return { nextPatterns, duplicatedCount, skippedOverCap }
}

export const bulkMoveSelectedToGroup = (
  patterns: readonly VanityPatternInput[],
  groups: readonly VanityTargetGroup[],
  selectedIds: ReadonlySet<string>,
  selectionValue: string,
): { nextPatterns: VanityPatternInput[]; nextGroups: VanityTargetGroup[]; movedCount: number } => {
  let nextGroups = [...groups]
  let groupId: string | undefined
  let groupLabel: string | undefined

  if (selectionValue === '__new__') {
    const firstSelected = patterns.find((p, i) => selectedIds.has(p.id || `pat-${i}`))
    const created = createNewTargetGroup(nextGroups, extractLabelGroupKey(firstSelected?.label) ?? undefined)
    if (!created.created) return { nextPatterns: [...patterns], nextGroups, movedCount: 0 }
    nextGroups = created.targetGroups
    groupId = created.created.id
    groupLabel = created.created.label
  } else if (selectionValue) {
    const found = nextGroups.find((g) => g.id === selectionValue)
    if (!found) return { nextPatterns: [...patterns], nextGroups, movedCount: 0 }
    groupId = found.id
    groupLabel = found.label
  }

  let movedCount = 0
  const nextPatterns = patterns.map((p, i) => {
    const id = p.id || `pat-${i}`
    if (!selectedIds.has(id)) return p
    movedCount += 1
    return { ...p, targetGroupId: groupId, targetGroupLabel: groupLabel }
  })
  return { nextPatterns, nextGroups, movedCount }
}

export const bulkSetSelectedDisabled = (
  patterns: readonly VanityPatternInput[],
  selectedIds: ReadonlySet<string>,
  disabled: boolean,
): { nextPatterns: VanityPatternInput[]; updatedCount: number } => {
  let updatedCount = 0
  const nextPatterns = patterns.map((p, i) => {
    const id = p.id || `pat-${i}`
    if (!selectedIds.has(id)) return p
    if (Boolean(p.disabled) === disabled) return p
    updatedCount += 1
    return disabled ? { ...p, disabled: true } : { ...p, disabled: undefined }
  })
  return { nextPatterns, updatedCount }
}

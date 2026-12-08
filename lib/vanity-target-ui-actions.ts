// lib/vanity-target-ui-actions.ts — Pure UI state transitions for creating, assigning, configuring, and ungrouping Vanity Target Groups
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'
import { extractLabelGroupKey, MAX_TARGET_GROUPS } from '@/lib/vanity-target-groups'

export const createNewTargetGroup = (
  groups: readonly VanityTargetGroup[],
  preferredLabel?: string
): { targetGroups: VanityTargetGroup[]; created: VanityTargetGroup | null } => {
  if (groups.length >= MAX_TARGET_GROUPS) return { targetGroups: [...groups], created: null }
  const cleanLabel = preferredLabel?.trim().slice(0, 30) || `Target ${groups.length + 1}`
  const created: VanityTargetGroup = {
    id: `tgt-${Date.now().toString(36)}-${groups.length + 1}`,
    label: cleanLabel,
    mode: 'and-all',
    minRules: 2,
    enforcement: 'worker',
  }
  return { targetGroups: [...groups, created], created }
}

export const assignRowTargetGroup = (
  patterns: readonly VanityPatternInput[],
  groups: readonly VanityTargetGroup[],
  rowIndex: number,
  selectionValue: string
): { patterns: VanityPatternInput[]; targetGroups: VanityTargetGroup[] } => {
  if (rowIndex < 0 || rowIndex >= patterns.length) {
    return { patterns: [...patterns], targetGroups: [...groups] }
  }
  if (!selectionValue) {
    return {
      patterns: patterns.map((p, idx) =>
        idx === rowIndex ? { ...p, targetGroupId: undefined, targetGroupLabel: undefined } : p
      ),
      targetGroups: [...groups],
    }
  }
  if (selectionValue === '__new__') {
    const inferredLabel = extractLabelGroupKey(patterns[rowIndex].label) ?? undefined
    const { targetGroups, created } = createNewTargetGroup(groups, inferredLabel)
    if (!created) return { patterns: [...patterns], targetGroups }
    return {
      patterns: patterns.map((p, idx) =>
        idx === rowIndex ? { ...p, targetGroupId: created.id, targetGroupLabel: created.label } : p
      ),
      targetGroups,
    }
  }
  const found = groups.find((g) => g.id === selectionValue)
  if (!found) return { patterns: [...patterns], targetGroups: [...groups] }
  return {
    patterns: patterns.map((p, idx) =>
      idx === rowIndex ? { ...p, targetGroupId: found.id, targetGroupLabel: found.label } : p
    ),
    targetGroups: [...groups],
  }
}

export const updateTargetGroupConfig = (
  patterns: readonly VanityPatternInput[],
  groups: readonly VanityTargetGroup[],
  groupId: string,
  patch: Partial<VanityTargetGroup>
): { patterns: VanityPatternInput[]; targetGroups: VanityTargetGroup[] } => {
  const memberCount = patterns.filter((p) => p.targetGroupId === groupId).length
  let nextLabel: string | undefined
  const targetGroups = groups.map((g) => {
    if (g.id !== groupId) return g
    const label = patch.label !== undefined ? patch.label.slice(0, 30) : g.label
    nextLabel = label
    const mode = patch.mode ?? g.mode
    const rawMin = patch.minRules ?? g.minRules
    const minRules = Math.max(1, Math.min(Math.max(2, memberCount), Math.floor(rawMin)))
    const enforcement = patch.enforcement ?? g.enforcement
    const nextTargetRaw = 'targetMatches' in patch ? patch.targetMatches : g.targetMatches
    const targetMatches = typeof nextTargetRaw === 'number' && Number.isFinite(nextTargetRaw) && nextTargetRaw > 0
      ? Math.max(1, Math.min(500, Math.floor(nextTargetRaw)))
      : undefined
    return { ...g, label, mode, minRules, enforcement, ...(targetMatches !== undefined ? { targetMatches } : {}) }
  })
  const nextPatterns = nextLabel !== undefined
    ? patterns.map((p) => (p.targetGroupId === groupId ? { ...p, targetGroupLabel: nextLabel } : p))
    : [...patterns]
  return { patterns: nextPatterns, targetGroups }
}

export const ungroupTargetGroup = (
  patterns: readonly VanityPatternInput[],
  groups: readonly VanityTargetGroup[],
  groupId: string
): { patterns: VanityPatternInput[]; targetGroups: VanityTargetGroup[] } => ({
  patterns: patterns.map((p) =>
    p.targetGroupId === groupId ? { ...p, targetGroupId: undefined, targetGroupLabel: undefined } : p
  ),
  targetGroups: groups.filter((g) => g.id !== groupId),
})

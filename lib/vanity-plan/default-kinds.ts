// lib/vanity-plan/default-kinds.ts — Pure helpers and storage serialization for user-controlled Address Plan pick types
import { ALL_VANITY_PLAN_KINDS, createDefaultAddressPlanConfig } from '@/lib/vanity-plan/build-plan'
import type { AddressPlanItemConfig, VanityPlanKind } from '@/lib/vanity-plan/types'

export const PLAN_DEFAULT_KINDS_STORAGE_KEY = 'ledgerly.vanity.planDefaultKinds.v1'

export const PLAN_KIND_LABELS: Record<VanityPlanKind, string> = {
  prefix: 'Prefix',
  suffix: 'Suffix',
  both: 'Both',
  'fixed-positions': 'Fixed Positions',
  contains: 'Contains',
  traits: 'Traits',
}

const isVanityPlanKind = (value: unknown): value is VanityPlanKind =>
  typeof value === 'string' && ALL_VANITY_PLAN_KINDS.some((k) => k === value)

export const normalizePlanKindList = (kinds: readonly VanityPlanKind[]): VanityPlanKind[] => {
  const wanted = new Set(kinds)
  return ALL_VANITY_PLAN_KINDS.filter((k) => wanted.has(k))
}

export const togglePlanKind = (
  current: readonly VanityPlanKind[],
  kind: VanityPlanKind,
): VanityPlanKind[] => {
  const exists = current.includes(kind)
  const next = exists ? current.filter((k) => k !== kind) : [...current, kind]
  return normalizePlanKindList(next)
}

export const parseStoredPlanDefaultKinds = (raw: string | null): VanityPlanKind[] | null => {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    const valid = parsed.filter(isVanityPlanKind)
    return normalizePlanKindList(valid)
  } catch {
    return null
  }
}

export const applyKindsToAllConfigs = (
  addresses: readonly string[],
  prevConfigs: Record<string, AddressPlanItemConfig>,
  kinds: readonly VanityPlanKind[],
): Record<string, AddressPlanItemConfig> => {
  const normalized = normalizePlanKindList(kinds)
  const next: Record<string, AddressPlanItemConfig> = { ...prevConfigs }
  for (const addr of addresses) {
    const lower = addr.trim().toLowerCase()
    if (!lower) continue
    const existing = next[lower] ?? createDefaultAddressPlanConfig(undefined, normalized)
    next[lower] = { ...existing, enabledKinds: [...normalized] }
  }
  return next
}

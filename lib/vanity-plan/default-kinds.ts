// lib/vanity-plan/default-kinds.ts — Pure helpers, param defaults, storage serialization, chip summaries, and batch application for Address Plan
import { ALL_VANITY_PLAN_KINDS, createDefaultAddressPlanConfig } from '@/lib/vanity-plan/build-plan'
import { clampFixedCount, clampOverlapPercent, clampPlanLen } from '@/lib/vanity-plan/slot-ordering'
import type {
  AddressPlanItemConfig,
  PlanContainsMode,
  PlanFixedStyle,
  PlanOverlapMode,
  VanityPlanKind,
  VanityPlanTypeParams,
} from '@/lib/vanity-plan/types'

export const PLAN_DEFAULT_KINDS_STORAGE_KEY = 'ledgerly.vanity.planDefaultKinds.v1'
export const PLAN_DEFAULT_SETTINGS_STORAGE_KEY = 'ledgerly.vanity.planDefaultSettings.v1'

export interface PlanDefaultSettings {
  defaultKinds: VanityPlanKind[]
  params: VanityPlanTypeParams
}

export const PLAN_KIND_LABELS: Record<VanityPlanKind, string> = {
  prefix: 'Prefix',
  suffix: 'Suffix',
  both: 'Both',
  'fixed-positions': 'Fixed Positions',
  contains: 'Contains',
  traits: 'Traits',
}

export const createDefaultPlanTypeParams = (): VanityPlanTypeParams => ({
  prefixLen: 4,
  suffixLen: 4,
  bothPrefixLen: 2,
  bothSuffixLen: 2,
  fixedCount: 4,
  fixedStrategy: 'inner',
  fixedSeed: 1337,
  fixedManualSlots: [],
  containsLen: 4,
  containsMode: 'middle',
  containsSeed: 1337,
  overlapMode: 'avoid',
  overlapMaxPercent: 25,
})

const VALID_FIXED_STYLES: ReadonlyArray<PlanFixedStyle> = ['inner', 'spread', 'random', 'custom', 'smart', 'ends', 'block', 'manual']
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isVanityPlanKind = (value: unknown): value is VanityPlanKind =>
  typeof value === 'string' && ALL_VANITY_PLAN_KINDS.some((k) => k === value)

export const normalizePlanKindList = (kinds: readonly VanityPlanKind[]): VanityPlanKind[] => {
  const wanted = new Set(kinds)
  return ALL_VANITY_PLAN_KINDS.filter((k) => wanted.has(k))
}

export const togglePlanKind = (current: readonly VanityPlanKind[], kind: VanityPlanKind): VanityPlanKind[] => {
  const exists = current.includes(kind)
  return normalizePlanKindList(exists ? current.filter((k) => k !== kind) : [...current, kind])
}

export const parseStoredPlanDefaultKinds = (raw: string | null): VanityPlanKind[] | null => {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    return normalizePlanKindList(parsed.filter(isVanityPlanKind))
  } catch {
    return null
  }
}

export const parseCustomSlotList = (raw: string): { slots: number[]; invalidTokens: string[] } => {
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter((t) => t.length > 0)
  const slots: number[] = []
  const invalidTokens: string[] = []
  for (const tok of tokens) {
    if (!/^\d+$/.test(tok)) { invalidTokens.push(tok); continue }
    const n = Number.parseInt(tok, 10)
    if (!Number.isInteger(n) || n < 0 || n > 39) { invalidTokens.push(tok); continue }
    if (!slots.includes(n)) slots.push(n)
  }
  return { slots: slots.slice(0, 9), invalidTokens }
}

export const normalizePlanTypeParams = (raw?: Partial<VanityPlanTypeParams>): VanityPlanTypeParams => {
  const def = createDefaultPlanTypeParams()
  if (!raw) return def
  const fs = typeof raw.fixedStrategy === 'string' && VALID_FIXED_STYLES.includes(raw.fixedStrategy) ? raw.fixedStrategy : def.fixedStrategy
  const cm: PlanContainsMode = raw.containsMode === 'random' ? 'random' : 'middle'
  const om: PlanOverlapMode = raw.overlapMode === 'up-to' || raw.overlapMode === 'allow' ? raw.overlapMode : 'avoid'
  const manual = Array.isArray(raw.fixedManualSlots)
    ? raw.fixedManualSlots.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 40).slice(0, 9)
    : def.fixedManualSlots
  const numOr = (v: unknown, fb: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : fb)
  return {
    prefixLen: clampPlanLen(raw.prefixLen, def.prefixLen, 12),
    suffixLen: clampPlanLen(raw.suffixLen, def.suffixLen, 12),
    bothPrefixLen: clampPlanLen(raw.bothPrefixLen, def.bothPrefixLen, 6),
    bothSuffixLen: clampPlanLen(raw.bothSuffixLen, def.bothSuffixLen, 6),
    fixedCount: clampFixedCount(raw.fixedCount, def.fixedCount),
    fixedStrategy: fs,
    fixedSeed: Math.max(0, numOr(raw.fixedSeed, def.fixedSeed)),
    fixedManualSlots: manual,
    containsLen: clampPlanLen(raw.containsLen, def.containsLen, 12),
    containsMode: cm,
    containsSeed: Math.max(0, numOr(raw.containsSeed, def.containsSeed)),
    overlapMode: om,
    overlapMaxPercent: clampOverlapPercent(raw.overlapMaxPercent, def.overlapMaxPercent),
  }
}

export const parseStoredPlanDefaultSettings = (rawSettings: string | null, rawLegacyKinds?: string | null): PlanDefaultSettings | null => {
  if (rawSettings) {
    try {
      const parsed: unknown = JSON.parse(rawSettings)
      if (isRecord(parsed)) {
        const defaultKinds = Array.isArray(parsed.defaultKinds) ? normalizePlanKindList(parsed.defaultKinds.filter(isVanityPlanKind)) : []
        const rawP = isRecord(parsed.params) ? parsed.params : {}
        const fsRaw = typeof rawP.fixedStrategy === 'string' ? VALID_FIXED_STYLES.find((s) => s === rawP.fixedStrategy) : undefined
        const params = normalizePlanTypeParams({
          ...(typeof rawP.prefixLen === 'number' ? { prefixLen: rawP.prefixLen } : {}),
          ...(typeof rawP.suffixLen === 'number' ? { suffixLen: rawP.suffixLen } : {}),
          ...(typeof rawP.bothPrefixLen === 'number' ? { bothPrefixLen: rawP.bothPrefixLen } : {}),
          ...(typeof rawP.bothSuffixLen === 'number' ? { bothSuffixLen: rawP.bothSuffixLen } : {}),
          ...(typeof rawP.fixedCount === 'number' ? { fixedCount: rawP.fixedCount } : {}),
          ...(fsRaw ? { fixedStrategy: fsRaw } : {}),
          ...(typeof rawP.fixedSeed === 'number' ? { fixedSeed: rawP.fixedSeed } : {}),
          ...(Array.isArray(rawP.fixedManualSlots) ? { fixedManualSlots: rawP.fixedManualSlots.filter((x): x is number => typeof x === 'number') } : {}),
          ...(typeof rawP.containsLen === 'number' ? { containsLen: rawP.containsLen } : {}),
          ...(rawP.containsMode === 'random' || rawP.containsMode === 'middle' ? { containsMode: rawP.containsMode } : {}),
          ...(typeof rawP.containsSeed === 'number' ? { containsSeed: rawP.containsSeed } : {}),
          ...(rawP.overlapMode === 'avoid' || rawP.overlapMode === 'up-to' || rawP.overlapMode === 'allow' ? { overlapMode: rawP.overlapMode } : {}),
          ...(typeof rawP.overlapMaxPercent === 'number' ? { overlapMaxPercent: rawP.overlapMaxPercent } : {}),
        })
        return { defaultKinds, params }
      }
    } catch { /* fall through */ }
  }
  const legacyKinds = parseStoredPlanDefaultKinds(rawLegacyKinds ?? null)
  return legacyKinds !== null ? { defaultKinds: legacyKinds, params: createDefaultPlanTypeParams() } : null
}

export const formatPlanChipSummary = (kind: VanityPlanKind, params: VanityPlanTypeParams): string => {
  if (kind === 'prefix') return `Prefix ${params.prefixLen}`
  if (kind === 'suffix') return `Suffix ${params.suffixLen}`
  if (kind === 'both') return `Both ${params.bothPrefixLen}+${params.bothSuffixLen}`
  if (kind === 'fixed-positions') {
    const styleLabel = params.fixedStrategy === 'random' ? `random #${params.fixedSeed}` : params.fixedStrategy
    return `Fixed ${params.fixedCount} · ${styleLabel}`
  }
  if (kind === 'contains') return `Contains ${params.containsLen} · ${params.containsMode === 'random' ? `random #${params.containsSeed}` : 'middle'}`
  return 'Traits'
}

export const formatFixedSkipNote = (kinds: readonly VanityPlanKind[], params: VanityPlanTypeParams): string => {
  const occupiedNames: string[] = []
  if (kinds.includes('prefix')) occupiedNames.push('Prefix')
  if (kinds.includes('suffix')) occupiedNames.push('Suffix')
  if (kinds.includes('both')) occupiedNames.push('Both')
  if (kinds.includes('contains')) occupiedNames.push('Contains')
  if (occupiedNames.length === 0) return 'Picks across all 40 positions (0–39)'
  if (params.overlapMode === 'avoid') return `Skips positions used by ${occupiedNames.join(', ')}`
  if (params.overlapMode === 'up-to') return `Allows up to ${params.overlapMaxPercent}% overlap with ${occupiedNames.join(', ')}`
  return `Overlap allowed with ${occupiedNames.join(', ')} (subsets skipped)`
}

export const applySettingsToConfigs = (
  targetAddresses: readonly string[],
  prevConfigs: Readonly<Record<string, AddressPlanItemConfig>>,
  kinds: readonly VanityPlanKind[],
  params?: Partial<VanityPlanTypeParams>,
): Record<string, AddressPlanItemConfig> => {
  const normalized = normalizePlanKindList(kinds)
  const normParams = normalizePlanTypeParams(params)
  const next: Record<string, AddressPlanItemConfig> = { ...prevConfigs }
  for (const addr of targetAddresses) {
    const lower = addr.trim().toLowerCase()
    if (!lower) continue
    const existing = next[lower] ?? createDefaultAddressPlanConfig(undefined, normalized)
    next[lower] = {
      ...existing,
      enabledKinds: [...normalized],
      ...(params ? normParams : {}),
    }
  }
  return next
}

export const applyKindsToAllConfigs = (
  addresses: readonly string[],
  prevConfigs: Record<string, AddressPlanItemConfig>,
  kinds: readonly VanityPlanKind[],
): Record<string, AddressPlanItemConfig> => applySettingsToConfigs(addresses, prevConfigs, kinds)

export const persistPlanDefaultSettings = (kinds: readonly VanityPlanKind[], params: VanityPlanTypeParams): void => {
  try {
    window.localStorage.setItem(PLAN_DEFAULT_KINDS_STORAGE_KEY, JSON.stringify(kinds))
    window.localStorage.setItem(PLAN_DEFAULT_SETTINGS_STORAGE_KEY, JSON.stringify({ defaultKinds: kinds, params }))
  } catch { /* ignore */ }
}

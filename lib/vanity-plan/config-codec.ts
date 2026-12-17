// lib/vanity-plan/config-codec.ts — Compact & expand helpers for AddressPlanItemConfig in working drafts
import { createDefaultAddressPlanConfig } from '@/lib/vanity-plan/build-plan'
import type { AddressPlanItemConfig, PlanFixedStyle, VanityPlanKind } from '@/lib/vanity-plan/types'
import type { CompactAddressPlanConfig } from '@/lib/vanity-draft-types'

const VALID_STRATEGIES: ReadonlyArray<PlanFixedStyle> = ['inner', 'spread', 'random', 'custom', 'smart', 'ends', 'block', 'manual']
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const clampInt = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : undefined
}

export const compactAddressConfig = (cfg: AddressPlanItemConfig): CompactAddressPlanConfig => ({
  ek: [...cfg.enabledKinds],
  ...(cfg.prefixLen !== undefined && cfg.prefixLen !== 4 ? { pl: cfg.prefixLen } : {}),
  ...(cfg.suffixLen !== undefined && cfg.suffixLen !== 4 ? { sl: cfg.suffixLen } : {}),
  ...(cfg.bothPrefixLen !== undefined && cfg.bothPrefixLen !== 2 ? { bpl: cfg.bothPrefixLen } : {}),
  ...(cfg.bothSuffixLen !== undefined && cfg.bothSuffixLen !== 2 ? { bsl: cfg.bothSuffixLen } : {}),
  ...(cfg.fixedCount !== undefined && cfg.fixedCount !== 4 ? { fc: cfg.fixedCount } : {}),
  ...(cfg.fixedStrategy && cfg.fixedStrategy !== 'inner' ? { fs: cfg.fixedStrategy } : {}),
  ...(cfg.fixedSeed !== undefined && cfg.fixedSeed !== 1337 ? { fsd: cfg.fixedSeed } : {}),
  ...(cfg.fixedBlockStart !== undefined ? { fb: cfg.fixedBlockStart } : {}),
  ...(cfg.fixedManualSlots?.length ? { fms: [...cfg.fixedManualSlots] } : {}),
  ...(cfg.containsLen !== undefined && cfg.containsLen !== 4 ? { cl: cfg.containsLen } : {}),
  ...(cfg.containsMode === 'random' ? { cm: 'random' } : {}),
  ...(cfg.containsSeed !== undefined && cfg.containsSeed !== 1337 ? { csd: cfg.containsSeed } : {}),
  ...(cfg.containsOffset !== undefined ? { co: cfg.containsOffset } : {}),
  ...(cfg.overlapMode && cfg.overlapMode !== 'avoid' ? { om: cfg.overlapMode } : {}),
  ...(cfg.overlapMaxPercent !== undefined && cfg.overlapMaxPercent !== 25 ? { omp: cfg.overlapMaxPercent } : {}),
  ...(cfg.targetMatches !== undefined && cfg.targetMatches !== 1 ? { tm: cfg.targetMatches } : {}),
  ...(cfg.caseSensitive ? { cs: 1 } : {}),
  ...(cfg.addressLabel ? { lb: cfg.addressLabel.slice(0, 48) } : {}),
})

export const expandAddressConfig = (raw: unknown, isKind: (v: unknown) => v is VanityPlanKind): AddressPlanItemConfig | null => {
  if (!isRecord(raw)) return null
  const ekRaw = Array.isArray(raw.ek) ? raw.ek : Array.isArray(raw.enabledKinds) ? raw.enabledKinds : []
  const enabledKinds = ekRaw.filter(isKind)
  const def = createDefaultAddressPlanConfig(undefined, enabledKinds)
  const fsRaw = raw.fs ?? raw.fixedStrategy
  const fixedStrategy = typeof fsRaw === 'string' ? VALID_STRATEGIES.find((s) => s === fsRaw) ?? def.fixedStrategy : def.fixedStrategy
  const fmsRaw = raw.fms ?? raw.fixedManualSlots
  const fixedManualSlots = Array.isArray(fmsRaw) ? fmsRaw.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 40).slice(0, 9) : undefined
  const lbRaw = typeof raw.lb === 'string' ? raw.lb.slice(0, 48) : (typeof raw.addressLabel === 'string' ? raw.addressLabel.slice(0, 48) : undefined)
  const cmRaw = raw.cm ?? raw.containsMode
  const omRaw = raw.om ?? raw.overlapMode
  const coVal = clampInt(raw.co ?? raw.containsOffset, 0, 39)
  return {
    enabledKinds,
    prefixLen: clampInt(raw.pl ?? raw.prefixLen, 1, 12) ?? def.prefixLen,
    suffixLen: clampInt(raw.sl ?? raw.suffixLen, 1, 12) ?? def.suffixLen,
    bothPrefixLen: clampInt(raw.bpl ?? raw.bothPrefixLen, 1, 12) ?? def.bothPrefixLen,
    bothSuffixLen: clampInt(raw.bsl ?? raw.bothSuffixLen, 1, 12) ?? def.bothSuffixLen,
    fixedCount: clampInt(raw.fc ?? raw.fixedCount, 1, 9) ?? def.fixedCount,
    fixedStrategy,
    fixedSeed: clampInt(raw.fsd ?? raw.fixedSeed, 0, 999_999_999) ?? def.fixedSeed,
    ...(clampInt(raw.fb ?? raw.fixedBlockStart, 0, 39) !== undefined ? { fixedBlockStart: clampInt(raw.fb ?? raw.fixedBlockStart, 0, 39) } : {}),
    ...(fixedManualSlots?.length ? { fixedManualSlots } : {}),
    containsLen: clampInt(raw.cl ?? raw.containsLen, 1, 12) ?? def.containsLen,
    containsMode: cmRaw === 'random' ? 'random' : 'middle',
    containsSeed: clampInt(raw.csd ?? raw.containsSeed, 0, 999_999_999) ?? def.containsSeed,
    ...(coVal !== undefined ? { containsOffset: coVal } : {}),
    overlapMode: omRaw === 'up-to' || omRaw === 'allow' ? omRaw : 'avoid',
    overlapMaxPercent: clampInt(raw.omp ?? raw.overlapMaxPercent, 0, 100) ?? def.overlapMaxPercent,
    targetMatches: clampInt(raw.tm ?? raw.targetMatches, 1, 50) ?? def.targetMatches,
    caseSensitive: raw.cs === 1 || raw.caseSensitive === true,
    ...(lbRaw ? { addressLabel: lbRaw } : {}),
  }
}

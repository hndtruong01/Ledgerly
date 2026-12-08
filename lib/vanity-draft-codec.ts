// lib/vanity-draft-codec.ts — Compact field encoder/decoder and byte-size estimator for Vanity working drafts (zero secrets)
import { BASE58_CHAIN_SPECS, type Base58PlacementMode, type Base58VanityChain } from '@/lib/vanity-base58'
import { createDefaultAddressPlanConfig } from '@/lib/vanity-plan/build-plan'
import type { AddressPlanItemConfig, VanityPlanKind } from '@/lib/vanity-plan/types'
import { MAX_VANITY_PATTERN_LABEL_LENGTH, type VanityPatternInput, type VanityPatternMode, type VanityTargetGroup } from '@/lib/vanity-rules'
import { hasSecretFieldsInPlanPayload } from '@/lib/vanity-shared-plan'
import { sanitizeTargetGroups } from '@/lib/vanity-target-groups'
import {
  createDefaultVanityDraftOptions,
  createEmptyAddressPlanDraft,
  isPlanKind,
  MAX_DRAFT_ADDRESSES,
  MAX_DRAFT_PATTERNS,
  VANITY_DRAFT_SCHEMA_VERSION,
  type CompactAddressPlan,
  type CompactAddressPlanConfig,
  type CompactTargetGroup,
  type CompactVanityDraftV2,
  type CompactVanityOptions,
  type CompactVanityPattern,
  type VanityDraftAddressPlan,
  type VanityDraftOptions,
  type VanityDraftState,
} from '@/lib/vanity-draft-types'

const VALID_MODES: ReadonlyArray<VanityPatternMode> = [
  'prefix', 'suffix', 'both', 'contains', 'repeat-start', 'repeat-anywhere',
  'mirror', 'same-ends', 'char-count', 'palindrome-anywhere', 'multi-substring-and', 'fixed-positions',
]
const VALID_STRATEGIES: ReadonlyArray<NonNullable<AddressPlanItemConfig['fixedStrategy']>> = ['smart', 'ends', 'spread', 'block', 'random', 'manual']
const VALID_B58_MODES: ReadonlyArray<Base58PlacementMode> = ['prefix', 'suffix', 'contains']
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const clampInt = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : undefined
}
const isB58Chain = (v: unknown): v is Base58VanityChain => typeof v === 'string' && Object.prototype.hasOwnProperty.call(BASE58_CHAIN_SPECS, v)

const compactPattern = (p: VanityPatternInput, idx: number): CompactVanityPattern => ({
  i: (p.id || `pat-${idx}`).slice(0, 64),
  m: p.mode ?? 'prefix',
  ...(p.source ? { src: p.source === 'plan' ? 'p' : 'm' } : {}),
  ...(p.prefix ? { p: p.prefix.slice(0, 64) } : {}),
  ...(p.suffix ? { s: p.suffix.slice(0, 24) } : {}),
  ...(p.encoding ? { e: p.encoding } : {}),
  ...(p.length !== undefined ? { l: p.length } : {}),
  ...(p.freeChars ? { f: 1 } : {}),
  ...(p.caseSensitive ? { cs: 1 } : {}),
  ...(p.disabled ? { d: 1 } : {}),
  ...(p.label?.trim() ? { lb: p.label.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) } : {}),
  ...(p.labelAuto ? { la: 1 } : {}),
  ...(p.targetMatches !== undefined && p.targetMatches > 1 ? { tm: p.targetMatches } : {}),
  ...(p.charCounts?.length ? { cc: p.charCounts } : {}),
  ...(p.charCountComparator === 'exact' ? { cm: 'exact' } : {}),
  ...(p.palindromeLengthMode ? { pl: p.palindromeLengthMode } : {}),
  ...(p.fixedPositions && Object.keys(p.fixedPositions).length > 0 ? { fp: p.fixedPositions } : {}),
  ...(p.substrings?.length ? { sb: p.substrings.slice(0, 8) } : {}),
  ...(p.sourceAddress ? { sa: p.sourceAddress.slice(0, 64) } : {}),
  ...(p.patternKind ? { pk: p.patternKind.slice(0, 32) } : {}),
  ...(p.batchTag ? { bt: p.batchTag.slice(0, 48) } : {}),
  ...(p.targetGroupId ? { gi: p.targetGroupId.slice(0, 48) } : {}),
  ...(p.targetGroupLabel ? { gl: p.targetGroupLabel.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) } : {}),
})

const compactAddressConfig = (cfg: AddressPlanItemConfig): CompactAddressPlanConfig => ({
  ek: [...cfg.enabledKinds],
  ...(cfg.prefixLen !== undefined && cfg.prefixLen !== 4 ? { pl: cfg.prefixLen } : {}),
  ...(cfg.suffixLen !== undefined && cfg.suffixLen !== 4 ? { sl: cfg.suffixLen } : {}),
  ...(cfg.bothPrefixLen !== undefined && cfg.bothPrefixLen !== 2 ? { bpl: cfg.bothPrefixLen } : {}),
  ...(cfg.bothSuffixLen !== undefined && cfg.bothSuffixLen !== 2 ? { bsl: cfg.bothSuffixLen } : {}),
  ...(cfg.fixedCount !== undefined && cfg.fixedCount !== 4 ? { fc: cfg.fixedCount } : {}),
  ...(cfg.fixedStrategy && cfg.fixedStrategy !== 'smart' ? { fs: cfg.fixedStrategy } : {}),
  ...(cfg.fixedBlockStart !== undefined ? { fb: cfg.fixedBlockStart } : {}),
  ...(cfg.fixedManualSlots?.length ? { fms: [...cfg.fixedManualSlots] } : {}),
  ...(cfg.containsLen !== undefined && cfg.containsLen !== 4 ? { cl: cfg.containsLen } : {}),
  ...(cfg.containsOffset !== undefined && cfg.containsOffset !== 18 ? { co: cfg.containsOffset } : {}),
  ...(cfg.targetMatches !== undefined && cfg.targetMatches !== 1 ? { tm: cfg.targetMatches } : {}),
  ...(cfg.caseSensitive ? { cs: 1 } : {}),
  ...(cfg.addressLabel ? { lb: cfg.addressLabel.slice(0, 48) } : {}),
})

export const compactVanityDraft = (draft: VanityDraftState): CompactVanityDraftV2 => {
  const defOpts = createDefaultVanityDraftOptions()
  const ap = draft.addressPlan
  const compactConfigs: Record<string, CompactAddressPlanConfig> = {}
  for (const addr of ap.addresses.slice(0, MAX_DRAFT_ADDRESSES)) {
    const lower = addr.trim().toLowerCase()
    const cfg = ap.configs[lower]
    if (cfg) compactConfigs[lower] = compactAddressConfig(cfg)
  }
  const hasAp = ap.addresses.length > 0 || ap.defaultKinds.length > 0 || ap.groupByAddress || ap.planRunMode !== 'together' || !ap.dropFulfilledPatterns
  const apBlock: CompactAddressPlan | undefined = hasAp ? {
    a: ap.addresses.slice(0, MAX_DRAFT_ADDRESSES).map((x) => x.trim()),
    ...(Object.keys(compactConfigs).length > 0 ? { c: compactConfigs } : {}),
    ...(ap.defaultKinds.length > 0 ? { dk: [...ap.defaultKinds] } : {}),
    ...(ap.groupByAddress ? { ga: 1 } : {}),
    ...(ap.planRunMode === 'one-by-one' ? { rm: '1by1' } : {}),
    ...(ap.dropFulfilledPatterns === false ? { df: 0 } : {}),
  } : undefined

  const o = draft.options
  const optsBlock: CompactVanityOptions = {
    ...(o.chainMode === 'base58' ? { cm: 'b58' } : {}),
    ...(o.workerCount !== defOpts.workerCount ? { w: o.workerCount } : {}),
    ...(o.stopMode !== defOpts.stopMode ? { sm: o.stopMode } : {}),
    ...(o.targetMatches !== defOpts.targetMatches ? { tm: o.targetMatches } : {}),
    ...(o.targetSeconds !== defOpts.targetSeconds ? { ts: o.targetSeconds } : {}),
    ...(o.maxRunMinutes !== defOpts.maxRunMinutes ? { mr: o.maxRunMinutes } : {}),
    ...(o.maxAttemptsCap !== defOpts.maxAttemptsCap ? { ma: o.maxAttemptsCap } : {}),
    ...(o.autoSaveMatches ? { sv: 1 } : {}),
    ...(o.generationMode === 'seed-12' ? { gm: 'seed-12' } : {}),
    ...(o.seedScanMode !== defOpts.seedScanMode ? { ss: o.seedScanMode } : {}),
    ...(o.seedWordCount === 24 ? { sw: 24 } : {}),
    ...(o.sort && o.sort !== defOpts.sort ? { srt: o.sort } : {}),
    ...(o.histSort && o.histSort !== defOpts.histSort ? { hs: o.histSort } : {}),
  }

  const groups: CompactTargetGroup[] = draft.targetGroups.map((g) => ({
    i: g.id, l: g.label, m: g.mode, k: g.minRules, e: g.enforcement,
    ...(g.targetMatches !== undefined ? { tm: g.targetMatches } : {}),
  }))

  return {
    v: VANITY_DRAFT_SCHEMA_VERSION,
    ts: draft.updatedAt || Date.now(),
    p: draft.patterns.slice(0, MAX_DRAFT_PATTERNS).map(compactPattern),
    ...(groups.length > 0 ? { g: groups } : {}),
    ...(apBlock ? { ap: apBlock } : {}),
    ...(Object.keys(optsBlock).length > 0 ? { o: optsBlock } : {}),
    ...(draft.base58 ? {
      b58: {
        c: draft.base58.chain, m: draft.base58.mode, p: draft.base58.pattern.slice(0, 24),
        cs: draft.base58.caseSensitive ? 1 : 0, ...(draft.base58.secretMode === 'seed-12' ? { sm: 'seed-12' } : {}),
      },
    } : {}),
  }
}

const expandPattern = (raw: unknown, idx: number): VanityPatternInput | null => {
  if (!isRecord(raw)) return null
  const mRaw = raw.m ?? raw.mode
  const mode = (typeof mRaw === 'string' ? VALID_MODES.find((x) => x === mRaw) : undefined) ?? 'prefix'
  const id = typeof raw.i === 'string' && raw.i.trim() ? raw.i.slice(0, 64) : (typeof raw.id === 'string' && raw.id.trim() ? raw.id.slice(0, 64) : `pat-${idx}`)
  const prefix = typeof raw.p === 'string' ? raw.p.slice(0, 64) : (typeof raw.prefix === 'string' ? raw.prefix.slice(0, 64) : '')
  const suffix = typeof raw.s === 'string' ? raw.s.slice(0, 24) : (typeof raw.suffix === 'string' ? raw.suffix.slice(0, 24) : '')
  const encRaw = raw.e ?? raw.encoding
  const encoding = encRaw === 'base58' ? 'base58' : encRaw === 'evm' ? 'evm' : undefined
  const length = clampInt(raw.l ?? raw.length, 1, 40)
  const targetMatches = clampInt(raw.tm ?? raw.targetMatches, 1, 100)
  const rawCc = raw.cc ?? raw.charCounts
  const charCounts = Array.isArray(rawCc) ? rawCc.filter((t): t is { char: string; count: number } => isRecord(t) && typeof t.char === 'string' && /^[0-9a-fA-F]$/.test(t.char) && typeof t.count === 'number' && Number.isFinite(t.count)).map((t) => ({ char: t.char, count: Math.max(1, Math.min(40, Math.floor(t.count))) })) : undefined
  const rawFp = raw.fp ?? raw.fixedPositions
  let fixedPositions: Record<number, string> | undefined
  if (isRecord(rawFp)) {
    const tmp: Record<number, string> = {}
    for (const [k, v] of Object.entries(rawFp)) {
      const n = Number.parseInt(k, 10)
      if (Number.isInteger(n) && n >= 0 && n < 40 && typeof v === 'string' && /^[0-9a-fA-F]$/.test(v)) tmp[n] = v
    }
    if (Object.keys(tmp).length > 0) fixedPositions = tmp
  }
  const rawSb = raw.sb ?? raw.substrings
  const substrings = Array.isArray(rawSb) ? rawSb.filter((s): s is string => typeof s === 'string' && s.length > 0).slice(0, 8) : undefined
  const freeChars = raw.f === 1 || raw.freeChars === true
  const caseSensitive = raw.cs === 1 || raw.caseSensitive === true
  const disabled = raw.d === 1 || raw.disabled === true
  const label = typeof raw.lb === 'string' ? raw.lb.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : (typeof raw.label === 'string' ? raw.label.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : undefined)
  const labelAuto = raw.la === 1 || raw.labelAuto === true
  const cmRaw = raw.cm ?? raw.charCountComparator
  const plRaw = raw.pl ?? raw.palindromeLengthMode
  const sa = typeof raw.sa === 'string' ? raw.sa.slice(0, 64) : (typeof raw.sourceAddress === 'string' ? raw.sourceAddress.slice(0, 64) : undefined)
  const pk = typeof raw.pk === 'string' ? raw.pk.slice(0, 32) : (typeof raw.patternKind === 'string' ? raw.patternKind.slice(0, 32) : undefined)
  const bt = typeof raw.bt === 'string' ? raw.bt.slice(0, 48) : (typeof raw.batchTag === 'string' ? raw.batchTag.slice(0, 48) : undefined)
  const gi = typeof raw.gi === 'string' ? raw.gi.slice(0, 48) : (typeof raw.targetGroupId === 'string' ? raw.targetGroupId.slice(0, 48) : undefined)
  const gl = typeof raw.gl === 'string' ? raw.gl.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : (typeof raw.targetGroupLabel === 'string' ? raw.targetGroupLabel.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : undefined)
  const srcRaw = raw.src ?? raw.source
  const source = srcRaw === 'p' || srcRaw === 'plan' ? 'plan' : srcRaw === 'm' || srcRaw === 'manual' ? 'manual' : undefined
  return {
    id, mode, ...(source ? { source } : {}), ...(encoding ? { encoding } : {}), prefix, suffix,
    ...(length !== undefined ? { length } : {}), ...(freeChars ? { freeChars: true } : {}),
    ...(caseSensitive ? { caseSensitive: true } : {}), ...(disabled ? { disabled: true } : {}),
    ...(label ? { label } : {}), ...(labelAuto ? { labelAuto: true } : {}),
    ...(targetMatches !== undefined ? { targetMatches } : {}), ...(charCounts?.length ? { charCounts } : {}),
    ...(cmRaw === 'exact' ? { charCountComparator: 'exact' } : cmRaw === 'at-least' ? { charCountComparator: 'at-least' } : {}),
    ...(plRaw === 'exact' || plRaw === 'min' ? { palindromeLengthMode: plRaw } : {}),
    ...(fixedPositions ? { fixedPositions } : {}), ...(substrings?.length ? { substrings } : {}),
    ...(sa ? { sourceAddress: sa } : {}), ...(pk ? { patternKind: pk } : {}),
    ...(bt ? { batchTag: bt } : {}), ...(gi ? { targetGroupId: gi } : {}), ...(gl ? { targetGroupLabel: gl } : {}),
  }
}

const expandAddressConfig = (raw: unknown): AddressPlanItemConfig | null => {
  if (!isRecord(raw)) return null
  const ekRaw = Array.isArray(raw.ek) ? raw.ek : Array.isArray(raw.enabledKinds) ? raw.enabledKinds : []
  const enabledKinds = ekRaw.filter(isPlanKind)
  const def = createDefaultAddressPlanConfig(undefined, enabledKinds)
  const fsRaw = raw.fs ?? raw.fixedStrategy
  const fixedStrategy = typeof fsRaw === 'string' ? VALID_STRATEGIES.find((s) => s === fsRaw) ?? def.fixedStrategy : def.fixedStrategy
  const fmsRaw = raw.fms ?? raw.fixedManualSlots
  const fixedManualSlots = Array.isArray(fmsRaw) ? fmsRaw.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 40).slice(0, 9) : undefined
  const lbRaw = typeof raw.lb === 'string' ? raw.lb.slice(0, 48) : (typeof raw.addressLabel === 'string' ? raw.addressLabel.slice(0, 48) : undefined)
  return {
    enabledKinds,
    prefixLen: clampInt(raw.pl ?? raw.prefixLen, 1, 12) ?? def.prefixLen,
    suffixLen: clampInt(raw.sl ?? raw.suffixLen, 1, 12) ?? def.suffixLen,
    bothPrefixLen: clampInt(raw.bpl ?? raw.bothPrefixLen, 1, 12) ?? def.bothPrefixLen,
    bothSuffixLen: clampInt(raw.bsl ?? raw.bothSuffixLen, 1, 12) ?? def.bothSuffixLen,
    fixedCount: clampInt(raw.fc ?? raw.fixedCount, 1, 12) ?? def.fixedCount,
    fixedStrategy,
    ...(clampInt(raw.fb ?? raw.fixedBlockStart, 0, 39) !== undefined ? { fixedBlockStart: clampInt(raw.fb ?? raw.fixedBlockStart, 0, 39) } : {}),
    ...(fixedManualSlots?.length ? { fixedManualSlots } : {}),
    containsLen: clampInt(raw.cl ?? raw.containsLen, 1, 12) ?? def.containsLen,
    containsOffset: clampInt(raw.co ?? raw.containsOffset, 0, 39) ?? def.containsOffset,
    targetMatches: clampInt(raw.tm ?? raw.targetMatches, 1, 50) ?? def.targetMatches,
    caseSensitive: raw.cs === 1 || raw.caseSensitive === true,
    ...(lbRaw ? { addressLabel: lbRaw } : {}),
  }
}

export const expandVanityDraft = (raw: unknown): VanityDraftState | null => {
  if (!isRecord(raw) || Number(raw.v) !== VANITY_DRAFT_SCHEMA_VERSION) return null
  if (hasSecretFieldsInPlanPayload(raw)) return null
  const rawPats = Array.isArray(raw.p) ? raw.p : Array.isArray(raw.patterns) ? raw.patterns : []
  const patterns: VanityPatternInput[] = []
  for (let i = 0; i < rawPats.length && patterns.length < MAX_DRAFT_PATTERNS; i += 1) {
    const p = expandPattern(rawPats[i], i)
    if (p) patterns.push(p)
  }
  const rawGrps = Array.isArray(raw.g)
    ? raw.g.map((g) => isRecord(g) ? { id: g.i, label: g.l, mode: g.m, minRules: g.k, enforcement: g.e, targetMatches: g.tm } : null).filter(Boolean)
    : raw.targetGroups
  const targetGroups: VanityTargetGroup[] = sanitizeTargetGroups(rawGrps)

  const apDraft: VanityDraftAddressPlan = createEmptyAddressPlanDraft()
  const rawAp = isRecord(raw.ap) ? raw.ap : isRecord(raw.addressPlan) ? raw.addressPlan : null
  if (rawAp) {
    const rawAddrs = Array.isArray(rawAp.a) ? rawAp.a : Array.isArray(rawAp.addresses) ? rawAp.addresses : []
    const seen = new Set<string>()
    for (const a of rawAddrs) {
      if (typeof a !== 'string') continue
      const clean = a.trim()
      if (!/^0x[0-9a-fA-F]{40}$/.test(clean) || seen.has(clean.toLowerCase())) continue
      seen.add(clean.toLowerCase())
      apDraft.addresses.push(clean)
      if (apDraft.addresses.length >= MAX_DRAFT_ADDRESSES) break
    }
    const rawCfgs = isRecord(rawAp.c) ? rawAp.c : isRecord(rawAp.configs) ? rawAp.configs : {}
    for (const [k, v] of Object.entries(rawCfgs)) {
      const cfg = expandAddressConfig(v)
      if (cfg && /^0x[0-9a-f]{40}$/.test(k.trim().toLowerCase())) apDraft.configs[k.trim().toLowerCase()] = cfg
    }
    const dkRaw = Array.isArray(rawAp.dk) ? rawAp.dk : Array.isArray(rawAp.defaultKinds) ? rawAp.defaultKinds : []
    apDraft.defaultKinds = dkRaw.filter(isPlanKind)
    apDraft.groupByAddress = rawAp.ga === 1 || rawAp.groupByAddress === true
    apDraft.planRunMode = rawAp.rm === '1by1' || rawAp.planRunMode === 'one-by-one' ? 'one-by-one' : 'together'
    apDraft.dropFulfilledPatterns = rawAp.df !== 0 && rawAp.dropFulfilledPatterns !== false
  }

  const defOpts = createDefaultVanityDraftOptions()
  const rawO = isRecord(raw.o) ? raw.o : isRecord(raw.options) ? raw.options : {}
  const smRaw = rawO.sm ?? rawO.stopMode
  const ssRaw = rawO.ss ?? rawO.seedScanMode
  const options: VanityDraftOptions = {
    chainMode: rawO.cm === 'b58' || rawO.chainMode === 'base58' ? 'base58' : 'evm',
    workerCount: clampInt(rawO.w ?? rawO.workerCount, 1, 16) ?? defOpts.workerCount,
    stopMode: smRaw === 'duration' || smRaw === 'manual' ? smRaw : 'matches',
    targetMatches: clampInt(rawO.tm ?? rawO.targetMatches, 1, 50) ?? defOpts.targetMatches,
    targetSeconds: clampInt(rawO.ts ?? rawO.targetSeconds, 1, 86_400) ?? defOpts.targetSeconds,
    maxRunMinutes: clampInt(rawO.mr ?? rawO.maxRunMinutes, 1, 1440) ?? defOpts.maxRunMinutes,
    maxAttemptsCap: clampInt(rawO.ma ?? rawO.maxAttemptsCap, 0, 1_000_000_000) ?? defOpts.maxAttemptsCap,
    autoSaveMatches: rawO.sv === 1 || rawO.autoSaveMatches === true,
    generationMode: rawO.gm === 'seed-12' || rawO.generationMode === 'seed-12' ? 'seed-12' : 'raw-key',
    seedScanMode: ssRaw === 'fast' || ssRaw === 'wide' ? ssRaw : 'main',
    seedWordCount: rawO.sw === 24 || rawO.seedWordCount === 24 ? 24 : 12,
    sort: typeof rawO.srt === 'string' ? rawO.srt.slice(0, 40) : typeof rawO.sort === 'string' ? rawO.sort.slice(0, 40) : defOpts.sort,
    histSort: typeof rawO.hs === 'string' ? rawO.hs.slice(0, 40) : typeof rawO.histSort === 'string' ? rawO.histSort.slice(0, 40) : defOpts.histSort,
  }

  let base58: VanityDraftState['base58']
  if (isRecord(raw.b58) && isB58Chain(raw.b58.c)) {
    const cleanMode = VALID_B58_MODES.find((m) => m === (isRecord(raw.b58) ? raw.b58.m : undefined)) ?? 'prefix'
    base58 = {
      chain: raw.b58.c,
      mode: cleanMode,
      pattern: typeof raw.b58.p === 'string' ? raw.b58.p.slice(0, 24) : '',
      caseSensitive: raw.b58.cs !== 0,
      secretMode: raw.b58.sm === 'seed-12' ? 'seed-12' : 'raw-key',
    }
  }

  return {
    v: VANITY_DRAFT_SCHEMA_VERSION,
    updatedAt: clampInt(raw.ts ?? raw.updatedAt, 0, 9_999_999_999_999) ?? Date.now(),
    patterns,
    targetGroups,
    addressPlan: apDraft,
    options,
    ...(base58 ? { base58 } : {}),
  }
}

export const serializeCompactDraft = (draft: VanityDraftState): string => JSON.stringify(compactVanityDraft(draft))
export const parseCompactDraftJson = (rawJson: string | null): VanityDraftState | null => {
  if (!rawJson) return null
  try { return expandVanityDraft(JSON.parse(rawJson)) } catch { return null }
}
export const estimateVanityDraftBytes = (draft: VanityDraftState): number =>
  new TextEncoder().encode(serializeCompactDraft(draft)).byteLength

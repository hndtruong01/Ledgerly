// lib/vanity-plan/build-plan.ts — Pure buildPlan with slot allocation, subset/duplicate suppression, 500-pattern cap, and per-address odds
import { compileVanityConfig } from '@/lib/vanity-compile'
import { buildPositionsResultFromSlots, computePatternPositionCount, feasibilityForPattern, formatDurationSeconds, isValidAddressBody, normalizeAddressBody, type FeasibilityResult } from '@/lib/vanity-positions'
import { deriveNotableTraitList } from '@/lib/vanity-quick-use'
import { MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityTargetGroup } from '@/lib/vanity-rules'
import { computePerAddressOdds, dedupeAndSuppressSubsets } from './overlap-dedupe'
import { computeAddressSlotAllocation } from './slot-allocation'
import { clampPlanLen } from './slot-ordering'
import type {
  AddressPlanItemConfig, AddressPlanSlotAllocation, BuildPlanOptions, PlannedVanityPattern,
  TypesPerAddressEntry, TypesPerAddressMap, VanityPlanBuildResult, VanityPlanKind,
} from './types'

export const MAX_PLAN_ADDRESSES = Number.POSITIVE_INFINITY
export const MAX_PLAN_PATTERNS = MAX_VANITY_PATTERNS
export const ALL_VANITY_PLAN_KINDS: readonly VanityPlanKind[] = ['prefix', 'suffix', 'both', 'fixed-positions', 'contains', 'traits']
export const DEFAULT_ENABLED_PLAN_KINDS: readonly VanityPlanKind[] = ['prefix', 'suffix', 'traits']

const EMPTY_FEASIBILITY: FeasibilityResult = {
  tries: 0, timeSeconds: 0, formattedTime: '—', probability: 0, band: 'red', label: 'Unrealistic', positionCount: 0, blocked: false,
}

export const formatShortPlanAddress = (address: string): string => {
  const clean = normalizeAddressBody(address)
  return clean.length < 8 ? address.trim().slice(0, 10) : `0x${clean.slice(0, 4)}…${clean.slice(-4)}`
}

export const formatPlanBatchTag = (sourceAddress: string, kind: string): string => {
  const clean = normalizeAddressBody(sourceAddress)
  const shortHex = clean.length >= 8 ? `${clean.slice(0, 4)}${clean.slice(-4)}` : clean.slice(0, 8)
  return `plan-${shortHex}-${kind}`.slice(0, 32)
}

export const formatPlanPatternLabel = (sourceAddress: string, kind: VanityPlanKind, detail?: string): string => {
  const shortAddr = formatShortPlanAddress(sourceAddress)
  const base = detail ? `${shortAddr} · ${kind} (${detail})` : `${shortAddr} · ${kind}`
  return base.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH)
}

export const createDefaultAddressPlanConfig = (addressLabel?: string, enabledKinds?: readonly VanityPlanKind[]): AddressPlanItemConfig => ({
  enabledKinds: enabledKinds ? [...enabledKinds] : [...DEFAULT_ENABLED_PLAN_KINDS],
  prefixLen: 4, suffixLen: 4, bothPrefixLen: 2, bothSuffixLen: 2,
  fixedCount: 4, fixedStrategy: 'inner', fixedSeed: 1337,
  containsLen: 4, containsMode: 'middle', containsSeed: 1337,
  overlapMode: 'avoid', overlapMaxPercent: 25,
  targetMatches: 1, caseSensitive: false, ...(addressLabel ? { addressLabel } : {}),
})

export const normalizeAddressPlanConfig = (entry?: TypesPerAddressEntry): AddressPlanItemConfig => {
  if (!entry) return createDefaultAddressPlanConfig()
  if ('enabledKinds' in entry) return { ...createDefaultAddressPlanConfig(entry.addressLabel), ...entry }
  return { ...createDefaultAddressPlanConfig(), enabledKinds: [...entry] }
}

const evaluatePatternFeasibility = (input: VanityPatternInput, speed: number, attemptsCap: number): FeasibilityResult => {
  const posCount = computePatternPositionCount(input)
  if (posCount > 9) {
    return feasibilityForPattern({ probability: Math.pow(16, -posCount), positionCount: posCount, speed, attemptsCap, confirmed: false })
  }
  const compiled = compileVanityConfig({ patterns: [input] })
  const first = compiled.compiledPatterns[0]
  if (!compiled.valid || !first) return { ...EMPTY_FEASIBILITY, positionCount: posCount }
  const effectivePos = Math.max(posCount, Math.round(first.effectiveHexChars))
  return feasibilityForPattern({ probability: first.probability, positionCount: effectivePos, speed, attemptsCap, confirmed: false })
}

const buildKindCandidatesForAddress = (
  rawAddress: string, kind: VanityPlanKind, cfg: AddressPlanItemConfig,
  alloc: AddressPlanSlotAllocation, speed: number, attemptsCap: number, allWallets?: readonly string[],
): PlannedVanityPattern[] => {
  const body = normalizeAddressBody(rawAddress)
  if (!isValidAddressBody(body)) return []
  const sourceAddress = `0x${body}`, sourceShort = formatShortPlanAddress(sourceAddress), batchTag = formatPlanBatchTag(sourceAddress, kind)
  const targetMatches = Math.max(1, Math.min(50, cfg.targetMatches ?? 1)), caseSensitive = Boolean(cfg.caseSensitive)

  const makeEntry = (pat: VanityPatternInput, detail?: string, planSlots?: readonly number[]): PlannedVanityPattern => ({
    ...pat,
    source: 'plan', label: formatPlanPatternLabel(sourceAddress, kind, detail), labelAuto: false,
    targetMatches, caseSensitive, sourceAddress, sourceShort,
    ...(cfg.addressLabel ? { sourceLabel: cfg.addressLabel } : {}),
    patternKind: kind, batchTag, ...(planSlots ? { planSlots } : {}),
    feasibility: evaluatePatternFeasibility(pat, speed, attemptsCap),
  })

  if (kind === 'prefix') {
    const len = clampPlanLen(cfg.prefixLen, 4), pre = body.slice(0, len)
    const slots = Array.from({ length: len }, (_, i) => i)
    return [makeEntry({ id: `plan-${body.slice(0, 6)}-pre-${len}`, mode: 'prefix', prefix: pre, suffix: '' }, `0x${pre}`, slots)]
  }
  if (kind === 'suffix') {
    const len = clampPlanLen(cfg.suffixLen, 4), suf = body.slice(40 - len)
    const slots = Array.from({ length: len }, (_, i) => 40 - len + i)
    return [makeEntry({ id: `plan-${body.slice(0, 6)}-suf-${len}`, mode: 'suffix', prefix: '', suffix: suf }, `…${suf}`, slots)]
  }
  if (kind === 'both') {
    const pLen = clampPlanLen(cfg.bothPrefixLen, 2), sLen = clampPlanLen(cfg.bothSuffixLen, 2)
    const pre = body.slice(0, pLen), suf = body.slice(40 - sLen)
    const slots = [...Array.from({ length: pLen }, (_, i) => i), ...Array.from({ length: sLen }, (_, i) => 40 - sLen + i)]
    return [makeEntry({ id: `plan-${body.slice(0, 6)}-both-${pLen}-${sLen}`, mode: 'both', prefix: pre, suffix: suf }, `${pre}…${suf}`, slots)]
  }
  if (kind === 'contains') {
    const previewAlloc = cfg.enabledKinds.includes('contains') ? alloc : computeAddressSlotAllocation(rawAddress, { ...cfg, enabledKinds: [...cfg.enabledKinds, 'contains'] }, allWallets)
    const slots = previewAlloc.containsSlots, offset = previewAlloc.containsOffset ?? 18, len = clampPlanLen(cfg.containsLen, 4)
    const sub = body.slice(offset, offset + len)
    return [makeEntry({ id: `plan-${body.slice(0, 6)}-cnt-${offset}-${len}`, mode: 'contains', prefix: sub, suffix: '' }, sub, slots)]
  }
  if (kind === 'fixed-positions') {
    const previewAlloc = cfg.enabledKinds.includes('fixed-positions') ? alloc : computeAddressSlotAllocation(rawAddress, { ...cfg, enabledKinds: [...cfg.enabledKinds, 'fixed-positions'] }, allWallets)
    if (previewAlloc.fixedSlots.length === 0) return []
    const sel = buildPositionsResultFromSlots(previewAlloc.fixedSlots, body, { wallets: allWallets, caseSensitive, speed, attemptsCap })
    return [makeEntry({ ...sel.pattern, id: `plan-${body.slice(0, 6)}-fix-${sel.slots.join('_')}` }, `${sel.slots.length} slots`, sel.slots)]
  }
  const traits = deriveNotableTraitList(sourceAddress)
  if (traits.length === 0) {
    const fallbackSub = body.slice(0, 3)
    return [makeEntry({ id: `plan-${body.slice(0, 6)}-trait-fb`, mode: 'prefix', prefix: fallbackSub, suffix: '' }, `0x${fallbackSub}`, [0, 1, 2])]
  }
  return traits.map((t, idx) => makeEntry({ ...t.pattern, id: `plan-${body.slice(0, 6)}-trait-${idx}` }, t.trait.kind))
}

export const buildPlan = (addresses: readonly string[], typesPerAddress: TypesPerAddressMap, options?: BuildPlanOptions): VanityPlanBuildResult => {
  const speed = Math.max(1, options?.speed ?? 100_000), attemptsCap = Math.max(1_000, options?.attemptsCap ?? 50_000_000)
  const cleanAddrs: string[] = [], seenAddr = new Set<string>()
  for (const raw of addresses) {
    const body = normalizeAddressBody(raw)
    if (!isValidAddressBody(body) || seenAddr.has(body)) continue
    seenAddr.add(body); cleanAddrs.push(`0x${body}`)
  }

  const chipFeasibilityByAddress: Record<string, Record<VanityPlanKind, FeasibilityResult>> = {}
  const slotAllocationByAddress: Record<string, AddressPlanSlotAllocation> = {}
  const rawCandidates: PlannedVanityPattern[] = []

  for (const addr of cleanAddrs) {
    const lower = addr.toLowerCase()
    const entry = typesPerAddress[addr] ?? typesPerAddress[lower] ?? typesPerAddress[normalizeAddressBody(addr)]
    const cfg = normalizeAddressPlanConfig(entry)
    const alloc = computeAddressSlotAllocation(addr, cfg, options?.allWallets ?? cleanAddrs)
    slotAllocationByAddress[lower] = alloc
    const kindMap: Record<VanityPlanKind, FeasibilityResult> = {
      prefix: EMPTY_FEASIBILITY, suffix: EMPTY_FEASIBILITY, both: EMPTY_FEASIBILITY,
      'fixed-positions': EMPTY_FEASIBILITY, contains: EMPTY_FEASIBILITY, traits: EMPTY_FEASIBILITY,
    }
    for (const k of ALL_VANITY_PLAN_KINDS) {
      const kCands = buildKindCandidatesForAddress(addr, k, cfg, alloc, speed, attemptsCap, options?.allWallets ?? cleanAddrs)
      kindMap[k] = kCands[0]?.feasibility ?? EMPTY_FEASIBILITY
      if (cfg.enabledKinds.includes(k)) for (const cand of kCands) rawCandidates.push(cand)
    }
    chipFeasibilityByAddress[lower] = kindMap
  }

  const { patterns: deduped, droppedDuplicatesCount, droppedSubsetsCount } = dedupeAndSuppressSubsets(rawCandidates)
  const cappedRaw = deduped.slice(0, MAX_PLAN_PATTERNS).map((pat, idx) => ({ ...pat, id: `plan-pat-${idx}-${pat.id}` }))
  const targetGroups: VanityTargetGroup[] = [], groupSeen = new Map<string, string>()
  const capped = options?.groupByAddress
    ? cappedRaw.map((pat) => {
        const body = normalizeAddressBody(pat.sourceAddress), gid = `tgt-${body.slice(0, 6)}-${body.slice(-4)}`
        if (!groupSeen.has(gid)) { groupSeen.set(gid, pat.sourceShort); targetGroups.push({ id: gid, label: pat.sourceShort, mode: 'and-all', minRules: 2, enforcement: 'worker' }) }
        return { ...pat, targetGroupId: gid, targetGroupLabel: pat.sourceShort }
      })
    : cappedRaw

  const sumProb = Math.min(1, capped.reduce((acc, p) => acc + p.feasibility.probability, 0))
  const combinedExpectedAttempts = sumProb > 0 ? Math.max(1, Math.round(1 / sumProb)) : 0
  const combinedTimeSeconds = combinedExpectedAttempts > 0 ? combinedExpectedAttempts / speed : 0
  const perAddressOddsByAddress = computePerAddressOdds(capped, cleanAddrs, slotAllocationByAddress, speed)

  return {
    patterns: capped, ...(targetGroups.length > 0 ? { targetGroups } : {}),
    rawCandidateCount: rawCandidates.length, dedupedCount: deduped.length, cappedCount: capped.length,
    droppedDuplicatesCount, droppedSubsetsCount, droppedCount: droppedDuplicatesCount + droppedSubsetsCount,
    wasCapped: deduped.length > MAX_PLAN_PATTERNS,
    combined: {
      combinedProbability: sumProb, combinedExpectedAttempts, combinedTimeSeconds,
      combinedFormattedTime: combinedExpectedAttempts > 0 ? formatDurationSeconds(combinedTimeSeconds) : '0s',
      hardestPattern: capped.length > 0 ? capped[capped.length - 1] ?? null : null,
    },
    chipFeasibilityByAddress, perAddressOddsByAddress, slotAllocationByAddress,
  }
}

// lib/vanity-plan/overlap-dedupe.ts — Cross-mode duplicate & position-subset suppression plus per-address odds
import { serializeFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { formatDurationSeconds, normalizeAddressBody } from '@/lib/vanity-positions'
import type { AddressPlanPerAddressOdds, AddressPlanSlotAllocation, PlannedVanityPattern } from './types'

export const extractAnchoredConstraintMap = (pat: PlannedVanityPattern): Map<number, string> | null => {
  const mode = pat.mode ?? 'prefix'
  const cs = Boolean(pat.caseSensitive)
  const norm = (s: string): string => (cs ? s : s.toLowerCase())
  const map = new Map<number, string>()

  if (mode === 'prefix') {
    const pre = norm((pat.prefix || '').trim())
    if (!pre) return null
    for (let i = 0; i < pre.length; i += 1) map.set(i, pre[i] ?? '')
    return map
  }
  if (mode === 'suffix') {
    const suf = norm((pat.suffix || '').trim())
    if (!suf) return null
    const start = 40 - suf.length
    for (let i = 0; i < suf.length; i += 1) map.set(start + i, suf[i] ?? '')
    return map
  }
  if (mode === 'both') {
    const pre = norm((pat.prefix || '').trim())
    const suf = norm((pat.suffix || '').trim())
    if (!pre && !suf) return null
    for (let i = 0; i < pre.length; i += 1) map.set(i, pre[i] ?? '')
    const start = 40 - suf.length
    for (let i = 0; i < suf.length; i += 1) map.set(start + i, suf[i] ?? '')
    return map
  }
  if (mode === 'fixed-positions' && pat.fixedPositions) {
    const entries = Object.entries(pat.fixedPositions)
    if (entries.length === 0) return null
    for (const [k, v] of entries) {
      const slot = Number.parseInt(k, 10)
      if (Number.isInteger(slot) && slot >= 0 && slot < 40 && typeof v === 'string' && v.length === 1) {
        map.set(slot, norm(v))
      }
    }
    return map.size > 0 ? map : null
  }
  return null
}

const canonicalConstraintKey = (pat: PlannedVanityPattern): string => {
  const cs = pat.caseSensitive ? '1' : '0'
  const anchored = extractAnchoredConstraintMap(pat)
  if (anchored && anchored.size > 0) {
    const pairs = Array.from(anchored.entries()).sort((a, b) => a[0] - b[0]).map(([s, c]) => `${s}:${c}`).join(',')
    return `anchored|${cs}|${pairs}`
  }
  const mode = pat.mode ?? 'prefix'
  const pre = (pat.prefix || '').trim()
  const suf = (pat.suffix || '').trim()
  const fix = pat.fixedPositions ? serializeFixedPositionsSpec(pat.fixedPositions) : ''
  return `mode|${mode}|${cs}|${pat.caseSensitive ? pre : pre.toLowerCase()}|${pat.caseSensitive ? suf : suf.toLowerCase()}|${fix}|${pat.length ?? 0}`
}

const isMapSubsetOf = (sub: Map<number, string>, sup: Map<number, string>): boolean => {
  if (sub.size >= sup.size) return false
  for (const [slot, ch] of sub.entries()) {
    if (sup.get(slot) !== ch) return false
  }
  return true
}

const isSlotArraySubsetOrEqual = (a: readonly number[], b: readonly number[]): 'equal' | 'subset' | 'none' => {
  if (a.length === 0 || b.length === 0 || a.length > b.length) return 'none'
  const setB = new Set(b)
  for (const s of a) if (!setB.has(s)) return 'none'
  return a.length === b.length ? 'equal' : 'subset'
}

export interface DedupeAndSubsetResult {
  patterns: PlannedVanityPattern[]
  droppedDuplicatesCount: number
  droppedSubsetsCount: number
}

export const dedupeAndSuppressSubsets = (rawCandidates: readonly PlannedVanityPattern[]): DedupeAndSubsetResult => {
  let droppedDuplicatesCount = 0
  let droppedSubsetsCount = 0

  // 1. Exact duplicate collapse across anchored modes (prefix/suffix/both/fixed-positions share canonical slot key)
  const uniqueMap = new Map<string, PlannedVanityPattern>()
  for (const cand of rawCandidates) {
    const key = canonicalConstraintKey(cand)
    if (uniqueMap.has(key)) {
      droppedDuplicatesCount += 1
    } else {
      uniqueMap.set(key, cand)
    }
  }
  const uniqueList = Array.from(uniqueMap.values())

  // 2. Per-address planSlots subset/equal elimination (covers Contains span vs Fixed overlap)
  const byAddr = new Map<string, PlannedVanityPattern[]>()
  for (const cand of uniqueList) {
    const key = cand.sourceAddress.toLowerCase()
    const list = byAddr.get(key) ?? []
    list.push(cand)
    byAddr.set(key, list)
  }
  const afterSameAddr: PlannedVanityPattern[] = []
  for (const group of byAddr.values()) {
    const sortedGroup = [...group].sort((a, b) => (b.planSlots?.length ?? 0) - (a.planSlots?.length ?? 0))
    const keptInGroup: PlannedVanityPattern[] = []
    for (const cand of sortedGroup) {
      const cSlots = cand.planSlots ?? []
      let dropKind: 'equal' | 'subset' | null = null
      if (cSlots.length > 0) {
        for (const larger of keptInGroup) {
          const rel = isSlotArraySubsetOrEqual(cSlots, larger.planSlots ?? [])
          if (rel === 'equal') { dropKind = 'equal'; break }
          if (rel === 'subset') { dropKind = 'subset'; break }
        }
      }
      if (dropKind === 'equal') droppedDuplicatesCount += 1
      else if (dropKind === 'subset') droppedSubsetsCount += 1
      else keptInGroup.push(cand)
    }
    for (const k of keptInGroup) afterSameAddr.push(k)
  }

  // 3. Global anchored position subset elimination across positional plan patterns (indexed by first slot:char token)
  const indexed = afterSameAddr.map((pat, orderIdx) => ({
    pat, orderIdx, map: pat.patternKind === 'traits' ? null : extractAnchoredConstraintMap(pat),
  }))
  indexed.sort((a, b) => (b.map?.size ?? 0) - (a.map?.size ?? 0) || a.orderIdx - b.orderIdx)

  const supersetBucket = new Map<string, Array<{ cs: boolean; map: Map<number, string> }>>()
  const finalKept: Array<{ pat: PlannedVanityPattern; orderIdx: number }> = []

  for (const item of indexed) {
    if (!item.map || item.map.size === 0) {
      finalKept.push({ pat: item.pat, orderIdx: item.orderIdx })
      continue
    }
    const cs = Boolean(item.pat.caseSensitive)
    const firstEntry = item.map.entries().next().value
    let isSubset = false
    if (firstEntry) {
      const bucket = supersetBucket.get(`${cs ? '1' : '0'}:${firstEntry[0]}:${firstEntry[1]}`) ?? []
      for (const sup of bucket) {
        if (sup.cs === cs && isMapSubsetOf(item.map, sup.map)) { isSubset = true; break }
      }
    }
    if (isSubset) {
      droppedSubsetsCount += 1
      continue
    }
    for (const [slot, ch] of item.map.entries()) {
      const bKey = `${cs ? '1' : '0'}:${slot}:${ch}`
      const arr = supersetBucket.get(bKey) ?? []
      arr.push({ cs, map: item.map })
      supersetBucket.set(bKey, arr)
    }
    finalKept.push({ pat: item.pat, orderIdx: item.orderIdx })
  }

  finalKept.sort((a, b) => a.pat.feasibility.tries - b.pat.feasibility.tries || a.orderIdx - b.orderIdx)
  return {
    patterns: finalKept.map((x) => x.pat),
    droppedDuplicatesCount,
    droppedSubsetsCount,
  }
}

export const computePerAddressOdds = (
  patterns: readonly PlannedVanityPattern[],
  addresses: readonly string[],
  slotAllocationByAddress: Readonly<Record<string, AddressPlanSlotAllocation>>,
  speed: number,
): Record<string, AddressPlanPerAddressOdds> => {
  const grouped = new Map<string, PlannedVanityPattern[]>()
  for (const p of patterns) {
    const key = `0x${normalizeAddressBody(p.sourceAddress).toLowerCase()}`
    const arr = grouped.get(key) ?? []
    arr.push(p)
    grouped.set(key, arr)
  }
  const out: Record<string, AddressPlanPerAddressOdds> = {}
  for (const raw of addresses) {
    const lower = `0x${normalizeAddressBody(raw).toLowerCase()}`
    const pats = grouped.get(lower) ?? []
    const sumProb = Math.min(1, pats.reduce((acc, p) => acc + p.feasibility.probability, 0))
    const expectedAttempts = sumProb > 0 ? Math.max(1, Math.round(1 / sumProb)) : 0
    const formattedTime = expectedAttempts > 0 ? formatDurationSeconds(expectedAttempts / Math.max(1, speed)) : '—'
    const alloc = slotAllocationByAddress[lower]
    const note = alloc?.clampNote ?? alloc?.skipNote
    out[lower] = { patternCount: pats.length, combinedProbability: sumProb, expectedAttempts, formattedTime, ...(note ? { note } : {}) }
  }
  return out
}

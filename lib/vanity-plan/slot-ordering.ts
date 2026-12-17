// lib/vanity-plan/slot-ordering.ts — Deterministic slot ordering strategies (inner, spread, random with seed, smart, block) and overlap filtering
import { computeSlotSmartScore } from '@/lib/vanity-positions'
import type { PlanContainsMode, PlanFixedStyle, PlanOverlapMode } from './types'

const TOTAL_SLOTS = 40

export const mulberry32 = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const clampPlanLen = (val: number | undefined, fallback: number, max: number = 12): number => {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : fallback
  return Math.max(1, Math.min(max, n))
}

export const clampFixedCount = (val: number | undefined, fallback: number = 4): number => {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : fallback
  return Math.max(1, Math.min(9, n))
}

export const clampOverlapPercent = (val: number | undefined, fallback: number = 25): number => {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : fallback
  return Math.max(0, Math.min(100, n))
}

export const orderInward = (pool: readonly number[]): number[] => {
  const ordered: number[] = []
  let left = 0
  let right = pool.length - 1
  while (left <= right) {
    const lVal = pool[left]
    if (lVal !== undefined) ordered.push(lVal)
    if (left !== right) {
      const rVal = pool[right]
      if (rVal !== undefined) ordered.push(rVal)
    }
    left += 1
    right -= 1
  }
  return ordered
}

const pickSpread = (pool: readonly number[], count: number): number[] => {
  if (pool.length === 0 || count <= 0) return []
  if (count === 1) {
    const mid = pool[Math.floor((pool.length - 1) / 2)]
    return mid !== undefined ? [mid] : []
  }
  const picked = new Set<number>()
  const out: number[] = []
  const denom = Math.max(1, Math.min(count, pool.length) - 1)
  for (let i = 0; i < Math.min(count, pool.length); i += 1) {
    const slot = pool[Math.round((i * (pool.length - 1)) / denom)]
    if (slot !== undefined && !picked.has(slot)) { picked.add(slot); out.push(slot) }
  }
  for (const slot of pool) {
    if (out.length >= count) break
    if (!picked.has(slot)) { picked.add(slot); out.push(slot) }
  }
  return out
}

const orderShuffled = (pool: readonly number[], seed: number): number[] => {
  const arr = [...pool]
  const rng = mulberry32(seed)
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = arr[i] ?? 0; arr[i] = arr[j] ?? 0; arr[j] = tmp
  }
  return arr
}

export const orderFixedCandidatePool = (params: {
  style: PlanFixedStyle; basePool: readonly number[]; freeSlots: readonly number[]; occupiedSet: ReadonlySet<number>
  reqFixed: number; fixedSeed: number; blockStart: number; body: string; caseSensitive?: boolean; allWallets?: readonly string[]
}): number[] => {
  const { style, basePool, freeSlots, occupiedSet, reqFixed, fixedSeed, blockStart, body, caseSensitive, allWallets } = params
  if (style === 'spread') {
    const primary = pickSpread(basePool, Math.min(reqFixed, basePool.length))
    const tail = pickSpread(basePool.filter((s) => !occupiedSet.has(s)), Math.min(reqFixed, freeSlots.length))
    const seen = new Set(primary)
    const merged = [...primary, ...tail.filter((s) => !seen.has(s))]
    for (const s of freeSlots) if (!merged.includes(s)) merged.push(s)
    return merged
  }
  if (style === 'random') return orderShuffled(basePool, fixedSeed)
  if (style === 'block') return [...basePool.filter((s) => s >= blockStart), ...basePool.filter((s) => s < blockStart)]
  if (style === 'smart') {
    const scored = basePool.map((s) => ({
      s, score: computeSlotSmartScore(s, body[s] ?? '0', { wallets: allWallets, caseSensitive }).total,
    }))
    scored.sort((a, b) => b.score - a.score)
    return scored.map((x) => x.s)
  }
  return orderInward(basePool)
}

export const resolveContainsOffset = (params: {
  len: number; mode: PlanContainsMode; seed: number; explicitOffset?: number
  occupiedBeforeContains: ReadonlySet<number>; overlapMode: PlanOverlapMode
}): number => {
  const maxOff = Math.max(0, TOTAL_SLOTS - params.len)
  if (params.mode === 'random') {
    const candidates: number[] = Array.from({ length: maxOff + 1 }, (_, i) => i)
    const freeWindows = params.overlapMode === 'avoid'
      ? candidates.filter((o) => {
          for (let i = 0; i < params.len; i += 1) if (params.occupiedBeforeContains.has(o + i)) return false
          return true
        })
      : []
    const pool = freeWindows.length > 0 ? freeWindows : candidates
    return pool[Math.floor(mulberry32(params.seed)() * pool.length)] ?? Math.floor(maxOff / 2)
  }
  if (typeof params.explicitOffset === 'number' && Number.isFinite(params.explicitOffset)) {
    return Math.max(0, Math.min(maxOff, Math.floor(params.explicitOffset)))
  }
  return Math.floor(maxOff / 2)
}

export const selectEligibleFromOrdered = (
  orderedCandidates: readonly number[], reqCount: number, occupiedSet: ReadonlySet<number>,
  overlapMode: PlanOverlapMode, overlapMaxPercent: number,
): number[] => {
  if (reqCount <= 0) return []
  const maxOverlap = overlapMode === 'avoid' ? 0 : overlapMode === 'allow' ? reqCount : Math.floor((reqCount * overlapMaxPercent) / 100)
  const chosen: number[] = []
  let overlapUsed = 0
  const countFreeAfter = (idx: number): number => {
    let n = 0
    for (let j = idx + 1; j < orderedCandidates.length; j += 1) {
      const s = orderedCandidates[j]
      if (s !== undefined && !occupiedSet.has(s)) n += 1
    }
    return n
  }
  for (let i = 0; i < orderedCandidates.length && chosen.length < reqCount; i += 1) {
    const slot = orderedCandidates[i]
    if (slot === undefined || slot < 0 || slot >= TOTAL_SLOTS) continue
    if (!occupiedSet.has(slot)) { chosen.push(slot); continue }
    if (overlapUsed < maxOverlap) {
      const remaining = reqCount - chosen.length - 1
      if (maxOverlap - (overlapUsed + 1) + countFreeAfter(i) >= remaining || overlapMode === 'allow') {
        chosen.push(slot); overlapUsed += 1
      }
    }
  }
  return chosen.sort((a, b) => a - b)
}

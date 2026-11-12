// lib/vanity-positions/select-positions.ts — Pure function position selection for 6 strategies
import type { FixedPositionMap } from '@/lib/vanity-fixed-positions'
import { feasibility } from './feasibility'
import {
  isValidAddressBody,
  normalizeAddressBody,
  toFixedPositionsPattern,
} from './pattern'
import {
  computeSelectionSmartScore,
  computeSlotSmartScore,
} from './smart-score'
import type {
  PositionalContext,
  PositionStrategy,
  SelectPositionsResult,
} from './types'

export const selectEndsOrder = (count: number): number[] => {
  const slots: number[] = []
  for (let i = 0; i < 20 && slots.length < count; i++) {
    slots.push(i)
    if (slots.length < count) {
      slots.push(39 - i)
    }
  }
  return slots
}

export const selectEndsSlots = (count: number): number[] => {
  return selectEndsOrder(count).sort((a, b) => a - b)
}

export const selectSpreadSlots = (count: number): number[] => {
  if (count <= 1) return [0]
  const slots: number[] = []
  const step = 39 / (count - 1)
  for (let i = 0; i < count; i++) {
    slots.push(Math.round(i * step))
  }
  return slots.sort((a, b) => a - b)
}

export const selectBlockSlots = (count: number, blockStart: number): number[] => {
  const maxStart = Math.max(0, 40 - count)
  const safeStart = Math.max(0, Math.min(blockStart, maxStart))
  const slots: number[] = []
  for (let i = 0; i < count; i++) {
    slots.push(safeStart + i)
  }
  return slots
}

export const selectRandomSlots = (
  count: number,
  randomFn?: () => number
): number[] => {
  const rng = randomFn ?? Math.random
  const pool: number[] = []
  for (let i = 0; i < 40; i++) pool.push(i)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const temp = pool[i] ?? 0
    pool[i] = pool[j] ?? 0
    pool[j] = temp
  }
  return pool.slice(0, count).sort((a, b) => a - b)
}

export const selectManualSlots = (
  count: number,
  manualSlots?: readonly number[]
): number[] => {
  const valid = new Set<number>()
  if (manualSlots) {
    for (const slot of manualSlots) {
      if (Number.isInteger(slot) && slot >= 0 && slot < 40) {
        valid.add(slot)
      }
    }
  }
  const chosen = Array.from(valid).slice(0, count)
  if (chosen.length < count) {
    const ends = selectEndsOrder(40)
    for (const s of ends) {
      if (chosen.length >= count) break
      if (!chosen.includes(s)) chosen.push(s)
    }
  }
  return chosen.sort((a, b) => a - b)
}

export const selectSmartSlots = (
  count: number,
  body: string,
  context?: PositionalContext
): number[] => {
  const scored: Array<{ slot: number; score: number; isDigit: boolean }> = []
  for (let slot = 0; slot < 40; slot++) {
    const char = body[slot] ?? '0'
    const breakdown = computeSlotSmartScore(slot, char, context)
    scored.push({
      slot,
      score: breakdown.total,
      isDigit: /^[0-9]$/.test(char),
    })
  }
  scored.sort((a, b) => b.score - a.score)

  const selectedSlots: number[] = []
  for (const item of scored) {
    if (selectedSlots.length >= count) break
    selectedSlots.push(item.slot)
  }

  return selectedSlots.sort((a, b) => a - b)
}

export const buildPositionsResultFromSlots = (
  chosenSlots: readonly number[],
  sourceAddress: string,
  context?: PositionalContext
): SelectPositionsResult => {
  const body = normalizeAddressBody(sourceAddress)
  const isCaseSensitive = Boolean(context?.caseSensitive)
  const positions: FixedPositionMap = {}
  for (const slot of chosenSlots) {
    const rawChar = body[slot]
    if (typeof rawChar === 'string') {
      positions[slot] = isCaseSensitive ? rawChar : rawChar.toLowerCase()
    }
  }
  const pattern = toFixedPositionsPattern(positions)
  const smartScore = computeSelectionSmartScore(positions, context)
  const feas = feasibility(
    positions,
    isCaseSensitive,
    context?.speed ?? 100_000,
    context?.attemptsCap ?? 10_000_000
  )
  return {
    positions,
    pattern,
    smartScore,
    feasibility: feas,
    slots: [...chosenSlots],
  }
}

export const selectPositions = (
  strategy: PositionStrategy,
  n: number,
  sourceAddress: string,
  context?: PositionalContext
): SelectPositionsResult => {
  const body = normalizeAddressBody(sourceAddress)
  if (!isValidAddressBody(body)) {
    throw new Error(
      `Invalid source address '${sourceAddress}'. Must be 40 hexadecimal characters.`
    )
  }

  const safeCount = Math.max(1, Math.min(9, Math.floor(n)))

  let chosenSlots: number[]
  if (strategy === 'ends') {
    chosenSlots = selectEndsSlots(safeCount)
  } else if (strategy === 'spread') {
    chosenSlots = selectSpreadSlots(safeCount)
  } else if (strategy === 'block') {
    chosenSlots = selectBlockSlots(safeCount, context?.blockStart ?? 0)
  } else if (strategy === 'random') {
    chosenSlots = selectRandomSlots(safeCount, context?.randomFn)
  } else if (strategy === 'manual') {
    chosenSlots = selectManualSlots(safeCount, context?.manualSlots)
  } else {
    chosenSlots = selectSmartSlots(safeCount, body, context)
  }

  return buildPositionsResultFromSlots(chosenSlots, body, context)
}

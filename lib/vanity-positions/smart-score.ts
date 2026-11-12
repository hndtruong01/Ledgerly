// lib/vanity-positions/smart-score.ts — Scoring for ends visibility, digit preference, cohort uniqueness, and char mix
import type { FixedPositionMap } from '@/lib/vanity-fixed-positions'
import { normalizeAddressBody } from './pattern'
import type {
  PositionalContext,
  PositionalFrequencyTable,
  SmartScoreBreakdown,
} from './types'

export const buildPositionalFrequencyTable = (
  wallets: readonly string[]
): PositionalFrequencyTable => {
  const table: PositionalFrequencyTable = {}
  for (const raw of wallets) {
    const body = normalizeAddressBody(raw).toLowerCase()
    if (body.length < 40) continue
    for (let slot = 0; slot < 40; slot++) {
      const ch = body[slot]
      if (!ch) continue
      const slotMap = table[slot] ?? {}
      const curCount = slotMap[ch] ?? 0
      slotMap[ch] = curCount + 1
      table[slot] = slotMap
    }
  }
  return table
}

export const computeEndsVisibilityScore = (slot: number): number => {
  if (slot < 0 || slot >= 40) return 0
  const distFromEdge = Math.min(slot, 39 - slot)
  if (distFromEdge <= 3) return 35
  if (distFromEdge <= 7) return 20
  if (distFromEdge <= 12) return 12
  return 5
}

export const computeDigitPreferenceScore = (
  char: string,
  caseSensitive: boolean
): number => {
  const isDigit = /^[0-9]$/.test(char)
  if (caseSensitive) {
    // Digits retain 1/16 probability; letters halve to 1/32 for checksum matching
    return isDigit ? 25 : 8
  }
  return 15
}

export const computeSlotUniquenessScore = (
  slot: number,
  char: string,
  context?: PositionalContext
): number => {
  const table =
    context?.frequencyTable ??
    (context?.wallets ? buildPositionalFrequencyTable(context.wallets) : undefined)

  if (!table) return 20

  const slotMap = table[slot]
  if (!slotMap) return 30

  const normalizedChar = (
    context?.caseSensitive ? char : char.toLowerCase()
  ).toLowerCase()
  const matches = slotMap[normalizedChar] ?? 0

  if (matches === 0) return 30
  if (matches === 1) return 15
  return 0
}

export const computeSlotSmartScore = (
  slot: number,
  char: string,
  context?: PositionalContext
): SmartScoreBreakdown => {
  const ends = computeEndsVisibilityScore(slot)
  const isCaseSensitive = Boolean(context?.caseSensitive)
  const digit = computeDigitPreferenceScore(char, isCaseSensitive)
  const uniq = computeSlotUniquenessScore(slot, char, context)
  const total = ends + digit + uniq

  return {
    endsVisibility: ends,
    digitPreference: digit,
    uniqueness: uniq,
    mixBonus: 0,
    total,
  }
}

export const computeSelectionSmartScore = (
  positions: FixedPositionMap,
  context?: PositionalContext
): SmartScoreBreakdown => {
  const slots = Object.keys(positions)
    .map((k) => Number.parseInt(k, 10))
    .filter((k) => Number.isInteger(k) && k >= 0 && k < 40)

  if (slots.length === 0) {
    return {
      endsVisibility: 0,
      digitPreference: 0,
      uniqueness: 0,
      mixBonus: 0,
      total: 0,
    }
  }

  let totalEnds = 0
  let totalDigit = 0
  let totalUniq = 0
  let hasDigit = false
  let hasAlpha = false

  for (const slot of slots) {
    const rawChar = positions[slot]
    if (typeof rawChar !== 'string') continue
    const breakdown = computeSlotSmartScore(slot, rawChar, context)
    totalEnds += breakdown.endsVisibility
    totalDigit += breakdown.digitPreference
    totalUniq += breakdown.uniqueness
    if (/^[0-9]$/.test(rawChar)) hasDigit = true
    if (/^[a-fA-F]$/.test(rawChar)) hasAlpha = true
  }

  const mixBonus = hasDigit && hasAlpha ? 10 : 0
  const grandTotal = totalEnds + totalDigit + totalUniq + mixBonus

  return {
    endsVisibility: totalEnds,
    digitPreference: totalDigit,
    uniqueness: totalUniq,
    mixBonus,
    total: grandTotal,
  }
}

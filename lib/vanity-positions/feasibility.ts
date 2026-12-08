// lib/vanity-positions/feasibility.ts — Feasibility calculation for fixed-positions and substring patterns
import { parseFixedPositionsSpec, type FixedPositionMap } from '@/lib/vanity-fixed-positions'
import { resolveMultiAndParts } from '@/lib/vanity-multi-and'
import type { CompiledVanityPattern, VanityPatternInput } from '@/lib/vanity-rules'
import type { FeasibilityBand, FeasibilityLabel, FeasibilityResult } from './types'

export const formatDurationSeconds = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Instant'
  if (seconds < 1) return '< 1s'
  if (seconds < 60) return `${Math.round(seconds)}s`
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60)
    const secs = Math.round(seconds % 60)
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600)
    const mins = Math.round((seconds % 3600) / 60)
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
  }
  const days = Math.floor(seconds / 86400)
  const remHours = Math.round((seconds % 86400) / 3600)
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`
}

export const bandToFeasibilityLabel = (band: FeasibilityBand): FeasibilityLabel =>
  band === 'green' ? 'Feasible' : band === 'yellow' ? 'Hard' : 'Unrealistic'

const cleanHexLen = (raw: string | undefined): number => {
  if (!raw) return 0
  return raw.trim().replace(/^0x/i, '').length
}

export const computePatternPositionCount = (
  pattern: VanityPatternInput,
  compiled?: CompiledVanityPattern
): number => {
  const mode = pattern.mode ?? 'prefix'
  if (mode === 'fixed-positions') {
    const pos = pattern.fixedPositions ?? parseFixedPositionsSpec(pattern.prefix)
    return Object.keys(pos).length
  }
  if (mode === 'prefix') return cleanHexLen(pattern.prefix)
  if (mode === 'suffix') return cleanHexLen(pattern.suffix || pattern.prefix)
  if (mode === 'both') return cleanHexLen(pattern.prefix) + cleanHexLen(pattern.suffix)
  if (mode === 'contains') return cleanHexLen(pattern.prefix || pattern.suffix)
  if (mode === 'multi-substring-and') {
    const parts = resolveMultiAndParts(pattern)
    return parts.cleanPrefix.length + parts.cleanSuffix.length + parts.substrings.reduce((acc, s) => acc + s.length, 0)
  }
  if (compiled) return Math.max(1, Math.round(compiled.effectiveHexChars))
  return pattern.length ?? 0
}

export const feasibilityForPattern = (params: {
  probability: number
  positionCount: number
  speed?: number
  attemptsCap?: number
  confirmed?: boolean
}): FeasibilityResult => {
  const count = Math.max(0, Math.floor(params.positionCount))
  if (count === 0 || params.probability >= 1 || params.probability <= 0) {
    return {
      tries: 0,
      timeSeconds: 0,
      formattedTime: '0s',
      probability: 1,
      band: 'green',
      label: 'Feasible',
      positionCount: 0,
      blocked: false,
    }
  }

  const prob = Math.max(0, Math.min(1, params.probability))
  const tries = prob > 0 ? Math.max(1, Math.round(1 / prob)) : Number.POSITIVE_INFINITY
  const safeSpeed = Math.max(1, params.speed ?? 100_000)
  const cap = params.attemptsCap ?? 10_000_000
  const timeSeconds = tries / safeSpeed
  const formattedTime = formatDurationSeconds(timeSeconds)

  if (count > 9) {
    const isBlocked = !params.confirmed
    return {
      tries,
      timeSeconds,
      formattedTime,
      probability: prob,
      band: 'red',
      label: 'Unrealistic',
      positionCount: count,
      blocked: isBlocked,
      warning: isBlocked
        ? `Feasibility blocks Start above 9 positions (selected ${count}; confirm to enable Start).`
        : `Confirmed > 9 positions (${count} positions, ~${formattedTime}).`,
    }
  }

  let band: FeasibilityBand = 'green'
  let warning: string | undefined

  if (timeSeconds > 86400) {
    band = 'red'
    warning = `Estimated search time (${formattedTime}) exceeds 24 hours.`
  } else if (timeSeconds > 300 || tries > cap) {
    band = 'yellow'
    warning = `Moderate search duration (~${formattedTime}).`
  }

  return {
    tries,
    timeSeconds,
    formattedTime,
    probability: prob,
    band,
    label: bandToFeasibilityLabel(band),
    positionCount: count,
    blocked: false,
    warning,
  }
}

export const feasibility = (
  positions: FixedPositionMap,
  caseSensitive: boolean = false,
  speed: number = 100_000,
  attemptsCap: number = 10_000_000,
  confirmed: boolean = false
): FeasibilityResult => {
  const keys = Object.keys(positions)
    .map((k) => Number.parseInt(k, 10))
    .filter((k) => Number.isInteger(k) && k >= 0 && k < 40)

  const count = keys.length
  if (count === 0) {
    return feasibilityForPattern({ probability: 1, positionCount: 0, speed, attemptsCap, confirmed })
  }

  let alphaCount = 0
  for (const slot of keys) {
    const ch = positions[slot]
    if (caseSensitive && typeof ch === 'string' && /[a-fA-F]/.test(ch)) {
      alphaCount += 1
    }
  }

  const prob = Math.pow(16, -count) * Math.pow(2, -alphaCount)
  return feasibilityForPattern({
    probability: prob,
    positionCount: count,
    speed,
    attemptsCap,
    confirmed,
  })
}

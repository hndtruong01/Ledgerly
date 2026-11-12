// lib/vanity-positions/feasibility.ts — Feasibility calculation for fixed positions
import type { FixedPositionMap } from '@/lib/vanity-fixed-positions'
import type { FeasibilityBand, FeasibilityResult } from './types'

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

export const feasibility = (
  positions: FixedPositionMap,
  caseSensitive: boolean = false,
  speed: number = 100_000,
  attemptsCap: number = 10_000_000
): FeasibilityResult => {
  const keys = Object.keys(positions)
    .map((k) => Number.parseInt(k, 10))
    .filter((k) => Number.isInteger(k) && k >= 0 && k < 40)

  const count = keys.length

  if (count === 0) {
    return {
      tries: 0,
      timeSeconds: 0,
      formattedTime: '0s',
      probability: 1,
      band: 'green',
      blocked: false,
    }
  }

  let alphaCount = 0
  for (const slot of keys) {
    const ch = positions[slot]
    if (caseSensitive && typeof ch === 'string' && /[a-fA-F]/.test(ch)) {
      alphaCount += 1
    }
  }

  // Exact combinatorics: (1/16)^count * (1/2)^alphaCount
  const prob = Math.pow(16, -count) * Math.pow(2, -alphaCount)
  const tries = prob > 0 ? Math.round(1 / prob) : Number.POSITIVE_INFINITY
  const safeSpeed = Math.max(1, speed)
  const timeSeconds = tries / safeSpeed
  const formattedTime = formatDurationSeconds(timeSeconds)

  // Hard rule from RULES.md section 1: feasibility blocks Start above 9 fixed positions
  if (count > 9) {
    return {
      tries,
      timeSeconds,
      formattedTime,
      probability: prob,
      band: 'red',
      blocked: true,
      warning: `Feasibility blocks Start above 9 fixed positions per RULES.md (requested ${count}).`,
    }
  }

  let band: FeasibilityBand = 'green'
  let warning: string | undefined

  if (timeSeconds > 86400) {
    band = 'red'
    warning = `Estimated search time (${formattedTime}) exceeds 24 hours.`
  } else if (timeSeconds > 300 || tries > attemptsCap) {
    band = 'yellow'
    warning = `Moderate search duration (~${formattedTime}).`
  }

  return {
    tries,
    timeSeconds,
    formattedTime,
    probability: prob,
    band,
    blocked: false,
    warning,
  }
}

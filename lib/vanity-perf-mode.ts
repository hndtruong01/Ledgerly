// lib/vanity-perf-mode.ts — Performance mode heuristics, memoized pattern feasibility cache, and phone worker limits
import {
  computePatternPositionCount,
  feasibilityForPattern,
  formatDurationSeconds,
} from '@/lib/vanity-positions/feasibility'
import type { FeasibilityResult } from '@/lib/vanity-positions/types'
import type { CompiledVanityPattern, VanityPatternInput } from '@/lib/vanity-rules'

export const PERFORMANCE_MODE_PATTERN_THRESHOLD = 100
export const PERF_MODE_LOG_INTERVAL_MS = 500
export const STANDARD_LOG_INTERVAL_MS = 250

export const isPerformanceModeActive = (patternCount: number): boolean =>
  patternCount > PERFORMANCE_MODE_PATTERN_THRESHOLD

export const getLiveLogThrottleInterval = (isPerfMode: boolean): number =>
  isPerfMode ? PERF_MODE_LOG_INTERVAL_MS : STANDARD_LOG_INTERVAL_MS

export const computePatternSignature = (
  p: VanityPatternInput,
  speed: number,
  confirmed?: boolean
): string => {
  const parts = [
    p.id,
    p.mode ?? 'prefix',
    p.prefix,
    p.suffix ?? '',
    p.length ?? 0,
    p.freeChars ? '1' : '0',
    p.caseSensitive ? '1' : '0',
    Math.round(speed),
    confirmed ? '1' : '0',
  ]
  return parts.join('|')
}

const ROW_FEASIBILITY_CACHE = new Map<string, FeasibilityResult>()
const MAX_FEASIBILITY_CACHE_SIZE = 2000

export const getMemoizedRowFeasibility = (
  pattern: VanityPatternInput,
  compiled: CompiledVanityPattern | undefined,
  speed: number,
  confirmedOver9: boolean
): FeasibilityResult | null => {
  if (!compiled) return null

  const sig = computePatternSignature(pattern, speed, confirmedOver9)
  const cached = ROW_FEASIBILITY_CACHE.get(sig)
  if (cached) return cached

  const positionCount = computePatternPositionCount(pattern, compiled)
  const res = feasibilityForPattern({
    probability: compiled.probability,
    positionCount,
    speed,
    confirmed: confirmedOver9,
  })

  if (ROW_FEASIBILITY_CACHE.size >= MAX_FEASIBILITY_CACHE_SIZE) {
    ROW_FEASIBILITY_CACHE.clear()
  }
  ROW_FEASIBILITY_CACHE.set(sig, res)
  return res
}

export const clearFeasibilityCache = (): void => {
  ROW_FEASIBILITY_CACHE.clear()
}

interface CachedCombinedEstimate {
  key: string
  attempts: number
  meanSeconds: number
  formattedEta: string
}

let lastCombinedEstimate: CachedCombinedEstimate | null = null

export const getMemoizedCombinedEstimate = (
  combinedAttempts: number,
  effectiveSpeed: number,
  patternCount: number
): { meanSeconds: number; formattedEta: string } => {
  const safeSpeed = Math.max(1, effectiveSpeed)
  const key = `${combinedAttempts}:${safeSpeed}:${patternCount}`

  if (lastCombinedEstimate && lastCombinedEstimate.key === key) {
    return {
      meanSeconds: lastCombinedEstimate.meanSeconds,
      formattedEta: lastCombinedEstimate.formattedEta,
    }
  }

  const meanSeconds = combinedAttempts > 0 ? combinedAttempts / safeSpeed : 0
  const formattedEta = formatDurationSeconds(meanSeconds)
  lastCombinedEstimate = { key, attempts: combinedAttempts, meanSeconds, formattedEta }

  return { meanSeconds, formattedEta }
}

export const shouldSkipHeavyRecalcWhileRunning = (
  patternCount: number,
  isRunning: boolean
): boolean => isPerformanceModeActive(patternCount) && isRunning

export interface PhoneWorkerCapResult {
  cap: number
  balancedDefault: number
  isCapped: boolean
  isPhone: boolean
  hardwareConcurrency: number
  note: string | null
}

export const resolvePhoneWorkerCap = (
  isMobileTouch: boolean,
  windowWidth: number,
  hardwareConcurrency: number = 4,
  maxWorkers: number = 8
): PhoneWorkerCapResult => {
  const isPhone = isMobileTouch || windowWidth < 640
  const safeCores = Math.max(1, Math.floor(hardwareConcurrency))
  const safeMax = Math.max(1, Math.floor(maxWorkers))
  const coresMinusTwo = Math.max(1, safeCores - 2)
  const cap = isPhone ? Math.min(safeMax, coresMinusTwo) : safeMax
  const isCapped = isPhone && cap < safeMax
  const balancedDefault = Math.min(4, cap)

  const note = isCapped
    ? `Phone cap: max ${cap} workers (${safeCores} cores - 2); default Balanced`
    : null

  return {
    cap,
    balancedDefault,
    isCapped,
    isPhone,
    hardwareConcurrency: safeCores,
    note,
  }
}

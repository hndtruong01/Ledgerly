// lib/address-traits/speed-store.ts — Persists and resolves Vanity benchmark speed with safe run-history and hardware baseline fallback
import { loadVanityHistory } from '@/lib/vanity-presets'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { TraitSpeedCalibration } from './types'

export const MEASURED_SPEED_STORAGE_KEY = 'ledgerly.vanity.measured_speed.v1'
export const DEFAULT_PER_WORKER_BASELINE_SPEED = 45_000

export const getBaselineFallbackSpeed = (workerCount?: number): number => {
  const hw = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency - 1 : 4
  const workers = Math.max(1, Math.min(8, Math.floor(workerCount ?? hw)))
  return DEFAULT_PER_WORKER_BASELINE_SPEED * workers
}

interface StoredSpeedPayload {
  speed: number
  source: 'measured-benchmark' | 'recent-run'
  updatedAt: string
}

export const saveMeasuredVanitySpeed = (
  speed: number,
  source: 'measured-benchmark' | 'recent-run' = 'measured-benchmark'
): void => {
  if (typeof window === 'undefined' || !Number.isFinite(speed) || speed <= 0) return
  try {
    const payload: StoredSpeedPayload = {
      speed: Math.round(speed),
      source,
      updatedAt: formatVietnamIsoTimestamp(),
    }
    window.localStorage.setItem(MEASURED_SPEED_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore storage quota errors
  }
}

export const readStoredMeasuredVanitySpeed = (): TraitSpeedCalibration | null => {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(MEASURED_SPEED_STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const rawSpeed = 'speed' in parsed ? parsed.speed : undefined
    if (typeof rawSpeed !== 'number' || !Number.isFinite(rawSpeed) || rawSpeed <= 0) {
      return null
    }
    const rawSource = 'source' in parsed ? parsed.source : undefined
    const rawUpdated = 'updatedAt' in parsed ? parsed.updatedAt : undefined
    const source = rawSource === 'recent-run' ? 'recent-run' : 'measured-benchmark'
    return {
      speed: Math.round(rawSpeed),
      source,
      updatedAt: typeof rawUpdated === 'string' ? rawUpdated : null,
    }
  } catch {
    return null
  }
}

export const resolveTraitSpeedCalibration = (
  runs?: ReadonlyArray<{ speed: number; timestamp: string }>
): TraitSpeedCalibration => {
  const stored = readStoredMeasuredVanitySpeed()
  if (stored) return stored

  const runList = runs ?? loadVanityHistory()
  const sorted = [...runList]
    .filter((r) => Number.isFinite(r.speed) && r.speed > 0)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
  const latest = sorted[0]
  if (latest) {
    return {
      speed: Math.round(latest.speed),
      source: 'recent-run',
      updatedAt: latest.timestamp || null,
    }
  }

  return {
    speed: getBaselineFallbackSpeed(),
    source: 'baseline-fallback',
    updatedAt: null,
  }
}

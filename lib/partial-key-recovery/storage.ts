// lib/partial-key-recovery/storage.ts — Non-secret shard offset persistence in localStorage (never stores keys or full templates)
import type { KeyGranularity } from './recovery-types'

const STORAGE_KEY = 'ledgerly:partial-key-recovery:progress:v1'

export interface PersistedRecoveryProgress {
  readonly templateSignature: string
  readonly granularity: KeyGranularity
  readonly workerCount: number
  readonly totalCombinations: string
  readonly shardOffsets: readonly string[]
  readonly testedCount: number
  readonly elapsedMs: number
  readonly status: 'paused' | 'stopped'
  readonly updatedAt: number
}

export const computeTemplateSignature = (
  normalizedTemplate: string,
  granularity: KeyGranularity,
): string => {
  const input = `${granularity}:${normalizedTemplate}`
  let h1 = 0x811c9dc5
  let h2 = 0x811c9dc5
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= code + i
    h2 = Math.imul(h2, 0x01000193)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}

export const loadSavedRecoveryProgress = (): PersistedRecoveryProgress | null => {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const rec = Object.entries(parsed)
    const map = new Map<string, unknown>(rec)
    const sig = map.get('templateSignature')
    const gran = map.get('granularity')
    const wc = map.get('workerCount')
    const total = map.get('totalCombinations')
    const offsets = map.get('shardOffsets')
    const tested = map.get('testedCount')
    const elapsed = map.get('elapsedMs')
    const st = map.get('status')
    const updatedAt = map.get('updatedAt')
    if (
      typeof sig !== 'string' ||
      (gran !== 'nibble' && gran !== 'byte') ||
      typeof wc !== 'number' ||
      typeof total !== 'string' ||
      !Array.isArray(offsets) ||
      !offsets.every((o) => typeof o === 'string' && /^\d+$/.test(o)) ||
      typeof tested !== 'number' ||
      typeof elapsed !== 'number' ||
      (st !== 'paused' && st !== 'stopped') ||
      typeof updatedAt !== 'number'
    ) {
      return null
    }
    return {
      templateSignature: sig,
      granularity: gran,
      workerCount: wc,
      totalCombinations: total,
      shardOffsets: offsets,
      testedCount: tested,
      elapsedMs: elapsed,
      status: st,
      updatedAt,
    }
  } catch {
    return null
  }
}

export const saveRecoveryProgress = (progress: PersistedRecoveryProgress): void => {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress))
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export const clearSavedRecoveryProgress = (): void => {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Ignore
  }
}

export const computeBigIntPercent = (completed: bigint, total: bigint): number => {
  if (total <= BigInt(0) || completed <= BigInt(0)) return 0
  if (completed >= total) return 100
  const scaled = (completed * BigInt(1000)) / total
  return Math.min(100, Math.max(0, Number(scaled) / 10))
}

// lib/app-runtime-guard.ts — Reactive client guard tracking active Vanity runs and queued saves for safe update reload confirmation
import { getSheetWriteQueueSnapshot, subscribeSheetWriteQueue } from '@/lib/sheets/write-queue'

export interface RuntimeGuardSnapshot {
  vanityRunActive: boolean
  queuedSavesCount: number
}

const SERVER_SNAPSHOT: RuntimeGuardSnapshot = {
  vanityRunActive: false,
  queuedSavesCount: 0,
}

const activeVanityRuns = new Map<string, boolean>()
const queuedSavesBySource = new Map<string, number>()
const listeners = new Set<() => void>()

let cachedSnapshot: RuntimeGuardSnapshot = {
  vanityRunActive: false,
  queuedSavesCount: 0,
}

const computeSnapshot = (): RuntimeGuardSnapshot => {
  let vanityRunActive = false
  for (const active of activeVanityRuns.values()) {
    if (active) {
      vanityRunActive = true
      break
    }
  }
  let queuedSavesCount = 0
  for (const count of queuedSavesBySource.values()) {
    if (count > 0) queuedSavesCount += count
  }
  const sheetQueue = getSheetWriteQueueSnapshot()
  if (sheetQueue.inFlight) queuedSavesCount += 1
  queuedSavesCount += Math.max(sheetQueue.queuedJobs, sheetQueue.queuedItems)
  return { vanityRunActive, queuedSavesCount }
}

const refreshSnapshot = (): void => {
  const next = computeSnapshot()
  if (
    next.vanityRunActive === cachedSnapshot.vanityRunActive &&
    next.queuedSavesCount === cachedSnapshot.queuedSavesCount
  ) {
    return
  }
  cachedSnapshot = next
  for (const fn of listeners) fn()
}

export const setVanityRunActive = (sourceKey: string, active: boolean): void => {
  if (!sourceKey) return
  const prev = activeVanityRuns.get(sourceKey) ?? false
  if (prev === active) return
  if (active) activeVanityRuns.set(sourceKey, true)
  else activeVanityRuns.delete(sourceKey)
  refreshSnapshot()
}

export const setQueuedSavesCount = (sourceKey: string, count: number): void => {
  if (!sourceKey) return
  const normalized = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
  const prev = queuedSavesBySource.get(sourceKey) ?? 0
  if (prev === normalized) return
  if (normalized > 0) queuedSavesBySource.set(sourceKey, normalized)
  else queuedSavesBySource.delete(sourceKey)
  refreshSnapshot()
}

export const resetRuntimeGuardForTest = (): void => {
  activeVanityRuns.clear()
  queuedSavesBySource.clear()
  refreshSnapshot()
}

export const getRuntimeGuardSnapshot = (): RuntimeGuardSnapshot => {
  const sheetQueue = getSheetWriteQueueSnapshot()
  const sheetActive = (sheetQueue.inFlight ? 1 : 0) + Math.max(sheetQueue.queuedJobs, sheetQueue.queuedItems)
  if (sheetActive > 0 && cachedSnapshot.queuedSavesCount === 0) {
    cachedSnapshot = computeSnapshot()
  }
  return cachedSnapshot
}

export const getRuntimeGuardServerSnapshot = (): RuntimeGuardSnapshot => SERVER_SNAPSHOT

export const subscribeRuntimeGuard = (listener: () => void): (() => void) => {
  listeners.add(listener)
  const unsubSheet = subscribeSheetWriteQueue(() => {
    refreshSnapshot()
  })
  return () => {
    listeners.delete(listener)
    unsubSheet()
  }
}

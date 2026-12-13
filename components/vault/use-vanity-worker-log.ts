// components/vault/use-vanity-worker-log.ts — React hook wrapping the pure 20-event per-worker log and 4Hz visibility-aware snapshot layer
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { VanityCandidateSample } from '@/lib/vanity'
import { getLiveLogThrottleInterval } from '@/lib/vanity-perf-mode'
import type { VanityRunnerProgressStats } from '@/lib/vanity-runner'
import type { VanityMatchEntry } from '@/lib/vanity-sync'
import {
  clearWorkerLog, createWorkerLogState, forceWorkerLogSnapshot, getWorkerLogSnapshotIfDue,
  pushWorkerSample, recordWorkerMatch, resetWorkerLogForRun, setWorkerLogHidden,
  setWorkerLogPaused, setWorkerRunStatus, updateWorkerProgress,
  type VanityWorkerLogSnapshot, type VanityWorkerLogState,
} from '@/lib/vanity-worker-log'

export interface UseVanityWorkerLogResult {
  snapshot: VanityWorkerLogSnapshot
  startRunLog: (workerCount: number, generationMode: 'raw-key' | 'seed-12') => void
  stopRunLog: () => void
  pushSampleEvent: (sample: VanityCandidateSample, workerSpeed: number, stats: VanityRunnerProgressStats, workerIndex?: number) => void
  pushProgressStats: (attempts: number, rate: number, elapsedMs: number, stats?: VanityRunnerProgressStats) => void
  pushMatchEvent: (entry: VanityMatchEntry) => void
  togglePauseLog: () => void
  clearLog: () => void
}

export const useVanityWorkerLog = (
  initialWorkerCount: number,
  initialMode: 'raw-key' | 'seed-12',
  perfMode: boolean = false
): UseVanityWorkerLogResult => {
  const perfModeRef = useRef<boolean>(perfMode)
  perfModeRef.current = perfMode
  const stateRef = useRef<VanityWorkerLogState | null>(null)
  if (!stateRef.current) {
    stateRef.current = createWorkerLogState({ workerCount: initialWorkerCount, generationMode: initialMode, runStatus: 'idle' })
  }
  const [snapshot, setSnapshot] = useState<VanityWorkerLogSnapshot>(() => stateRef.current!.lastSnapshot)

  const getState = (): VanityWorkerLogState => {
    if (!stateRef.current) stateRef.current = createWorkerLogState({ workerCount: initialWorkerCount, generationMode: initialMode })
    return stateRef.current
  }

  useEffect(() => {
    if (typeof document === 'undefined') return
    const handleVisibility = (): void => {
      const s = getState()
      const hidden = document.visibilityState === 'hidden'
      setWorkerLogHidden(s, hidden)
      if (!hidden && !s.isPaused) setSnapshot(forceWorkerLogSnapshot(s, performance.now()))
    }
    handleVisibility()
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  const flushIfDue = useCallback((s: VanityWorkerLogState): void => {
    const interval = getLiveLogThrottleInterval(perfModeRef.current)
    const due = getWorkerLogSnapshotIfDue(s, performance.now(), interval)
    if (due) setSnapshot(due)
  }, [])

  const startRunLog = useCallback((workerCount: number, generationMode: 'raw-key' | 'seed-12'): void => {
    const s = getState()
    const next = resetWorkerLogForRun(s, workerCount, generationMode)
    next.workers.length > 0 && setSnapshot(next)
  }, [])

  const stopRunLog = useCallback((): void => {
    setSnapshot(setWorkerRunStatus(getState(), 'stopped'))
  }, [])

  const pushSampleEvent = useCallback((
    sample: VanityCandidateSample, workerSpeed: number, stats: VanityRunnerProgressStats, workerIndex: number = 0
  ): void => {
    const s = getState()
    const perSpeeds = stats.perWorkerSpeeds ? [...stats.perWorkerSpeeds] : undefined
    if (perSpeeds && perSpeeds[workerIndex] === undefined) perSpeeds[workerIndex] = workerSpeed
    pushWorkerSample(s, workerIndex, sample, {
      attemptsPerSec: perSpeeds ? perSpeeds.reduce((sum, n) => sum + n, 0) : workerSpeed,
      seedsPerSec: stats.totalSeedsSpeed,
      nearMissCount: stats.totalNearMisses,
      perWorkerSpeeds: perSpeeds,
      perWorkerAttempts: stats.perWorkerAttempts,
      bestMatch: stats.bestMatch,
    })
    flushIfDue(s)
  }, [flushIfDue])

  const pushProgressStats = useCallback((attempts: number, rate: number, elapsedMs: number, stats?: VanityRunnerProgressStats): void => {
    const s = getState()
    updateWorkerProgress(s, {
      attempts, attemptsPerSec: rate, elapsedMs,
      seedsPerSec: stats?.totalSeedsSpeed, nearMissCount: stats?.totalNearMisses,
      perWorkerSpeeds: stats?.perWorkerSpeeds, perWorkerAttempts: stats?.perWorkerAttempts, bestMatch: stats?.bestMatch,
    })
    flushIfDue(s)
  }, [flushIfDue])

  const pushMatchEvent = useCallback((entry: VanityMatchEntry): void => {
    const s = getState()
    recordWorkerMatch(s, {
      id: entry.id, address: entry.address, matchedPattern: entry.matchedPattern,
      ...(entry.matchedLabel ? { matchedLabel: entry.matchedLabel } : {}),
      attempts: entry.attempts, elapsedMs: entry.elapsedMs,
    })
    if (!s.isHidden && !s.isPaused) setSnapshot(forceWorkerLogSnapshot(s, performance.now()))
  }, [])

  const togglePauseLog = useCallback((): void => {
    const s = getState()
    setSnapshot(setWorkerLogPaused(s, !s.isPaused))
  }, [])

  const clearLog = useCallback((): void => {
    setSnapshot(clearWorkerLog(getState()))
  }, [])

  return { snapshot, startRunLog, stopRunLog, pushSampleEvent, pushProgressStats, pushMatchEvent, togglePauseLog, clearLog }
}

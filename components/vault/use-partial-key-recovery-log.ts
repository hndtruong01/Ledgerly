// components/vault/use-partial-key-recovery-log.ts — React hook wrapping 20-event ring buffer & 4Hz visibility-aware log for 5. Key Recovery
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  clearRecoveryWorkerLog,
  createRecoveryLogState,
  flushRecoveryLogIfDue,
  forceRecoveryLogSnapshot,
  pushRecoveryBsgsProgress,
  pushRecoveryKangarooProgress,
  pushRecoveryShardProgress,
  recordRecoveryLogMatch,
  resetRecoveryLogForRun,
  setRecoveryLogRunStatus,
  syncIdleRecoveryShards,
  type KeyRecoveryShard,
  type PartialKeyRecoveryLogSample,
  type RecoveryEngineMode,
  type RecoveryMatchSaveState,
  type RecoveryRecentMatchSnapshot,
  type RecoveryWorkerCardStatus,
  type RecoveryWorkerLogSnapshot,
  type RecoveryWorkerLogState,
} from '@/lib/partial-key-recovery'

export const usePartialKeyRecoveryLog = (initialShards: readonly KeyRecoveryShard[], totalCombinations: bigint) => {
  const stateRef = useRef<RecoveryWorkerLogState | null>(null)
  if (!stateRef.current) {
    stateRef.current = createRecoveryLogState(initialShards, totalCombinations)
  }
  const [snapshot, setSnapshot] = useState<RecoveryWorkerLogSnapshot>(() => stateRef.current!.lastSnapshot)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const handleVisibility = (): void => {
      const s = stateRef.current
      if (!s) return
      const hidden = document.visibilityState === 'hidden'
      s.isHidden = hidden
      if (!hidden && !s.isPaused) setSnapshot(forceRecoveryLogSnapshot(s, performance.now()))
    }
    handleVisibility()
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  const syncIdleShards = useCallback((shards: readonly KeyRecoveryShard[], total: bigint): void => {
    if (!stateRef.current) return
    setSnapshot(syncIdleRecoveryShards(stateRef.current, shards, total))
  }, [])

  const startRunLog = useCallback((
    shards: readonly KeyRecoveryShard[],
    total: bigint,
    engineMode: RecoveryEngineMode = 'linear',
    kangarooExpectedSteps = 0,
  ): void => {
    if (!stateRef.current) return
    setSnapshot(resetRecoveryLogForRun(stateRef.current, shards, total, engineMode, kangarooExpectedSteps))
  }, [])

  const pushShardProgress = useCallback((
    shardIdx: number,
    tries: number,
    offset: bigint,
    speed: number,
    totals: { totalTested: number; keysPerSec: number; elapsedMs: number; etaSeconds: number },
    sample?: PartialKeyRecoveryLogSample,
  ): void => {
    const s = stateRef.current
    if (!s) return
    pushRecoveryShardProgress(s, shardIdx, tries, offset, speed, totals, sample)
    const due = flushRecoveryLogIfDue(s, performance.now())
    if (due) setSnapshot(due)
  }, [])

  const pushKangarooProgress = useCallback((
    jumps: number,
    rate: number,
    dpCount: number,
    elapsedMs: number,
  ): void => {
    const s = stateRef.current
    if (!s) return
    pushRecoveryKangarooProgress(s, jumps, rate, dpCount, elapsedMs)
    const due = flushRecoveryLogIfDue(s, performance.now())
    if (due) setSnapshot(due)
  }, [])

  const pushBsgsProgress = useCallback((
    phase: 'baby' | 'giant',
    babyBuilt: number,
    babyTotal: number,
    giantDone: number,
    maxGiant: number,
    rate: number,
    elapsedMs: number,
    estMemoryKb: number,
  ): void => {
    const s = stateRef.current
    if (!s) return
    pushRecoveryBsgsProgress(s, phase, babyBuilt, babyTotal, giantDone, maxGiant, rate, elapsedMs, estMemoryKb)
    const due = flushRecoveryLogIfDue(s, performance.now())
    if (due) setSnapshot(due)
  }, [])

  const recordMatchLog = useCallback((match: RecoveryRecentMatchSnapshot, bumpCount: boolean): void => {
    const s = stateRef.current
    if (!s) return
    const next = recordRecoveryLogMatch(s, match, bumpCount)
    if (!s.isHidden && !s.isPaused) setSnapshot(next)
  }, [])

  const updateMatchSaveLogState = useCallback((matchId: string, saveState: RecoveryMatchSaveState): void => {
    const s = stateRef.current
    if (!s) return
    const target = s.recentMatches.find((m) => m.id === matchId)
    if (!target) return
    const next = recordRecoveryLogMatch(s, { ...target, saveState }, false)
    if (!s.isHidden && !s.isPaused) setSnapshot(next)
  }, [])

  const setRunLogStatus = useCallback((status: RecoveryWorkerCardStatus): void => {
    const s = stateRef.current
    if (!s) return
    setSnapshot(setRecoveryLogRunStatus(s, status))
  }, [])

  const toggleLogPause = useCallback((): void => {
    const s = stateRef.current
    if (!s) return
    s.isPaused = !s.isPaused
    setSnapshot(forceRecoveryLogSnapshot(s, performance.now()))
  }, [])

  const clearLog = useCallback((): void => {
    const s = stateRef.current
    if (!s) return
    setSnapshot(clearRecoveryWorkerLog(s))
  }, [])

  return {
    snapshot,
    syncIdleShards,
    startRunLog,
    pushShardProgress,
    pushKangarooProgress,
    pushBsgsProgress,
    recordMatchLog,
    updateMatchSaveLogState,
    setRunLogStatus,
    toggleLogPause,
    clearLog,
  }
}

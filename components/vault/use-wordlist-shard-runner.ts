// components/vault/use-wordlist-shard-runner.ts — Hook managing date/worker shard state, 5s/50k checkpointing, and per-shard Continue/Restart
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildInitialShardCheckpoint, loadProgress, saveProgress, type ProgressStorageSource } from '@/lib/sheets/progress-client'
import {
  computeAllWorkerShardsForDate,
  parseNonNegativeBigInt,
  toUtcDateKey,
  type DateWorkerShardRange,
  type DeterministicMode,
  type SequentialWordCount,
  type ShardCheckpoint,
  type WordlistOrderingMode,
  type WordlistStreamPhase,
} from '@/lib/wordlist-sequential'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'

const CHECKPOINT_INTERVAL_MS = 5_000, CHECKPOINT_ATTEMPTS_DELTA = 50_000, UI_SYNC_INTERVAL_MS = 250
const ORDERING_MODE_STORAGE_KEY = 'ledgerly.wordlist.ordering_mode.v1'

export interface WorkerProgressTick {
  shardId?: string; workerId?: number; visitIndex?: string; cursor?: string; phase?: WordlistStreamPhase; totalAttempts: number
}

export const useWordlistShardRunner = (params: { wordCount: SequentialWordCount; setSecretTypeToSeed: () => void }) => {
  const { wordCount, setSecretTypeToSeed } = params
  const [orderingMode, setOrderingModeState] = useState<WordlistOrderingMode>('permuted')
  const [shardWorkerCount, setShardWorkerCount] = useState<number>(2)
  const [dateKey] = useState<string>(() => toUtcDateKey())
  const [progressSource, setProgressSource] = useState<ProgressStorageSource>('none')
  const [shardCheckpoints, setShardCheckpoints] = useState<Record<string, ShardCheckpoint>>({})
  const [activePhase, setActivePhase] = useState<WordlistStreamPhase>('weak')

  const liveShardsRef = useRef<Record<string, ShardCheckpoint>>({})
  const baseAttemptsRef = useRef<Record<string, number>>({})
  const lastCheckpointMsRef = useRef<number>(0), lastCheckpointAttemptsRef = useRef<number>(0), lastUiSyncMsRef = useRef<number>(0)
  const deterministicMode: DeterministicMode = orderingMode === 'sequential' ? 'sequential' : 'permuted'

  const shardSpecs = useMemo<DateWorkerShardRange[]>(
    () => computeAllWorkerShardsForDate({ wordCount, mode: deterministicMode, dateKey, workerCount: shardWorkerCount }),
    [wordCount, deterministicMode, dateKey, shardWorkerCount],
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const saved = window.localStorage.getItem(ORDERING_MODE_STORAGE_KEY)
      if (saved === 'random' || saved === 'sequential' || saved === 'permuted') {
        setOrderingModeState(saved)
        if (saved !== 'random') setSecretTypeToSeed()
      } else setSecretTypeToSeed()
    } catch {}
  }, [setSecretTypeToSeed])

  const setOrderingMode = useCallback((next: WordlistOrderingMode): void => {
    setOrderingModeState(next)
    if (next !== 'random') setSecretTypeToSeed()
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem(ORDERING_MODE_STORAGE_KEY, next) } catch {}
    }
  }, [setSecretTypeToSeed])

  useEffect(() => {
    if (orderingMode === 'random') return
    let active = true
    const initMap: Record<string, ShardCheckpoint> = {}
    for (const s of shardSpecs) initMap[s.shardId] = buildInitialShardCheckpoint(s)
    liveShardsRef.current = initMap; setShardCheckpoints(initMap)
    void loadProgress({ mode: deterministicMode, wordCount, dateKey, workerCount: shardWorkerCount, includeSheet: false }).then((res) => {
      if (!active) return
      liveShardsRef.current = res.shards; setShardCheckpoints({ ...res.shards }); setProgressSource(res.source)
      const first = Object.values(res.shards)[0]
      if (first) setActivePhase(first.phase)
    })
    return () => { active = false }
  }, [orderingMode, deterministicMode, wordCount, dateKey, shardWorkerCount, shardSpecs])

  const prepareRunShards = useCallback((onlyWorkerId?: number): Array<{ spec: DateWorkerShardRange; initialVisitIndex: string }> => {
    const selected = onlyWorkerId !== undefined ? shardSpecs.filter((s) => s.workerId === onlyWorkerId) : shardSpecs
    const nextBase: Record<string, number> = {}
    for (const s of selected) {
      const existing = liveShardsRef.current[s.shardId] ?? buildInitialShardCheckpoint(s)
      liveShardsRef.current[s.shardId] = existing; nextBase[s.shardId] = existing.attempts
    }
    baseAttemptsRef.current = nextBase; lastCheckpointMsRef.current = performance.now(); lastCheckpointAttemptsRef.current = 0
    return selected.map((spec) => ({ spec, initialVisitIndex: liveShardsRef.current[spec.shardId]?.visitIndex ?? '0' }))
  }, [shardSpecs])

  const flushCheckpointsNow = useCallback(async (): Promise<void> => {
    const list = Object.values(liveShardsRef.current)
    if (list.length === 0) return
    setShardCheckpoints({ ...liveShardsRef.current })
    const res = await saveProgress(list)
    setProgressSource(res.source)
  }, [])

  const recordWorkerShardTick = useCallback((tick: WorkerProgressTick): void => {
    if (!tick.shardId) return
    const existing = liveShardsRef.current[tick.shardId]
    if (!existing) return
    const updated: ShardCheckpoint = {
      ...existing,
      ...(tick.visitIndex ? { visitIndex: tick.visitIndex } : {}),
      ...(tick.cursor ? { cursor: tick.cursor } : {}),
      ...(tick.phase ? { phase: tick.phase } : {}),
      attempts: (baseAttemptsRef.current[tick.shardId] ?? 0) + tick.totalAttempts,
      updatedAt: formatVietnamIsoTimestamp(),
    }
    liveShardsRef.current[tick.shardId] = updated
    const now = performance.now()
    if (now - lastUiSyncMsRef.current >= UI_SYNC_INTERVAL_MS) {
      lastUiSyncMsRef.current = now; setShardCheckpoints({ ...liveShardsRef.current })
      const anyWeak = Object.values(liveShardsRef.current).some((c) => c.phase === 'weak' && parseNonNegativeBigInt(c.visitIndex) > BigInt(0))
      setActivePhase(anyWeak ? 'weak' : updated.phase)
    }
    const totalRunAttempts = Object.values(liveShardsRef.current).reduce((acc, c) => acc + c.attempts, 0)
    if (now - lastCheckpointMsRef.current >= CHECKPOINT_INTERVAL_MS || totalRunAttempts - lastCheckpointAttemptsRef.current >= CHECKPOINT_ATTEMPTS_DELTA) {
      lastCheckpointMsRef.current = now; lastCheckpointAttemptsRef.current = totalRunAttempts
      void saveProgress(Object.values(liveShardsRef.current)).then((r) => setProgressSource(r.source))
    }
  }, [])

  const resetShardsToZero = useCallback(async (onlyWorkerId?: number): Promise<void> => {
    const targets = onlyWorkerId !== undefined ? shardSpecs.filter((s) => s.workerId === onlyWorkerId) : shardSpecs
    const resetList: ShardCheckpoint[] = []
    for (const s of targets) {
      const fresh = buildInitialShardCheckpoint(s)
      liveShardsRef.current[s.shardId] = fresh; baseAttemptsRef.current[s.shardId] = 0; resetList.push(fresh)
    }
    setShardCheckpoints({ ...liveShardsRef.current }); setActivePhase(orderingMode === 'permuted' ? 'weak' : 'main')
    const res = await saveProgress(resetList)
    setProgressSource(res.source)
  }, [shardSpecs, orderingMode])

  return {
    orderingMode, setOrderingMode, shardWorkerCount, setShardWorkerCount,
    dateKey, shardSpecs, shardCheckpoints, progressSource, activePhase,
    prepareRunShards, recordWorkerShardTick, flushCheckpointsNow, resetShardsToZero,
  }
}

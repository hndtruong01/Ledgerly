// components/vault/use-partial-key-recovery.ts — Synced Web Worker pool hook with toggle-aware single canonical save and 4Hz activity log
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RecoveryRunStatus } from '@/components/vault/partial-key-recovery-progress'
import { usePartialKeyRecoveryLog } from '@/components/vault/use-partial-key-recovery-log'
import { usePartialKeyRecoveryMatches } from '@/components/vault/use-partial-key-recovery-matches'
import {
  clearSavedRecoveryProgress,
  computeSpeedEstimate,
  computeTemplateSignature,
  createRecoveryShards,
  loadSavedRecoveryProgress,
  parseKeyTemplate,
  saveRecoveryProgress,
  startPartialKeyRecoveryPool,
  type KeyGranularity,
  type PartialKeyRecoveryPoolHandle,
  type PersistedRecoveryProgress,
} from '@/lib/partial-key-recovery'
import { useWalletStore } from '@/store/wallets'

const SAMPLE_TEMPLATE = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____'
const BASELINE_SPEED_PER_WORKER = 250_000
const UI_PROGRESS_INTERVAL_MS = 250

export interface UsePartialKeyRecoveryOptions {
  readonly syncedWorkerCount: number
  readonly autoSaveMatches: boolean
  readonly getLiveAutoSaveToggle: () => boolean
}

export const usePartialKeyRecovery = ({
  syncedWorkerCount,
  autoSaveMatches,
  getLiveAutoSaveToggle,
}: UsePartialKeyRecoveryOptions) => {
  const wallets = useWalletStore((s) => s.wallets)
  const [template, setTemplate] = useState<string>(SAMPLE_TEMPLATE)
  const [granularity, setGranularity] = useState<KeyGranularity>('nibble')
  const [resumedWorkers, setResumedWorkers] = useState<number | null>(null)
  const [targetAddress, setTargetAddress] = useState<string>('')
  const [status, setStatus] = useState<RecoveryRunStatus>('idle')
  const [testedCount, setTestedCount] = useState<number>(0)
  const [ratePerSec, setRatePerSec] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [evaluatedOffsetCount, setEvaluatedOffsetCount] = useState<bigint>(BigInt(0))
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [savedProgress, setSavedProgress] = useState<PersistedRecoveryProgress | null>(null)

  const poolRef = useRef<PartialKeyRecoveryPoolHandle | null>(null)
  const shardTestedRef = useRef<number[]>([])
  const shardRatesRef = useRef<number[]>([])
  const shardOffsetsRef = useRef<bigint[]>([])
  const baseTestedRef = useRef<number>(0)
  const lastUiFlushRef = useRef<number>(0)
  const runStartMsRef = useRef<number>(0)

  const syncedWorkersClamped = Math.max(1, Math.min(16, Math.floor(syncedWorkerCount || 1)))
  const activeWorkerCount = resumedWorkers ?? syncedWorkersClamped

  useEffect(() => { setSavedProgress(loadSavedRecoveryProgress()) }, [])

  const parsed = useMemo(() => parseKeyTemplate(template, granularity), [template, granularity])
  const templateSig = useMemo(
    () => (parsed.isValid ? computeTemplateSignature(parsed.normalizedTemplate, granularity) : ''),
    [parsed.isValid, parsed.normalizedTemplate, granularity],
  )
  const matchingSaved = useMemo(() => {
    if (!savedProgress || !parsed.isValid || !templateSig) return null
    if (savedProgress.templateSignature !== templateSig || savedProgress.granularity !== granularity) return null
    return savedProgress.totalCombinations === parsed.totalCombinations.toString() ? savedProgress : null
  }, [savedProgress, parsed.isValid, parsed.totalCombinations, templateSig, granularity])

  const targetTrimmed = targetAddress.trim()
  const isTargetInvalid = targetTrimmed.length > 0 && !/^(0x)?[0-9a-fA-F]{40}$/.test(targetTrimmed)
  const ownEvmAddresses = useMemo(
    () => wallets.filter((w) => w.address.startsWith('0x')).map((w) => w.address.toLowerCase()),
    [wallets],
  )
  const effectiveSpeed = ratePerSec > 0 ? ratePerSec : BASELINE_SPEED_PER_WORKER * activeWorkerCount
  const shards = useMemo(
    () => (parsed.isValid && parsed.totalCombinations > BigInt(0) ? createRecoveryShards(parsed.totalCombinations, activeWorkerCount) : []),
    [parsed.isValid, parsed.totalCombinations, activeWorkerCount],
  )
  const estimate = useMemo(
    () => (parsed.isValid ? computeSpeedEstimate(parsed.totalCombinations, evaluatedOffsetCount, effectiveSpeed) : null),
    [parsed.isValid, parsed.totalCombinations, evaluatedOffsetCount, effectiveSpeed],
  )

  const workerLog = usePartialKeyRecoveryLog(shards, parsed.totalCombinations)
  const { syncIdleShards, startRunLog, pushShardProgress, recordMatchLog, updateMatchSaveLogState, setRunLogStatus } = workerLog

  const matchStore = usePartialKeyRecoveryMatches({
    getLiveAutoSaveToggle,
    recordMatchLog,
    updateMatchSaveLogState,
  })
  const { clearSecretsMemory, handleDiscoveredMatch, resetMatchesForRun } = matchStore

  useEffect(() => {
    if (status === 'idle' || status === 'stopped' || status === 'finished') {
      syncIdleShards(shards, parsed.totalCombinations)
    }
  }, [status, shards, parsed.totalCombinations, syncIdleShards])

  const persistOffsets = useCallback((nextStatus: 'paused' | 'stopped', testedTotal: number): void => {
    if (!parsed.isValid || !templateSig || shardOffsetsRef.current.length === 0) return
    const payload: PersistedRecoveryProgress = {
      templateSignature: templateSig, granularity, workerCount: shardOffsetsRef.current.length,
      totalCombinations: parsed.totalCombinations.toString(),
      shardOffsets: shardOffsetsRef.current.map((o) => o.toString()),
      testedCount: testedTotal, elapsedMs: Date.now() - runStartMsRef.current, status: nextStatus, updatedAt: Date.now(),
    }
    saveRecoveryProgress(payload); setSavedProgress(payload)
  }, [parsed.isValid, parsed.totalCombinations, templateSig, granularity])

  useEffect(() => () => { poolRef.current?.stop(); poolRef.current = null; clearSecretsMemory() }, [clearSecretsMemory])

  const launchPool = useCallback((resumeSaved: boolean): void => {
    if (!parsed.isValid || isTargetInvalid) return
    poolRef.current?.stop(); setErrorMsg(null)
    if (!resumeSaved) { resetMatchesForRun(); setResumedWorkers(null) }
    const activeWc = resumeSaved && matchingSaved ? matchingSaved.workerCount : syncedWorkersClamped
    if (resumeSaved && matchingSaved) setResumedWorkers(matchingSaved.workerCount)

    const initialShards = createRecoveryShards(parsed.totalCombinations, activeWc)
    const resumeOffsets = resumeSaved && matchingSaved
      ? matchingSaved.shardOffsets.map((s) => BigInt(s))
      : initialShards.map((s) => s.startIndex)
    shardTestedRef.current = initialShards.map(() => 0)
    shardRatesRef.current = initialShards.map(() => 0)
    shardOffsetsRef.current = [...resumeOffsets]
    baseTestedRef.current = resumeSaved && matchingSaved ? matchingSaved.testedCount : 0
    runStartMsRef.current = Date.now() - (resumeSaved && matchingSaved ? matchingSaved.elapsedMs : 0)
    lastUiFlushRef.current = 0
    setTestedCount(baseTestedRef.current); setRatePerSec(0); setStatus('running')
    startRunLog(initialShards, parsed.totalCombinations)

    const normTarget = targetTrimmed ? (targetTrimmed.startsWith('0x') ? targetTrimmed : `0x${targetTrimmed}`).toLowerCase() : undefined
    poolRef.current = startPartialKeyRecoveryPool({
      template: parsed.normalizedTemplate, granularity, workerCount: activeWc,
      targetAddress: normTarget, matchAddresses: normTarget ? undefined : ownEvmAddresses, savedOffsets: resumeOffsets,
      onProgress: (shardIdx, sTested, offset, rate, latestSample) => {
        shardTestedRef.current[shardIdx] = sTested; shardRatesRef.current[shardIdx] = rate; shardOffsetsRef.current[shardIdx] = offset
        const sumTested = baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0)
        const totalRate = shardRatesRef.current.reduce((a, b) => a + b, 0)
        const curElapsed = Date.now() - runStartMsRef.current
        const completed = initialShards.reduce((acc, sh, i) => {
          const cur = shardOffsetsRef.current[i] ?? sh.startIndex
          return acc + (cur > sh.startIndex ? cur - sh.startIndex : BigInt(0))
        }, BigInt(0))
        const est = computeSpeedEstimate(parsed.totalCombinations, completed, totalRate > 0 ? totalRate : effectiveSpeed)
        pushShardProgress(shardIdx, sTested, offset, rate, {
          totalTested: sumTested, keysPerSec: totalRate, elapsedMs: curElapsed, etaSeconds: est.estimatedSeconds,
        }, latestSample)

        const now = performance.now()
        if (now - lastUiFlushRef.current < UI_PROGRESS_INTERVAL_MS) return
        lastUiFlushRef.current = now
        setTestedCount(sumTested); setRatePerSec(totalRate); setElapsedMs(curElapsed)
        setEvaluatedOffsetCount(completed); persistOffsets('paused', sumTested)
      },
      onMatch: handleDiscoveredMatch,
      onFinished: (found) => {
        setTestedCount(baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
        setRatePerSec(shardRatesRef.current.reduce((a, b) => a + b, 0))
        setElapsedMs(Date.now() - runStartMsRef.current)
        if (!found) setEvaluatedOffsetCount(parsed.totalCombinations)
        setResumedWorkers(null); setStatus('finished'); setRunLogStatus('finished')
        clearSavedRecoveryProgress(); setSavedProgress(null)
      },
      onError: (msg) => { setResumedWorkers(null); setErrorMsg(msg); setStatus('stopped'); setRunLogStatus('stopped') },
    })
  }, [parsed, isTargetInvalid, matchingSaved, syncedWorkersClamped, targetTrimmed, granularity, ownEvmAddresses, persistOffsets, startRunLog, pushShardProgress, handleDiscoveredMatch, setRunLogStatus, resetMatchesForRun, effectiveSpeed])

  const handlePause = (): void => {
    poolRef.current?.pause(); setStatus('paused'); setRunLogStatus('paused')
    shardOffsetsRef.current = poolRef.current?.getCurrentOffsets() ?? shardOffsetsRef.current
    persistOffsets('paused', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
  }
  const handleResume = (): void => { poolRef.current?.resume(); setStatus('running'); setRunLogStatus('running') }
  const handleCancel = (): void => {
    poolRef.current?.stop(); poolRef.current = null; setResumedWorkers(null); setStatus('stopped'); setRunLogStatus('stopped')
    persistOffsets('stopped', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
  }
  const clearSaved = (): void => { setResumedWorkers(null); clearSavedRecoveryProgress(); setSavedProgress(null) }

  return {
    template, setTemplate, granularity, setGranularity, workerCount: activeWorkerCount,
    syncedWorkersCount: syncedWorkersClamped, autoSaveMatches, resumedWorkers,
    targetAddress, setTargetAddress, isTargetInvalid, status, testedCount, ratePerSec,
    elapsedMs, evaluatedOffsetCount, matches: matchStore.matches, errorMsg, parsed, shards, estimate,
    matchingSaved, launchPool, handlePause, handleResume, handleCancel,
    resolveSecret: matchStore.resolveSecret, saveMatchManually: matchStore.saveMatchManually, clearSaved, workerLog,
  }
}

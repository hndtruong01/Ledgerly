// components/vault/use-partial-key-recovery.ts — Synced Web Worker pool hook with Pollard's Kangaroo acceleration and 4Hz activity log
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RecoveryRunStatus } from '@/components/vault/partial-key-recovery-progress'
import { usePartialKeyRecoveryLog } from '@/components/vault/use-partial-key-recovery-log'
import { usePartialKeyRecoveryMatches } from '@/components/vault/use-partial-key-recovery-matches'
import { useTxPublicKeyResolver } from '@/components/vault/use-tx-public-key-resolver'
import {
  clearSavedRecoveryProgress, computeSpeedEstimate, computeTemplateSignature, createRecoveryShards,
  findContiguousBlankRange, loadSavedRecoveryProgress, parseKeyTemplate, saveRecoveryProgress,
  startPartialKeyRecoveryPool, type KeyGranularity, type PartialKeyRecoveryPoolHandle, type PersistedRecoveryProgress,
} from '@/lib/partial-key-recovery'
import { useWalletStore } from '@/store/wallets'

const SAMPLE_TEMPLATE = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____'
const BASELINE_SPEED = 250_000
const UI_PROGRESS_INTERVAL_MS = 250

export interface UsePartialKeyRecoveryOptions {
  readonly syncedWorkerCount: number
  readonly autoSaveMatches: boolean
  readonly getLiveAutoSaveToggle: () => boolean
}

export const usePartialKeyRecovery = ({
  syncedWorkerCount, autoSaveMatches, getLiveAutoSaveToggle,
}: UsePartialKeyRecoveryOptions) => {
  const wallets = useWalletStore((s) => s.wallets)
  const txRes = useTxPublicKeyResolver()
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

  const activeWorkerCount = resumedWorkers ?? Math.max(1, Math.min(16, Math.floor(syncedWorkerCount || 1)))
  useEffect(() => { setSavedProgress(loadSavedRecoveryProgress()) }, [])

  const parsed = useMemo(() => parseKeyTemplate(template, granularity), [template, granularity])
  const contiguousRange = useMemo(() => (parsed.isValid ? findContiguousBlankRange(parsed) : null), [parsed])
  const isKangaroo = Boolean(contiguousRange?.isContiguous && txRes.targetPublicKey.trim())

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
  const ownEvmAddresses = useMemo(() => wallets.filter((w) => w.address.startsWith('0x')).map((w) => w.address.toLowerCase()), [wallets])
  const effectiveSpeed = ratePerSec > 0 ? ratePerSec : BASELINE_SPEED * activeWorkerCount
  const shards = useMemo(
    () => (parsed.isValid && parsed.totalCombinations > BigInt(0) ? createRecoveryShards(parsed.totalCombinations, activeWorkerCount) : []),
    [parsed.isValid, parsed.totalCombinations, activeWorkerCount],
  )
  const estimate = useMemo(
    () => (parsed.isValid ? computeSpeedEstimate(parsed.totalCombinations, evaluatedOffsetCount, effectiveSpeed) : null),
    [parsed.isValid, parsed.totalCombinations, evaluatedOffsetCount, effectiveSpeed],
  )

  const workerLog = usePartialKeyRecoveryLog(shards, parsed.totalCombinations)
  const { syncIdleShards, startRunLog, pushShardProgress, pushKangarooProgress, recordMatchLog, updateMatchSaveLogState, setRunLogStatus } = workerLog
  const matchStore = usePartialKeyRecoveryMatches({ getLiveAutoSaveToggle, recordMatchLog, updateMatchSaveLogState })
  const { clearSecretsMemory, handleDiscoveredMatch, resetMatchesForRun } = matchStore

  useEffect(() => {
    if (status === 'idle' || status === 'stopped' || status === 'finished') syncIdleShards(shards, parsed.totalCombinations)
  }, [status, shards, parsed.totalCombinations, syncIdleShards])

  const persistOffsets = useCallback((nextStatus: 'paused' | 'stopped', testedTotal: number): void => {
    if (!parsed.isValid || !templateSig || shardOffsetsRef.current.length === 0) return
    const p: PersistedRecoveryProgress = {
      templateSignature: templateSig, granularity, workerCount: shardOffsetsRef.current.length,
      totalCombinations: parsed.totalCombinations.toString(), shardOffsets: shardOffsetsRef.current.map((o) => o.toString()),
      testedCount: testedTotal, elapsedMs: Date.now() - runStartMsRef.current, status: nextStatus, updatedAt: Date.now(),
    }
    saveRecoveryProgress(p); setSavedProgress(p)
  }, [parsed.isValid, parsed.totalCombinations, templateSig, granularity])

  useEffect(() => () => { poolRef.current?.stop(); poolRef.current = null; clearSecretsMemory() }, [clearSecretsMemory])

  const launchPool = useCallback((resumeSaved: boolean): void => {
    if (!parsed.isValid || isTargetInvalid) return
    poolRef.current?.stop(); setErrorMsg(null)
    if (!resumeSaved) { resetMatchesForRun(); setResumedWorkers(null) }
    const activeWc = resumeSaved && matchingSaved ? matchingSaved.workerCount : activeWorkerCount
    if (resumeSaved && matchingSaved) setResumedWorkers(matchingSaved.workerCount)

    const initShards = createRecoveryShards(parsed.totalCombinations, activeWc)
    const resOffsets = resumeSaved && matchingSaved ? matchingSaved.shardOffsets.map(BigInt) : initShards.map((s) => s.startIndex)
    shardTestedRef.current = initShards.map(() => 0); shardRatesRef.current = initShards.map(() => 0); shardOffsetsRef.current = [...resOffsets]
    baseTestedRef.current = resumeSaved && matchingSaved ? matchingSaved.testedCount : 0
    runStartMsRef.current = Date.now() - (resumeSaved && matchingSaved ? matchingSaved.elapsedMs : 0); lastUiFlushRef.current = 0
    setTestedCount(baseTestedRef.current); setRatePerSec(0); setStatus('running')

    const kExpected = isKangaroo && contiguousRange ? Math.ceil(2 * Math.sqrt(Number(contiguousRange.totalCombinations))) : 0
    startRunLog(initShards, parsed.totalCombinations, isKangaroo ? 'kangaroo' : 'linear', kExpected)
    const normTarget = targetTrimmed ? (targetTrimmed.startsWith('0x') ? targetTrimmed : `0x${targetTrimmed}`).toLowerCase() : undefined

    poolRef.current = startPartialKeyRecoveryPool({
      template: parsed.normalizedTemplate, granularity, workerCount: activeWc,
      targetAddress: normTarget, targetPublicKey: txRes.targetPublicKey.trim() || undefined,
      matchAddresses: normTarget ? undefined : ownEvmAddresses, savedOffsets: resOffsets,
      onProgress: (shardIdx, sTested, offset, rate, sample) => {
        shardTestedRef.current[shardIdx] = sTested; shardRatesRef.current[shardIdx] = rate; shardOffsetsRef.current[shardIdx] = offset
        const sumTested = baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0)
        const totalRate = shardRatesRef.current.reduce((a, b) => a + b, 0)
        const curElapsed = Date.now() - runStartMsRef.current
        const completed = initShards.reduce((acc, sh, i) => acc + ((shardOffsetsRef.current[i] ?? sh.startIndex) - sh.startIndex), BigInt(0))
        const est = computeSpeedEstimate(parsed.totalCombinations, completed, totalRate > 0 ? totalRate : effectiveSpeed)
        pushShardProgress(shardIdx, sTested, offset, rate, { totalTested: sumTested, keysPerSec: totalRate, elapsedMs: curElapsed, etaSeconds: est.estimatedSeconds }, sample)
        const now = performance.now()
        if (now - lastUiFlushRef.current < UI_PROGRESS_INTERVAL_MS) return
        lastUiFlushRef.current = now; setTestedCount(sumTested); setRatePerSec(totalRate); setElapsedMs(curElapsed)
        setEvaluatedOffsetCount(completed); persistOffsets('paused', sumTested)
      },
      onKangarooProgress: (jumps, rate, dpCount) => {
        const curElapsed = Date.now() - runStartMsRef.current
        pushKangarooProgress(jumps, rate, dpCount, curElapsed)
        const now = performance.now()
        if (now - lastUiFlushRef.current < UI_PROGRESS_INTERVAL_MS) return
        lastUiFlushRef.current = now; setTestedCount(jumps); setRatePerSec(rate); setElapsedMs(curElapsed)
      },
      onMatch: handleDiscoveredMatch,
      onFinished: (found) => {
        setTestedCount(baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
        setRatePerSec(shardRatesRef.current.reduce((a, b) => a + b, 0)); setElapsedMs(Date.now() - runStartMsRef.current)
        if (!found) setEvaluatedOffsetCount(parsed.totalCombinations)
        setResumedWorkers(null); setStatus('finished'); setRunLogStatus('finished'); clearSavedRecoveryProgress(); setSavedProgress(null)
      },
      onError: (msg) => { setResumedWorkers(null); setErrorMsg(msg); setStatus('stopped'); setRunLogStatus('stopped') },
    })
  }, [parsed, isTargetInvalid, matchingSaved, activeWorkerCount, isKangaroo, contiguousRange, startRunLog, targetTrimmed, txRes.targetPublicKey, ownEvmAddresses, granularity, effectiveSpeed, pushShardProgress, persistOffsets, pushKangarooProgress, handleDiscoveredMatch, setRunLogStatus, resetMatchesForRun])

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
    syncedWorkersCount: Math.max(1, Math.min(16, Math.floor(syncedWorkerCount || 1))), autoSaveMatches, resumedWorkers,
    targetAddress, setTargetAddress, isTargetInvalid, status, testedCount, ratePerSec,
    elapsedMs, evaluatedOffsetCount, matches: matchStore.matches, errorMsg, parsed, shards, estimate,
    matchingSaved, launchPool, handlePause, handleResume, handleCancel,
    resolveSecret: matchStore.resolveSecret, saveMatchManually: matchStore.saveMatchManually, clearSaved, workerLog,
    targetPublicKey: txRes.targetPublicKey, setTargetPublicKey: txRes.setTargetPublicKey,
    targetTxHash: txRes.targetTxHash, setTargetTxHash: txRes.setTargetTxHash,
    isResolvingTx: txRes.isResolvingTx, txResolveError: txRes.txResolveError,
    resolveTxHash: txRes.resolveTxHash, contiguousRange, isKangaroo,
  }
}

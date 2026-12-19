// components/vault/use-partial-key-recovery.ts — Synced Web Worker pool hook with Kangaroo acceleration, history, and exact resume
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RecoveryRunStatus } from '@/components/vault/partial-key-recovery-progress'
import { usePartialKeyRecoveryHistory } from '@/components/vault/use-partial-key-recovery-history'
import { usePartialKeyRecoveryLog } from '@/components/vault/use-partial-key-recovery-log'
import { usePartialKeyRecoveryMatches } from '@/components/vault/use-partial-key-recovery-matches'
import { useTxPublicKeyResolver } from '@/components/vault/use-tx-public-key-resolver'
import {
  buildRecoveryHistoryRecord, clearSavedRecoveryProgress, computeSpeedEstimate,
  computeTemplateSignature, createRecoveryShards, findContiguousBlankRange,
  isRecordResumable, parseKeyTemplate, selectRecoveryEngine, startPartialKeyRecoveryPool,
  type KeyGranularity, type PartialKeyRecoveryPoolHandle,
  type RecoveryEngineMode, type RecoveryHistoryRecord, type RecoveryHistoryStatus,
} from '@/lib/partial-key-recovery'
import { nowVietnamIsoString } from '@/lib/time-vn'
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
  const historyStore = usePartialKeyRecoveryHistory()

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
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null)

  const poolRef = useRef<PartialKeyRecoveryPoolHandle | null>(null)
  const shardTestedRef = useRef<number[]>([])
  const shardRatesRef = useRef<number[]>([])
  const shardOffsetsRef = useRef<bigint[]>([])
  const baseTestedRef = useRef<number>(0)
  const lastUiFlushRef = useRef<number>(0)
  const runStartMsRef = useRef<number>(0)
  const runCreatedAtRef = useRef<string>('')
  const runWorkerCountRef = useRef<number>(1)
  const runEngineRef = useRef<RecoveryEngineMode>('linear')
  const runMatchCountRef = useRef<number>(0)
  const kangarooJumpsRef = useRef<number>(0)
  const kangarooMetaRef = useRef<{ expectedSteps: number; dpCount: number; lastRatePerSec: number }>({
    expectedSteps: 0, dpCount: 0, lastRatePerSec: 0,
  })
  const bsgsStepsRef = useRef<number>(0)
  const bsgsMetaRef = useRef<{ babySteps: number; giantStepsDone: number; maxGiantSteps: number; estMemoryKb: number }>({
    babySteps: 0, giantStepsDone: 0, maxGiantSteps: 0, estMemoryKb: 0,
  })

  const syncedWorkersCount = Math.max(1, Math.min(16, Math.floor(syncedWorkerCount || 1)))
  const activeWorkerCount = resumedWorkers ?? syncedWorkersCount

  const parsed = useMemo(() => parseKeyTemplate(template, granularity), [template, granularity])
  const contiguousRange = useMemo(() => (parsed.isValid ? findContiguousBlankRange(parsed) : null), [parsed])
  const engineSelection = useMemo(
    () => selectRecoveryEngine(contiguousRange, txRes.targetPublicKey),
    [contiguousRange, txRes.targetPublicKey],
  )
  const isKangaroo = engineSelection.mode === 'kangaroo'
  const isBsgs = engineSelection.mode === 'bsgs'
  const templateSig = useMemo(
    () => (parsed.isValid ? computeTemplateSignature(parsed.normalizedTemplate, granularity) : ''),
    [parsed.isValid, parsed.normalizedTemplate, granularity],
  )

  const activeResumeRecord = useMemo(() => {
    if (selectedHistoryId) {
      const picked = historyStore.history.find((r) => r.id === selectedHistoryId)
      if (picked && isRecordResumable(picked)) return picked
    }
    return templateSig ? historyStore.findResumableForSignature(templateSig) : null
  }, [selectedHistoryId, historyStore, templateSig])

  const resumeSignatureMatches = Boolean(
    activeResumeRecord && parsed.isValid && templateSig === activeResumeRecord.templateSignature &&
    granularity === activeResumeRecord.granularity && parsed.totalCombinations.toString() === activeResumeRecord.totalCombinations,
  )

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

  const commitSnapshot = useCallback((nextStatus: RecoveryHistoryStatus, testedTotal: number, force: boolean): void => {
    const id = historyStore.activeRunIdRef.current
    if (!id || !parsed.isValid || !templateSig) return
    const rec = buildRecoveryHistoryRecord({
      id, createdAt: runCreatedAtRef.current || nowVietnamIsoString(), parsed, templateSignature: templateSig,
      engineMode: runEngineRef.current, status: nextStatus, workerCount: runWorkerCountRef.current,
      shardOffsets: shardOffsetsRef.current, testedCount: testedTotal,
      elapsedMs: Math.max(0, Date.now() - runStartMsRef.current), matchCount: runMatchCountRef.current,
      targetAddress: targetTrimmed || undefined, targetPublicKey: txRes.targetPublicKey.trim() || undefined,
      targetTxHash: txRes.targetTxHash.trim() || undefined,
      kangarooMeta: runEngineRef.current === 'kangaroo' ? kangarooMetaRef.current : undefined,
      bsgsMeta: runEngineRef.current === 'bsgs' ? bsgsMetaRef.current : undefined,
    })
    historyStore.commitRecord(rec, { force, rawTemplate: template })
  }, [historyStore, parsed, templateSig, targetTrimmed, txRes.targetPublicKey, txRes.targetTxHash, template])

  const workerLog = usePartialKeyRecoveryLog(shards, parsed.totalCombinations)
  const { syncIdleShards, startRunLog, pushShardProgress, pushKangarooProgress, pushBsgsProgress, recordMatchLog, updateMatchSaveLogState, setRunLogStatus } = workerLog
  const onMatchLogged = useCallback((match: Parameters<typeof recordMatchLog>[0], bump: boolean): void => {
    recordMatchLog(match, bump)
    if (bump) {
      runMatchCountRef.current += 1
      commitSnapshot('matched', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0), true)
    }
  }, [recordMatchLog, commitSnapshot])

  const matchStore = usePartialKeyRecoveryMatches({ getLiveAutoSaveToggle, recordMatchLog: onMatchLogged, updateMatchSaveLogState })
  const { clearSecretsMemory, handleDiscoveredMatch, resetMatchesForRun } = matchStore

  useEffect(() => {
    if (status === 'idle' || status === 'stopped' || status === 'finished') syncIdleShards(shards, parsed.totalCombinations)
  }, [status, shards, parsed.totalCombinations, syncIdleShards])
  useEffect(() => () => { poolRef.current?.stop(); poolRef.current = null; clearSecretsMemory() }, [clearSecretsMemory])

  const launchPool = useCallback((resumeSaved: boolean, overrideRecord?: RecoveryHistoryRecord): void => {
    if (!parsed.isValid || isTargetInvalid) return
    const targetRec = resumeSaved ? (overrideRecord ?? activeResumeRecord) : null
    const canUseRec = Boolean(
      targetRec && targetRec.engineMode === 'linear' && targetRec.templateSignature === templateSig &&
      targetRec.shardRanges.length === targetRec.workerCount,
    )
    poolRef.current?.stop(); setErrorMsg(null)
    if (!canUseRec) { resetMatchesForRun(); setResumedWorkers(null); setSelectedHistoryId(null) }
    const activeWc = canUseRec && targetRec ? targetRec.workerCount : syncedWorkersCount
    if (canUseRec && targetRec) setResumedWorkers(targetRec.workerCount)

    const initShards = createRecoveryShards(parsed.totalCombinations, activeWc)
    const resOffsets = canUseRec && targetRec ? targetRec.shardRanges.map((s) => BigInt(s.currentOffset)) : initShards.map((s) => s.startIndex)
    const engine: RecoveryEngineMode = canUseRec ? 'linear' : engineSelection.mode
    const kExpected = engine === 'kangaroo' && contiguousRange ? Math.ceil(2 * Math.sqrt(Number(contiguousRange.totalCombinations))) : 0

    historyStore.activeRunIdRef.current = canUseRec && targetRec ? targetRec.id : `pkr-run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    runCreatedAtRef.current = canUseRec && targetRec ? targetRec.createdAt : nowVietnamIsoString()
    runWorkerCountRef.current = activeWc; runEngineRef.current = engine
    runMatchCountRef.current = canUseRec && targetRec ? targetRec.matchCount : 0
    kangarooJumpsRef.current = 0
    kangarooMetaRef.current = { expectedSteps: kExpected, dpCount: 0, lastRatePerSec: 0 }
    bsgsStepsRef.current = 0
    bsgsMetaRef.current = { babySteps: engineSelection.babySteps, giantStepsDone: 0, maxGiantSteps: engineSelection.maxGiantSteps, estMemoryKb: engineSelection.estMemoryKb }
    shardTestedRef.current = initShards.map(() => 0); shardRatesRef.current = initShards.map(() => 0); shardOffsetsRef.current = [...resOffsets]
    baseTestedRef.current = canUseRec && targetRec ? targetRec.testedCount : 0
    const initCompleted = canUseRec && targetRec
      ? initShards.reduce((acc, sh, i) => acc + ((resOffsets[i] ?? sh.startIndex) - sh.startIndex), BigInt(0))
      : BigInt(0)
    const initElapsed = canUseRec && targetRec ? targetRec.elapsedMs : 0
    runStartMsRef.current = Date.now() - initElapsed; lastUiFlushRef.current = 0
    setTestedCount(baseTestedRef.current); setEvaluatedOffsetCount(initCompleted); setElapsedMs(initElapsed)
    setRatePerSec(0); setStatus('running')
    startRunLog(initShards, parsed.totalCombinations, engine, kExpected)
    commitSnapshot('running', baseTestedRef.current, true)

    const normTarget = targetTrimmed ? (targetTrimmed.startsWith('0x') ? targetTrimmed : `0x${targetTrimmed}`).toLowerCase() : undefined
    poolRef.current = startPartialKeyRecoveryPool({
      template: parsed.normalizedTemplate, granularity, workerCount: activeWc,
      targetAddress: normTarget, targetPublicKey: engine === 'kangaroo' || engine === 'bsgs' ? txRes.targetPublicKey.trim() : undefined,
      matchAddresses: normTarget ? undefined : ownEvmAddresses, savedOffsets: resOffsets,
      onProgress: (shardIdx, sTested, offset, rate, sample) => {
        shardTestedRef.current[shardIdx] = sTested; shardRatesRef.current[shardIdx] = rate; shardOffsetsRef.current[shardIdx] = offset
        const sumTested = baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0)
        const totalRate = shardRatesRef.current.reduce((a, b) => a + b, 0)
        const curElapsed = Date.now() - runStartMsRef.current
        const completed = initShards.reduce((acc, sh, i) => acc + ((shardOffsetsRef.current[i] ?? sh.startIndex) - sh.startIndex), BigInt(0))
        const est = computeSpeedEstimate(parsed.totalCombinations, completed, totalRate > 0 ? totalRate : effectiveSpeed)
        pushShardProgress(shardIdx, sTested, offset, rate, { totalTested: sumTested, keysPerSec: totalRate, elapsedMs: curElapsed, etaSeconds: est.estimatedSeconds }, sample)
        commitSnapshot('running', sumTested, false)
        const now = performance.now()
        if (now - lastUiFlushRef.current < UI_PROGRESS_INTERVAL_MS) return
        lastUiFlushRef.current = now; setTestedCount(sumTested); setRatePerSec(totalRate); setElapsedMs(curElapsed); setEvaluatedOffsetCount(completed)
      },
      onBsgsProgress: (p) => {
        const ops = p.babyStepsBuilt + p.giantStepsDone
        bsgsStepsRef.current = ops
        bsgsMetaRef.current = { babySteps: p.babyStepsTotal, giantStepsDone: p.giantStepsDone, maxGiantSteps: p.maxGiantSteps, estMemoryKb: p.estMemoryKb }
        pushBsgsProgress(p.phase, p.babyStepsBuilt, p.babyStepsTotal, p.giantStepsDone, p.maxGiantSteps, p.ratePerSec, p.elapsedMs, p.estMemoryKb)
        commitSnapshot('running', ops, false)
        const now = performance.now()
        if (now - lastUiFlushRef.current < UI_PROGRESS_INTERVAL_MS) return
        lastUiFlushRef.current = now; setTestedCount(ops); setRatePerSec(p.ratePerSec); setElapsedMs(p.elapsedMs)
      },
      onKangarooProgress: (jumps, rate, dpCount) => {
        const curElapsed = Date.now() - runStartMsRef.current
        kangarooJumpsRef.current = jumps
        kangarooMetaRef.current = { expectedSteps: kExpected, dpCount, lastRatePerSec: Math.floor(rate) }
        pushKangarooProgress(jumps, rate, dpCount, curElapsed)
        commitSnapshot('running', jumps, false)
        const now = performance.now()
        if (now - lastUiFlushRef.current < UI_PROGRESS_INTERVAL_MS) return
        lastUiFlushRef.current = now; setTestedCount(jumps); setRatePerSec(rate); setElapsedMs(curElapsed)
      },
      onMatch: handleDiscoveredMatch,
      onFinished: (found) => {
        const finalTested = runEngineRef.current === 'kangaroo'
          ? kangarooJumpsRef.current
          : runEngineRef.current === 'bsgs'
            ? bsgsStepsRef.current
            : baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0)
        setTestedCount(finalTested); setRatePerSec(shardRatesRef.current.reduce((a, b) => a + b, 0)); setElapsedMs(Date.now() - runStartMsRef.current)
        if (!found) setEvaluatedOffsetCount(parsed.totalCombinations)
        commitSnapshot(found ? 'matched' : 'finished', finalTested, true)
        setResumedWorkers(null); setSelectedHistoryId(null); setStatus('finished'); setRunLogStatus('finished'); clearSavedRecoveryProgress()
      },
      onError: (msg) => {
        commitSnapshot('stopped', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0), true)
        setResumedWorkers(null); setErrorMsg(msg); setStatus('stopped'); setRunLogStatus('stopped')
      },
    })
  }, [parsed, isTargetInvalid, activeResumeRecord, templateSig, syncedWorkersCount, engineSelection, contiguousRange, historyStore, startRunLog, commitSnapshot, targetTrimmed, txRes.targetPublicKey, ownEvmAddresses, granularity, effectiveSpeed, pushShardProgress, pushBsgsProgress, pushKangarooProgress, handleDiscoveredMatch, setRunLogStatus, resetMatchesForRun])

  const handlePause = (): void => {
    poolRef.current?.pause(); setStatus('paused'); setRunLogStatus('paused')
    shardOffsetsRef.current = poolRef.current?.getCurrentOffsets() ?? shardOffsetsRef.current
    commitSnapshot('paused', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0), true)
  }
  const handleResume = (): void => { poolRef.current?.resume(); setStatus('running'); setRunLogStatus('running'); commitSnapshot('running', testedCount, true) }
  const handleCancel = (): void => {
    shardOffsetsRef.current = poolRef.current?.getCurrentOffsets() ?? shardOffsetsRef.current
    poolRef.current?.stop(); poolRef.current = null; setResumedWorkers(null); setStatus('stopped'); setRunLogStatus('stopped')
    commitSnapshot('stopped', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0), true)
  }
  const clearCheckpoint = (recordId?: string): void => {
    setResumedWorkers(null); setSelectedHistoryId(null); clearSavedRecoveryProgress()
    if (status !== 'running' && status !== 'paused') {
      setTestedCount(0); setEvaluatedOffsetCount(BigInt(0)); setElapsedMs(0); setRatePerSec(0); setStatus('idle')
    }
    if (recordId) historyStore.clearCheckpointMarker(recordId)
    else if (activeResumeRecord) historyStore.clearCheckpointMarker(activeResumeRecord.id)
  }

  const focusRecoveryElement = (elementId: string, shouldFocus: boolean): void => {
    if (typeof document === 'undefined') return
    const run = (): void => {
      const el = document.getElementById(elementId)
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      if (shouldFocus && el instanceof HTMLElement) el.focus()
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
    else run()
  }

  const loadHistoryRun = (record: RecoveryHistoryRecord, mode: 'resume' | 'rerun'): void => {
    setErrorMsg(null)
    setGranularity(record.granularity)
    setTargetAddress(record.targetAddress ?? '')
    txRes.setTargetPublicKey(record.targetPublicKey ?? '')
    txRes.setTargetTxHash(record.targetTxHash ?? '')
    const localTpl = historyStore.lookupLocalTemplate(record.templateSignature)

    if (mode === 'rerun') {
      setSelectedHistoryId(null)
      setResumedWorkers(null)
      setTestedCount(0)
      setEvaluatedOffsetCount(BigInt(0))
      setElapsedMs(0)
      setRatePerSec(0)
      setStatus('idle')
      if (localTpl) {
        setTemplate(localTpl)
        historyStore.showNotice('Loaded from history · ready to re-run from 0')
      } else {
        historyStore.showNotice('Targets loaded · paste matching 64-hex template above to re-run')
      }
      focusRecoveryElement('pkr-template-input', true)
      return
    }

    historyStore.unDismissCheckpoint(record.id)
    setSelectedHistoryId(record.id)
    setResumedWorkers(record.workerCount)
    setRatePerSec(0)
    const alreadyMatches = Boolean(
      parsed.isValid && templateSig === record.templateSignature &&
      granularity === record.granularity && parsed.totalCombinations.toString() === record.totalCombinations,
    )
    if (localTpl || alreadyMatches) {
      if (localTpl) setTemplate(localTpl)
      setTestedCount(record.testedCount)
      setEvaluatedOffsetCount(BigInt(record.evaluatedCount || '0'))
      setElapsedMs(record.elapsedMs)
      setStatus('stopped')
      historyStore.showNotice(`Checkpoint loaded · ${record.testedCount.toLocaleString()} tested, locked to ${record.workerCount} ${record.workerCount === 1 ? 'shard' : 'shards'}`)
      focusRecoveryElement('pkr-resume-strip', false)
      return
    }
    setTestedCount(0)
    setEvaluatedOffsetCount(BigInt(0))
    setElapsedMs(0)
    setStatus('idle')
    historyStore.showNotice('Targets & offsets loaded · paste matching 64-hex template above to unlock Resume Next')
    focusRecoveryElement('pkr-template-input', true)
  }

  return {
    template, setTemplate, granularity, setGranularity, workerCount: activeWorkerCount, syncedWorkersCount,
    autoSaveMatches, resumedWorkers, targetAddress, setTargetAddress, isTargetInvalid, status, testedCount,
    ratePerSec, elapsedMs, evaluatedOffsetCount, matches: matchStore.matches, errorMsg, parsed, shards, estimate,
    activeResumeRecord, resumeSignatureMatches, launchPool, handlePause, handleResume, handleCancel,
    resolveSecret: matchStore.resolveSecret, saveMatchManually: matchStore.saveMatchManually, clearCheckpoint,
    loadHistoryRun, workerLog, historyStore,
    targetPublicKey: txRes.targetPublicKey, setTargetPublicKey: txRes.setTargetPublicKey,
    targetTxHash: txRes.targetTxHash, setTargetTxHash: txRes.setTargetTxHash,
    isResolvingTx: txRes.isResolvingTx, txResolveError: txRes.txResolveError,
    resolveTxHash: txRes.resolveTxHash, contiguousRange, engineSelection, isKangaroo, isBsgs, templateSig,
  }
}

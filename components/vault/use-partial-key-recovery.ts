// components/vault/use-partial-key-recovery.ts — Hook managing Web Worker pool execution, memory-only secrets, and offset persistence
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PartialKeyMatchItem } from '@/components/vault/partial-key-recovery-match-card'
import type { RecoveryRunStatus } from '@/components/vault/partial-key-recovery-progress'
import { saveCanonicalWalletRecord } from '@/lib/canonical-wallet-save'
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
const BASELINE_SPEED_PER_WORKER = 65_000
const UI_PROGRESS_INTERVAL_MS = 250

export const usePartialKeyRecovery = (defaultWorkerCount: number) => {
  const wallets = useWalletStore((s) => s.wallets)
  const [template, setTemplate] = useState<string>(SAMPLE_TEMPLATE)
  const [granularity, setGranularity] = useState<KeyGranularity>('nibble')
  const [workerCount, setWorkerCount] = useState<number>(Math.max(1, Math.min(16, defaultWorkerCount)))
  const [targetAddress, setTargetAddress] = useState<string>('')
  const [status, setStatus] = useState<RecoveryRunStatus>('idle')
  const [testedCount, setTestedCount] = useState<number>(0)
  const [ratePerSec, setRatePerSec] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [evaluatedOffsetCount, setEvaluatedOffsetCount] = useState<bigint>(BigInt(0))
  const [matches, setMatches] = useState<PartialKeyMatchItem[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [savedProgress, setSavedProgress] = useState<PersistedRecoveryProgress | null>(null)

  const poolRef = useRef<PartialKeyRecoveryPoolHandle | null>(null)
  const secretMapRef = useRef<Map<string, string>>(new Map())
  const shardTestedRef = useRef<number[]>([])
  const shardRatesRef = useRef<number[]>([])
  const shardOffsetsRef = useRef<bigint[]>([])
  const baseTestedRef = useRef<number>(0)
  const lastUiFlushRef = useRef<number>(0)
  const runStartMsRef = useRef<number>(0)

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
  const effectiveSpeed = ratePerSec > 0 ? ratePerSec : BASELINE_SPEED_PER_WORKER * workerCount
  const shards = useMemo(
    () => (parsed.isValid && parsed.totalCombinations > BigInt(0) ? createRecoveryShards(parsed.totalCombinations, workerCount) : []),
    [parsed.isValid, parsed.totalCombinations, workerCount],
  )
  const estimate = useMemo(
    () => (parsed.isValid ? computeSpeedEstimate(parsed.totalCombinations, evaluatedOffsetCount, effectiveSpeed) : null),
    [parsed.isValid, parsed.totalCombinations, evaluatedOffsetCount, effectiveSpeed],
  )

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

  useEffect(() => {
    const secrets = secretMapRef.current
    return () => { poolRef.current?.stop(); poolRef.current = null; secrets.clear() }
  }, [])

  const launchPool = useCallback((resumeSaved: boolean): void => {
    if (!parsed.isValid || isTargetInvalid) return
    poolRef.current?.stop(); setErrorMsg(null)
    if (!resumeSaved) { secretMapRef.current.clear(); setMatches([]) }
    const activeWc = resumeSaved && matchingSaved ? matchingSaved.workerCount : workerCount
    if (resumeSaved && matchingSaved) setWorkerCount(matchingSaved.workerCount)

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

    const normTarget = targetTrimmed ? (targetTrimmed.startsWith('0x') ? targetTrimmed : `0x${targetTrimmed}`).toLowerCase() : undefined
    poolRef.current = startPartialKeyRecoveryPool({
      template: parsed.normalizedTemplate, granularity, workerCount: activeWc,
      targetAddress: normTarget, matchAddresses: normTarget ? undefined : ownEvmAddresses, savedOffsets: resumeOffsets,
      onProgress: (shardIdx, sTested, offset, rate) => {
        shardTestedRef.current[shardIdx] = sTested; shardRatesRef.current[shardIdx] = rate; shardOffsetsRef.current[shardIdx] = offset
        const now = performance.now()
        if (now - lastUiFlushRef.current < UI_PROGRESS_INTERVAL_MS) return
        lastUiFlushRef.current = now
        const sumTested = baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0)
        const completed = initialShards.reduce((acc, sh, i) => {
          const cur = shardOffsetsRef.current[i] ?? sh.startIndex
          return acc + (cur > sh.startIndex ? cur - sh.startIndex : BigInt(0))
        }, BigInt(0))
        setTestedCount(sumTested); setRatePerSec(shardRatesRef.current.reduce((a, b) => a + b, 0))
        setElapsedMs(Date.now() - runStartMsRef.current); setEvaluatedOffsetCount(completed); persistOffsets('paused', sumTested)
      },
      onMatch: (shardIdx, foundKey, derivedAddress, index) => {
        const id = `pkr-${shardIdx}-${index.toString()}-${Date.now()}`
        const hexKey = foundKey.startsWith('0x') ? foundKey : `0x${foundKey}`
        secretMapRef.current.set(id, hexKey)
        setMatches((prev) => [{ id, address: derivedAddress, shardIndex: shardIdx, index: index.toString(), saveState: 'saving' }, ...prev])
        void saveCanonicalWalletRecord({
          label: `Recovered Key #${shardIdx + 1}`, chain: 'ethereum', chainFamily: 'evm', address: derivedAddress,
          type: 'key', privateKey: hexKey, derivationPath: 'partial-key-recovery', actionType: 'manual-save', skipRemoteSync: false,
        })
          .then(() => setMatches((prev) => prev.map((m) => (m.id === id ? { ...m, saveState: 'saved' } : m))))
          .catch(() => setMatches((prev) => prev.map((m) => (m.id === id ? { ...m, saveState: 'local-only' } : m))))
      },
      onFinished: (found) => {
        setTestedCount(baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
        setElapsedMs(Date.now() - runStartMsRef.current)
        if (!found) setEvaluatedOffsetCount(parsed.totalCombinations)
        setStatus('finished'); clearSavedRecoveryProgress(); setSavedProgress(null)
      },
      onError: (msg) => { setErrorMsg(msg); setStatus('stopped') },
    })
  }, [parsed, isTargetInvalid, matchingSaved, workerCount, targetTrimmed, granularity, ownEvmAddresses, persistOffsets])

  const handlePause = (): void => {
    poolRef.current?.pause(); setStatus('paused')
    shardOffsetsRef.current = poolRef.current?.getCurrentOffsets() ?? shardOffsetsRef.current
    persistOffsets('paused', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
  }
  const handleResume = (): void => { poolRef.current?.resume(); setStatus('running') }
  const handleCancel = (): void => {
    poolRef.current?.stop(); poolRef.current = null; setStatus('stopped')
    persistOffsets('stopped', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
  }
  const resolveSecret = useCallback((id: string): string | null => secretMapRef.current.get(id) ?? null, [])
  const clearSaved = (): void => { clearSavedRecoveryProgress(); setSavedProgress(null) }

  return {
    template, setTemplate, granularity, setGranularity, workerCount, setWorkerCount,
    targetAddress, setTargetAddress, isTargetInvalid, status, testedCount, ratePerSec,
    elapsedMs, evaluatedOffsetCount, matches, errorMsg, parsed, shards, estimate,
    matchingSaved, launchPool, handlePause, handleResume, handleCancel, resolveSecret, clearSaved,
  }
}

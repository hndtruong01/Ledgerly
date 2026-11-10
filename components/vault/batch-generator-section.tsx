// components/vault/batch-generator-section.tsx — Web Worker offline batch generator with shared lib/url-state sync, query autostart, Wake Lock, and 10,000 rolling buffer
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BatchGeneratorLinkBar } from '@/components/vault/batch-generator-link-bar'
import { BatchActivityLog, type BatchActivityLogLine } from '@/components/vault/batch-activity-log'
import { BatchGeneratorControls, type BatchGeneratorStatus } from '@/components/vault/batch-generator-controls'
import { BatchGeneratorResults } from '@/components/vault/batch-generator-results'
import { BatchHeaderBar } from '@/components/vault/batch-header-bar'
import { BatchTargetMatcher, playMatchAlertTone } from '@/components/vault/batch-target-matcher'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { CustomPoolPanel } from '@/components/vault/custom-pool-panel'
import { LowSpecialnessAutoSavePauseModal, StorageLimitBanner } from '@/components/vault/storage-limit-banner'
import { WordlistRunHistoryBar } from '@/components/vault/wordlist-run-history-bar'
import {
  acquireWakeLock, AutoSaveQueueManager, computeMemoryGuardThresholdMb, DEFAULT_ROLLING_BUFFER_CAP,
  readCurrentHeapUsageMb, readRollingBufferCap, resolveWordlistInitialConfig, writeWordlistRunConfig,
} from '@/lib/autostart-manager'
import type { BatchGeneratorCommand, BatchGeneratorEvent, BatchRunMode, BatchSecretType, BatchThrottle, GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { createBatchId } from '@/lib/batch-registry'
import type { BitcoinAddressType } from '@/lib/btc'
import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
import { analyzeCustomWordPool, computeCustomPoolEntropyBits, type WordPoolSourceMode } from '@/lib/custom-pool'
import { RAW_PRIVATE_KEY_ENTROPY_BITS } from '@/lib/secp256k1-key'
import { readStorageManagementConfig } from '@/lib/storage-management'
import { parseUrlStateForPage, useUrlState, type WordlistUrlState } from '@/lib/url-state'
import { recordWordlistRunToServices, WORDLIST_RUNS_STORAGE_KEY } from '@/lib/wordlist-run-recorder'
import { readStoredBooleanPref, WORDLIST_SHOW_SEEDS_STORAGE_KEY, writeStoredBooleanPref } from '@/lib/wordlist-ticker'
import type { ChainFamily, MnemonicWordCount } from '@/types/wallet'
import {
  appendWordlistRun, processBatchProgressItems, toRunModeUrl, toThrottleUrl, type WordlistBatchRunSummary,
} from '@/components/vault/batch-worker-handler'
import { useBatchGeneratorConfig } from '@/components/vault/batch-generator-config'

export type { WordlistBatchRunSummary } from '@/components/vault/batch-worker-handler'
export { WORDLIST_RUNS_STORAGE_KEY } from '@/lib/wordlist-run-recorder'

const MAX_LOG_LINES = 50, LOG_RENDER_INTERVAL_MS = 200

export interface BatchGeneratorSectionProps {
  activeTab?: 'generate' | 'inspect' | 'directory'
  onTabChange?: (tab: 'generate' | 'inspect' | 'directory') => void
}

export const BatchGeneratorSection = ({ activeTab = 'generate', onTabChange }: BatchGeneratorSectionProps): React.ReactElement => {
  const initUrl = useMemo(() => parseUrlStateForPage('wordlist', '', { allowLinkAutostart: false }), [])
  const initCfg = useMemo(() => resolveWordlistInitialConfig(''), [])
  const config = useBatchGeneratorConfig(initCfg)
  const {
    secretType, wordCount, runMode, targetQuantity, targetDuration, throttle, autoSave, labelPrefix,
    autoSaveRef, setSecretType, setWordCount, setRunMode, setTargetQuantity, setTargetDuration,
    setThrottle, setLabelPrefix, handleSetAutoSave, applyResolvedConfig,
  } = config
  const [chainFamily, setChainFamilyState] = useState<ChainFamily>('evm'), [addressType, setAddressTypeState] = useState<BitcoinAddressType>('p2wpkh')
  const [activeBatchId, setActiveBatchId] = useState<string>('batch-init'), [activeRunId, setActiveRunId] = useState<string>('wl-run-init'), [sourceMode, setSourceMode] = useState<WordPoolSourceMode>(() => (initUrl.state.source === 'pool' ? 'custom-pool' : 'full-bip39')), [allowRepeats, setAllowRepeats] = useState<boolean>(true)
  const [poolText, setPoolText] = useState<string>('abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid')
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]), [stopOnMatch, setStopOnMatch] = useState<boolean>(true), [soundAlert, setSoundAlert] = useState<boolean>(() => initUrl.state.effects), [recordHistory, setRecordHistory] = useState<boolean>(() => initUrl.state.history)
  const [matchedItems, setMatchedItems] = useState<GeneratedWalletResult[]>([]), [status, setStatus] = useState<BatchGeneratorStatus>('Idle')
  const [liveCount, setLiveCount] = useState<number>(0), [totalAttempts, setTotalAttempts] = useState<number>(0), [attemptsPerValid, setAttemptsPerValid] = useState<number>(0)
  const [savedCount, setSavedCount] = useState<number>(0), [elapsedMs, setElapsedMs] = useState<number>(0), [speedPerSec, setSpeedPerSec] = useState<number>(0)
  const [results, setResults] = useState<GeneratedWalletResult[]>([]), [droppedCount, setDroppedCount] = useState<number>(0), [memoryGuardAlert, setMemoryGuardAlert] = useState<string | null>(null)
  const [logLines, setLogLines] = useState<BatchActivityLogLine[]>([]), [isLogPaused, setIsLogPaused] = useState<boolean>(false), [showSeeds, setShowSeeds] = useState<boolean>(true)
  const [autoSaveCapped, setAutoSaveCapped] = useState<boolean>(false), [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
  const [lowSpecialnessModalOpen, setLowSpecialnessModalOpen] = useState<boolean>(false), [lowSpecialnessCount, setLowSpecialnessCount] = useState<number>(0)
  const [wordlistRuns, setWordlistRuns] = useState<WordlistBatchRunSummary[]>([])
  const [sortParam, setSortParam] = useState<string>(() => initUrl.state.sort || 'index:asc')
  const bufferCapRef = useRef<number>(DEFAULT_ROLLING_BUFFER_CAP), runIdRef = useRef<string>(activeRunId), lowSpecCountRef = useRef<number>(0), lowSpecConfirmedRef = useRef<boolean>(false)

  useEffect(() => {
    const resolved = resolveWordlistInitialConfig(window.location.search)
    setActiveBatchId(createBatchId()); const nextRun = `wl-run-${Date.now()}`; setActiveRunId(nextRun); runIdRef.current = nextRun
    setShowSeeds(readStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, true))
    applyResolvedConfig(resolved)
    bufferCapRef.current = readRollingBufferCap()
    writeWordlistRunConfig(resolved)
    try { const raw = window.localStorage.getItem(WORDLIST_RUNS_STORAGE_KEY); if (raw) { const p = JSON.parse(raw); if (Array.isArray(p)) setWordlistRuns(p) } } catch {}
  }, [applyResolvedConfig])

  const urlStateInput = useMemo<Partial<WordlistUrlState>>(() => ({
    tab: activeTab, type: secretType === 'private-key' ? 'key' : 'seed', words: wordCount, mode: toRunModeUrl(runMode),
    qty: Math.min(1000, Math.max(1, targetQuantity)), secs: Math.min(60, Math.max(1, targetDuration)), prefix: labelPrefix,
    throttle: toThrottleUrl(throttle), source: sourceMode === 'custom-pool' ? 'pool' : 'full', effects: soundAlert, history: recordHistory, autosave: autoSave, sort: sortParam,
  }), [activeTab, secretType, wordCount, runMode, targetQuantity, targetDuration, labelPrefix, throttle, sourceMode, soundAlert, recordHistory, autoSave, sortParam])

  const { loadedFromLink, appliedParts, ignoredParts, dismissBanner, shareUrl, autostart } = useUrlState('wordlist', urlStateInput, (parsed) => {
    if (onTabChange && parsed.state.tab !== activeTab) onTabChange(parsed.state.tab)
    if (parsed.state.sort) setSortParam(parsed.state.sort)
  })

  const workerRef = useRef<Worker | null>(null), prefixRef = useRef<string>(labelPrefix), batchIdRef = useRef<string>(activeBatchId)
  const chainFamilyRef = useRef<ChainFamily>(chainFamily), addressTypeRef = useRef<BitcoinAddressType>(addressType), isLogPausedRef = useRef<boolean>(isLogPaused), stopOnMatchRef = useRef<boolean>(stopOnMatch)
  const targetSetRef = useRef<Set<string>>(new Set()), pinnedIndicesRef = useRef<ReadonlySet<number>>(new Set()), ringBufferRef = useRef<BatchActivityLogLine[]>([])
  const logSeqRef = useRef<number>(0), rafIdRef = useRef<number | null>(null), lastLogFlushMsRef = useRef<number>(0), autoSaveQueueRef = useRef<AutoSaveQueueManager>(new AutoSaveQueueManager(1000)), wakeLockReleaseRef = useRef<(() => void) | null>(null)
  const getAutoSaveToggle = useCallback((): boolean => autoSaveRef.current, [])

  const terminateWorkerNow = useCallback((): void => {
    wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
    workerRef.current?.terminate(); workerRef.current = null
  }, [])

  useEffect(() => {
    autoSaveRef.current = autoSave; prefixRef.current = labelPrefix; batchIdRef.current = activeBatchId; isLogPausedRef.current = isLogPaused
    chainFamilyRef.current = chainFamily; addressTypeRef.current = addressType; stopOnMatchRef.current = stopOnMatch; targetSetRef.current = new Set(selectedTargets.map((a) => a.toLowerCase()))
  }, [autoSave, labelPrefix, activeBatchId, chainFamily, addressType, isLogPaused, stopOnMatch, selectedTargets])

  useEffect(() => {
    const onUnload = (): void => { ringBufferRef.current = []; terminateWorkerNow() }
    window.addEventListener('pagehide', onUnload); window.addEventListener('beforeunload', onUnload)
    return () => { window.removeEventListener('pagehide', onUnload); window.removeEventListener('beforeunload', onUnload); ringBufferRef.current = []; terminateWorkerNow() }
  }, [terminateWorkerNow])

  const poolAnalysis = useMemo(() => analyzeCustomWordPool(poolText), [poolText])
  const effectiveEntropyBits = useMemo(() => secretType === 'private-key' ? RAW_PRIVATE_KEY_ENTROPY_BITS : sourceMode === 'full-bip39' ? (wordCount === 24 ? 256 : 128) : computeCustomPoolEntropyBits(poolAnalysis.distinctValidWords.length, wordCount, allowRepeats), [secretType, sourceMode, wordCount, poolAnalysis.distinctValidWords.length, allowRepeats])
  const canStart = secretType === 'private-key' || sourceMode === 'full-bip39' || (poolAnalysis.distinctValidWords.length >= (allowRepeats ? 12 : Math.max(12, wordCount)) && poolAnalysis.unknownWords.length === 0)

  const recordWordlistRunSummary = useCallback((genCount: number, validCount: number, elapsed: number, stopReason: string = 'stopped'): void => {
    recordWordlistRunToServices({
      runId: runIdRef.current, genCount, validCount, savedCount: autoSaveQueueRef.current.getSavedCount(), elapsed, stopReason, runMode, secretType,
      chainFamily: chainFamilyRef.current, addressType: addressTypeRef.current, labelPrefix: prefixRef.current, recordHistory,
      onAddRun: (entry) => setWordlistRuns((prev) => appendWordlistRun(prev, entry)),
    })
  }, [recordHistory, runMode, secretType])

  const handleStart = (): void => {
    if (status === 'Running' || workerRef.current !== null || !canStart) return
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
    bufferCapRef.current = readRollingBufferCap()
    const nextBatchId = createBatchId(), nextRunId = `wl-run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    autoSaveRef.current = autoSave
    batchIdRef.current = nextBatchId; runIdRef.current = nextRunId; setActiveBatchId(nextBatchId); setActiveRunId(nextRunId); autoSaveQueueRef.current.resetRun(); lowSpecCountRef.current = 0; lowSpecConfirmedRef.current = false
    setResults([]); setDroppedCount(0); setMemoryGuardAlert(null); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setAttemptsPerValid(0); setSavedCount(0); setElapsedMs(0); setSpeedPerSec(0); setAutoSaveCapped(false); setLowSpecialnessModalOpen(false); setLowSpecialnessCount(0); setBulkProgress(null)
    pinnedIndicesRef.current = new Set(); ringBufferRef.current = []; setLogLines([]); setStatus('Running'); terminateWorkerNow()
    void acquireWakeLock().then((rel) => { wakeLockReleaseRef.current = rel })
    const worker = new Worker(new URL('@/lib/batch-generator-worker.ts', import.meta.url), { type: 'module' }); workerRef.current = worker

    worker.onmessage = (e: MessageEvent<BatchGeneratorEvent>): void => {
      const ev = e.data
      if (ev.type === 'sample') {
        setTotalAttempts(ev.generated); setLiveCount(ev.valid); setSpeedPerSec(ev.speedPerSec); setElapsedMs(ev.elapsedMs)
        if (!isLogPausedRef.current) {
          logSeqRef.current += 1
          ringBufferRef.current = [{ id: logSeqRef.current, timeText: new Date(ev.timeIso).toLocaleTimeString([], { hour12: false }), index: ev.index, derivedAddress: ev.derivedAddress, checksumStatus: ev.checksumStatus, ...(ev.seedPhrase ? { seedPhrase: ev.seedPhrase } : {}) }, ...ringBufferRef.current].slice(0, MAX_LOG_LINES)
          if (rafIdRef.current === null) rafIdRef.current = requestAnimationFrame((ts) => { rafIdRef.current = null; if (ts - lastLogFlushMsRef.current >= LOG_RENDER_INTERVAL_MS) { lastLogFlushMsRef.current = ts; setLogLines([...ringBufferRef.current]) } })
        }
      } else if (ev.type === 'progress') {
        setLiveCount(ev.count); setTotalAttempts(ev.totalAttempts); setAttemptsPerValid(ev.attemptsPerValid); setElapsedMs(ev.elapsedMs); setSpeedPerSec(ev.elapsedMs > 0 ? Math.round(((ev.count > 0 ? ev.count : ev.totalAttempts) / ev.elapsedMs) * 1000) : 0)
        const cap = bufferCapRef.current, guardMb = computeMemoryGuardThresholdMb(cap), heapMb = readCurrentHeapUsageMb()
        if (heapMb !== null && heapMb >= guardMb) {
          setMemoryGuardAlert(`Memory guard triggered (${heapMb} MB >= ${guardMb} MB threshold for ${cap.toLocaleString()} cap). Stopping generator to prevent crash.`)
          recordWordlistRunSummary(ev.totalAttempts, ev.count, ev.elapsedMs, 'memory_guard'); terminateWorkerNow(); setStatus('Stopped'); return
        }
        const stopLoop = processBatchProgressItems({
          items: ev.items, getAutoSaveToggle, targetSet: targetSetRef.current, soundAlert, playTone: playMatchAlertTone, stopOnMatch: stopOnMatchRef.current,
          bufferCap: cap, pinnedIndices: pinnedIndicesRef.current, chainFamily: chainFamilyRef.current, addressType: addressTypeRef.current,
          labelPrefix: prefixRef.current, batchId: batchIdRef.current, runId: runIdRef.current, lowSpecCountRef, lowSpecConfirmedRef,
          autoSaveQueue: autoSaveQueueRef.current, onNewMatches: (m) => setMatchedItems((p) => [...p, ...m]), onUpdateResults: setResults,
          onIncrementDropped: (d) => setDroppedCount((c) => c + d),
          onSpecialnessPause: (cnt) => { setAutoSaveCapped(true); setLowSpecialnessCount(cnt); setLowSpecialnessModalOpen(true) },
          onSaveProgress: setBulkProgress, onIncrementSaved: (s) => setSavedCount((c) => c + s),
        })
        if (stopLoop) {
          const reason = lowSpecCountRef.current > readStorageManagementConfig().autoSaveLowSpecialnessLimit && !lowSpecConfirmedRef.current ? 'low_specialness_cap' : 'target_match'
          recordWordlistRunSummary(ev.totalAttempts, ev.count, ev.elapsedMs, reason); terminateWorkerNow(); setStatus('Stopped')
        }
      } else if (ev.type === 'completed' || ev.type === 'error') {
        if (ev.type === 'completed') {
          setLiveCount(ev.count); setTotalAttempts(ev.totalAttempts); setAttemptsPerValid(ev.attemptsPerValid); setElapsedMs(ev.elapsedMs); setSpeedPerSec(ev.elapsedMs > 0 ? Math.round(((ev.count > 0 ? ev.count : ev.totalAttempts) / ev.elapsedMs) * 1000) : 0)
          recordWordlistRunSummary(ev.totalAttempts, ev.count, ev.elapsedMs, ev.reason)
        } else recordWordlistRunSummary(totalAttempts, liveCount, elapsedMs, 'error')
        setStatus(ev.type === 'error' || ev.reason === 'stopped' ? 'Stopped' : 'Done'); terminateWorkerNow()
      }
    }
    worker.postMessage({ type: 'start', chainFamily, addressType, secretType, wordCount, runMode, targetQuantity: Math.min(1000, Math.max(1, targetQuantity)), targetDurationSeconds: Math.min(60, Math.max(1, targetDuration)), throttle, sourceMode, customPool: poolAnalysis.distinctValidWords, allowRepeats, targetAddresses: selectedTargets, includeSeedsInSample: true } satisfies BatchGeneratorCommand)
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-3.5 sm:p-6 space-y-5">
      <StorageLimitBanner />
      <LowSpecialnessAutoSavePauseModal open={lowSpecialnessModalOpen} lowSpecialnessCount={lowSpecialnessCount} thresholdCount={readStorageManagementConfig().autoSaveLowSpecialnessLimit} specialnessCutoff={readStorageManagementConfig().cleanupSpecialnessThreshold} onContinueAutoSave={() => { lowSpecConfirmedRef.current = true; setLowSpecialnessModalOpen(false); setAutoSaveCapped(false) }} onDisableAutoSave={() => { handleSetAutoSave(false); setLowSpecialnessModalOpen(false) }} />
      <BatchGeneratorLinkBar
        loadedFromLink={loadedFromLink} appliedParts={appliedParts} ignoredParts={ignoredParts} dismissBanner={dismissBanner}
        shareUrl={shareUrl} recordHistory={recordHistory} setRecordHistory={setRecordHistory} autostartRequested={autostart.requested}
        autostartDelaySeconds={autostart.delaySeconds} autostartAllowed={autostart.allowed} isRunning={status === 'Running'}
        onStartNow={handleStart} onCancelAutostart={autostart.cancel}
      />
      <BatchHeaderBar status={status} chainFamily={chainFamily} addressType={addressType} secretType={secretType} speedPerSec={speedPerSec} effectiveEntropyBits={effectiveEntropyBits} liveCount={liveCount} attemptsPerValid={attemptsPerValid} totalAttempts={totalAttempts} savedCount={savedCount} elapsedMs={elapsedMs} isContinuousOrDropped={runMode === 'until-stopped' || droppedCount > 0} bufferLength={results.length} droppedCount={droppedCount} memoryGuardAlert={memoryGuardAlert} autoSaveCapped={autoSaveCapped} />
      <BulkSaveProgressBar progress={bulkProgress} label="Auto-Save Bulk Sync" />
      <WordlistRunHistoryBar runs={wordlistRuns} onClearRuns={() => { setWordlistRuns([]); try { window.localStorage.removeItem(WORDLIST_RUNS_STORAGE_KEY) } catch {} }} />
      <BatchTargetMatcher selectedAddresses={selectedTargets} onChangeSelectedAddresses={setSelectedTargets} stopOnMatch={stopOnMatch} onChangeStopOnMatch={setStopOnMatch} soundAlert={soundAlert} onChangeSoundAlert={setSoundAlert} matchedItems={matchedItems} onDismissMatches={() => setMatchedItems([])} disabled={status === 'Running'} />
      {secretType === 'seed' && <CustomPoolPanel sourceMode={sourceMode} onChangeSourceMode={setSourceMode} poolText={poolText} onChangePoolText={setPoolText} allowRepeats={allowRepeats} onChangeAllowRepeats={setAllowRepeats} wordCount={wordCount} analysis={poolAnalysis} effectiveEntropyBits={effectiveEntropyBits} attemptsPerValid={attemptsPerValid} disabled={status === 'Running'} />}
      <BatchGeneratorControls chainFamily={chainFamily} setChainFamily={(cf) => { setChainFamilyState(cf); setResults([]); setDroppedCount(0) }} addressType={addressType} setAddressType={(at) => { setAddressTypeState(at); setResults([]); setDroppedCount(0) }} secretType={secretType} setSecretType={setSecretType} effectiveEntropyBits={effectiveEntropyBits} wordCount={wordCount} setWordCount={setWordCount} runMode={runMode} setRunMode={setRunMode} targetQuantity={targetQuantity} setTargetQuantity={setTargetQuantity} targetDuration={targetDuration} setTargetDuration={setTargetDuration} throttle={throttle} setThrottle={setThrottle} autoSave={autoSave} setAutoSave={handleSetAutoSave} labelPrefix={labelPrefix} setLabelPrefix={setLabelPrefix} status={status} canStart={canStart} onStart={handleStart} onStop={() => { recordWordlistRunSummary(totalAttempts, liveCount, elapsedMs, 'user_stop'); terminateWorkerNow(); setStatus('Stopped') }} />
      <BatchActivityLog status={status} lines={logLines} generatedCount={totalAttempts} validCount={liveCount} speedPerSec={speedPerSec} elapsedMs={elapsedMs} isLogPaused={isLogPaused} showSeeds={showSeeds} onToggleShowSeeds={() => { const n = !showSeeds; setShowSeeds(n); writeStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, n) }} onHideNow={() => { setShowSeeds(false); writeStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, false) }} onTogglePauseLog={() => setIsLogPaused((p) => !p)} onClearLog={() => { ringBufferRef.current = []; setLogLines([]) }} />
      <BatchGeneratorResults items={results} chainFamily={chainFamily} addressType={addressType} totalGeneratedCount={liveCount} isGeneratorRunning={status === 'Running'} labelPrefix={labelPrefix} batchId={activeBatchId} runId={activeRunId} sortParam={sortParam} onSortParamChange={setSortParam} onPinnedIndicesChange={(p) => { pinnedIndicesRef.current = p }} onDeleteItem={(idx) => setResults((prev) => prev.filter((r) => r.index !== idx))} onClear={() => { pinnedIndicesRef.current = new Set(); setResults([]); setDroppedCount(0); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setSavedCount(0); setElapsedMs(0); setBulkProgress(null); setStatus('Idle') }} />
    </section>
  )
}

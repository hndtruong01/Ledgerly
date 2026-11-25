// components/vault/batch-generator-section.tsx — Web Worker offline batch generator with Random/Sequential/Permuted modes, date/worker sharding, and Sheet queue Save
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LoadedFromLinkBanner } from '@/components/ui/url-state-bar'
import { AutostartCountdownBanner } from '@/components/vault/autostart-countdown-banner'
import { BatchActivityLog, type BatchActivityLogLine } from '@/components/vault/batch-activity-log'
import { useBatchGeneratorConfig } from '@/components/vault/batch-generator-config'
import { BatchGeneratorResults } from '@/components/vault/batch-generator-results'
import { BatchTargetMatcher, playMatchAlertTone } from '@/components/vault/batch-target-matcher'
import { processBatchProgressItems, saveUnsavedWordlistResults, toRunModeUrl, toThrottleUrl } from '@/components/vault/batch-worker-handler'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { CustomPoolPanel } from '@/components/vault/custom-pool-panel'
import { LowSpecialnessAutoSavePauseModal, StorageLimitBanner } from '@/components/vault/storage-limit-banner'
import { useWordlistHistory } from '@/components/vault/use-wordlist-history'
import { useWordlistShardRunner } from '@/components/vault/use-wordlist-shard-runner'
import { VanityHistoryTab } from '@/components/vault/vanity-history-tab'
import { WordlistControlsCard, type BatchGeneratorStatus, type WordlistChainTarget } from '@/components/vault/wordlist-controls-card'
import { WordlistFixedLastWordControl } from '@/components/vault/wordlist-fixed-last-word-control'
import { WordlistGenerateHeader } from '@/components/vault/wordlist-generate-header'
import { WordlistSequentialBar } from '@/components/vault/wordlist-sequential-bar'
import { WordlistStatsStrip } from '@/components/vault/wordlist-stats-strip'
import { acquireWakeLock, AutoSaveQueueManager, computeMemoryGuardThresholdMb, DEFAULT_ROLLING_BUFFER_CAP, readCurrentHeapUsageMb, readRollingBufferCap, resolveWordlistInitialConfig, writeWordlistRunConfig } from '@/lib/autostart-manager'
import type { BatchGeneratorCommand, BatchGeneratorEvent, GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { computeFixedLastWordEntropyBits, isValidBip39EnglishWord } from '@/lib/bip39-fixed-last-word'
import { createBatchId } from '@/lib/batch-registry'
import type { BitcoinAddressType } from '@/lib/btc'
import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
import { analyzeCustomWordPool, computeCustomPoolEntropyBits, type WordPoolSourceMode } from '@/lib/custom-pool'
import { RAW_PRIVATE_KEY_ENTROPY_BITS } from '@/lib/secp256k1-key'
import { readStorageManagementConfig } from '@/lib/storage-management'
import { parseUrlStateForPage, useUrlState, type WordlistUrlState } from '@/lib/url-state'
import { readStoredBooleanPref, WORDLIST_SHOW_SEEDS_STORAGE_KEY, writeStoredBooleanPref } from '@/lib/wordlist-ticker'
import type { ChainFamily } from '@/types/wallet'
export type { WordlistBatchRunSummary } from '@/lib/wordlist-run-recorder'
export { WORDLIST_RUNS_STORAGE_KEY } from '@/lib/wordlist-run-recorder'

const MAX_LOG_LINES = 50, LOG_RENDER_INTERVAL_MS = 200
export interface BatchGeneratorSectionProps { activeTab?: 'generate' | 'inspect' | 'directory'; onTabChange?: (tab: 'generate' | 'inspect' | 'directory') => void }

export const BatchGeneratorSection = ({ activeTab = 'generate', onTabChange }: BatchGeneratorSectionProps): React.ReactElement => {
  const initUrl = useMemo(() => parseUrlStateForPage('wordlist', '', { allowLinkAutostart: false }), []), initCfg = useMemo(() => resolveWordlistInitialConfig(''), [])
  const { secretType, wordCount, runMode, targetQuantity, targetDuration, throttle, autoSave, labelPrefix, fixedLastWord, autoSaveRef, setSecretType, setWordCount, setRunMode, setTargetQuantity, setTargetDuration, setThrottle, setLabelPrefix, setFixedLastWord, handleSetAutoSave, applyResolvedConfig } = useBatchGeneratorConfig(initCfg)
  const setSecretTypeToSeed = useCallback((): void => setSecretType('seed'), [setSecretType])
  const { orderingMode, setOrderingMode, shardWorkerCount, setShardWorkerCount, dateKey, shardSpecs, shardCheckpoints, progressSource, activePhase, prepareRunShards, recordWorkerShardTick, flushCheckpointsNow, resetShardsToZero } = useWordlistShardRunner({ wordCount, setSecretTypeToSeed })
  const [chainTarget, setChainTargetState] = useState<WordlistChainTarget>('evm'), [addressType, setAddressTypeState] = useState<BitcoinAddressType>('p2wpkh')
  const chainFamily: ChainFamily = chainTarget === 'sui' || chainTarget === 'aptos' ? 'ed25519' : chainTarget, chainSlug = chainTarget === 'sui' || chainTarget === 'aptos' ? chainTarget : undefined
  const [activeBatchId, setActiveBatchId] = useState<string>('batch-init'), [activeRunId, setActiveRunId] = useState<string>('wl-run-init')
  const [sourceMode, setSourceMode] = useState<WordPoolSourceMode>(() => (initUrl.state.source === 'pool' ? 'custom-pool' : 'full-bip39')), [allowRepeats, setAllowRepeats] = useState<boolean>(true)
  const [poolText, setPoolText] = useState<string>('abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid')
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]), [stopOnMatch, setStopOnMatch] = useState<boolean>(true), [soundAlert, setSoundAlert] = useState<boolean>(() => initUrl.state.effects), [recordHistory, setRecordHistory] = useState<boolean>(() => initUrl.state.history)
  const [matchedItems, setMatchedItems] = useState<GeneratedWalletResult[]>([]), [status, setStatus] = useState<BatchGeneratorStatus>('Idle')
  const [liveCount, setLiveCount] = useState<number>(0), [totalAttempts, setTotalAttempts] = useState<number>(0), [attemptsPerValid, setAttemptsPerValid] = useState<number>(0)
  const [ackSavedCount, setAckSavedCount] = useState<number>(0), [isSavingToSheet, setIsSavingToSheet] = useState<boolean>(false), [elapsedMs, setElapsedMs] = useState<number>(0), [speedPerSec, setSpeedPerSec] = useState<number>(0)
  const [results, setResults] = useState<GeneratedWalletResult[]>([]), [droppedCount, setDroppedCount] = useState<number>(0), [memoryGuardAlert, setMemoryGuardAlert] = useState<string | null>(null)
  const [logLines, setLogLines] = useState<BatchActivityLogLine[]>([]), [isLogPaused, setIsLogPaused] = useState<boolean>(false), [showSeeds, setShowSeeds] = useState<boolean>(true)
  const [autoSaveCapped, setAutoSaveCapped] = useState<boolean>(false), [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
  const [lowSpecialnessModalOpen, setLowSpecialnessModalOpen] = useState<boolean>(false), [lowSpecialnessCount, setLowSpecialnessCount] = useState<number>(0), [sortParam, setSortParam] = useState<string>(() => initUrl.state.sort || 'index:asc')
  const bufferCapRef = useRef<number>(DEFAULT_ROLLING_BUFFER_CAP), runIdRef = useRef<string>(activeRunId), batchIdRef = useRef<string>(activeBatchId)
  const lowSpecCountRef = useRef<number>(0), lowSpecConfirmedRef = useRef<boolean>(false), ackedIndicesRef = useRef<Set<number>>(new Set())
  const workersRef = useRef<Worker[]>([]), workerStatsRef = useRef<Map<number, { count: number; attempts: number }>>(new Map()), globalItemIdxRef = useRef<number>(0)
  const prefixRef = useRef<string>(labelPrefix), chainFamilyRef = useRef<ChainFamily>(chainFamily), chainSlugRef = useRef<string | undefined>(chainSlug), addressTypeRef = useRef<BitcoinAddressType>(addressType)
  const isLogPausedRef = useRef<boolean>(isLogPaused), stopOnMatchRef = useRef<boolean>(stopOnMatch), targetSetRef = useRef<Set<string>>(new Set())
  const pinnedIndicesRef = useRef<ReadonlySet<number>>(new Set()), ringBufferRef = useRef<BatchActivityLogLine[]>([]), logSeqRef = useRef<number>(0)
  const rafIdRef = useRef<number | null>(null), lastLogFlushMsRef = useRef<number>(0), autoSaveQueueRef = useRef<AutoSaveQueueManager>(new AutoSaveQueueManager(1000)), wakeLockReleaseRef = useRef<(() => void) | null>(null)
  const { mergedHistory, sheetRefreshKey, recordFinishedRun, syncAckSavedCount, handleDeleteEntry, handleClearHistory } = useWordlistHistory()
  useEffect(() => {
    const resolved = resolveWordlistInitialConfig(window.location.search); setActiveBatchId(createBatchId()); const nextRun = `wl-run-${Date.now()}`; setActiveRunId(nextRun); runIdRef.current = nextRun
    setShowSeeds(readStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, true)); applyResolvedConfig(resolved); bufferCapRef.current = readRollingBufferCap(); writeWordlistRunConfig(resolved)
  }, [applyResolvedConfig])
  const urlStateInput = useMemo<Partial<WordlistUrlState>>(() => ({ tab: activeTab, type: secretType === 'private-key' ? 'key' : 'seed', words: wordCount, mode: toRunModeUrl(runMode), qty: Math.min(1000, Math.max(1, targetQuantity)), secs: Math.min(60, Math.max(1, targetDuration)), prefix: labelPrefix, throttle: toThrottleUrl(throttle), source: sourceMode === 'custom-pool' ? 'pool' : 'full', effects: soundAlert, history: recordHistory, autosave: autoSave, sort: sortParam }), [activeTab, secretType, wordCount, runMode, targetQuantity, targetDuration, labelPrefix, throttle, sourceMode, soundAlert, recordHistory, autoSave, sortParam])
  const { loadedFromLink, appliedParts, ignoredParts, dismissBanner, shareUrl, autostart } = useUrlState('wordlist', urlStateInput, (parsed) => { if (onTabChange && parsed.state.tab !== activeTab) onTabChange(parsed.state.tab); if (parsed.state.sort) setSortParam(parsed.state.sort) })
  const getAutoSaveToggle = useCallback((): boolean => autoSaveRef.current, [autoSaveRef])
  const terminateWorkersNow = useCallback((): void => {
    wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
    for (const w of workersRef.current) w.terminate()
    workersRef.current = []
  }, [])
  useEffect(() => {
    autoSaveRef.current = autoSave; prefixRef.current = labelPrefix; batchIdRef.current = activeBatchId; isLogPausedRef.current = isLogPaused
    chainFamilyRef.current = chainFamily; chainSlugRef.current = chainSlug; addressTypeRef.current = addressType; stopOnMatchRef.current = stopOnMatch; targetSetRef.current = new Set(selectedTargets.map((a) => a.toLowerCase()))
  }, [autoSave, autoSaveRef, labelPrefix, activeBatchId, chainFamily, chainSlug, addressType, isLogPaused, stopOnMatch, selectedTargets])
  useEffect(() => {
    const onUnload = (): void => { ringBufferRef.current = []; terminateWorkersNow() }
    window.addEventListener('pagehide', onUnload); window.addEventListener('beforeunload', onUnload)
    return () => { window.removeEventListener('pagehide', onUnload); window.removeEventListener('beforeunload', onUnload); ringBufferRef.current = []; terminateWorkersNow() }
  }, [terminateWorkersNow])

  const recordAckIndices = useCallback((indices: number[]): void => {
    if (indices.length === 0) return
    for (const idx of indices) ackedIndicesRef.current.add(idx)
    const nextSaved = ackedIndicesRef.current.size; setAckSavedCount(nextSaved); syncAckSavedCount(runIdRef.current, nextSaved)
  }, [syncAckSavedCount])

  const finishRun = useCallback((genCount: number, validCount: number, elapsed: number, reason: string): void => {
    void flushCheckpointsNow()
    recordFinishedRun({
      runId: runIdRef.current, genCount, validCount, elapsed, stopReason: reason, runMode, secretType: orderingMode !== 'random' ? 'seed' : secretType,
      chainFamily: chainFamilyRef.current, ...(chainSlugRef.current ? { chainSlug: chainSlugRef.current } : {}), addressType: addressTypeRef.current, labelPrefix: prefixRef.current, recordHistory,
    }, ackedIndicesRef.current.size)
  }, [flushCheckpointsNow, recordFinishedRun, runMode, orderingMode, secretType, recordHistory])

  const poolAnalysis = useMemo(() => analyzeCustomWordPool(poolText), [poolText])
  const isFixedLastActive = fixedLastWord.enabled && orderingMode === 'random' && secretType === 'seed' && sourceMode === 'full-bip39' && isValidBip39EnglishWord(fixedLastWord.word)
  const effectiveEntropyBits = useMemo(() => orderingMode !== 'random' ? (wordCount === 24 ? 256 : 128) : secretType === 'private-key' ? RAW_PRIVATE_KEY_ENTROPY_BITS : sourceMode === 'full-bip39' ? (isFixedLastActive ? computeFixedLastWordEntropyBits(wordCount) : wordCount === 24 ? 256 : 128) : computeCustomPoolEntropyBits(poolAnalysis.distinctValidWords.length, wordCount, allowRepeats), [orderingMode, secretType, sourceMode, isFixedLastActive, wordCount, poolAnalysis.distinctValidWords.length, allowRepeats])
  const canStart = orderingMode !== 'random' || secretType === 'private-key' || sourceMode === 'full-bip39' || (poolAnalysis.distinctValidWords.length >= (allowRepeats ? 12 : Math.max(12, wordCount)) && poolAnalysis.unknownWords.length === 0)
  const handleStart = (onlyWorkerId?: number): void => {
    if (status === 'Running' || workersRef.current.length > 0 || !canStart) return
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
    bufferCapRef.current = readRollingBufferCap()
    const nextBatchId = createBatchId(), nextRunId = `wl-run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    autoSaveRef.current = autoSave; batchIdRef.current = nextBatchId; runIdRef.current = nextRunId; setActiveBatchId(nextBatchId); setActiveRunId(nextRunId)
    autoSaveQueueRef.current.resetRun(); lowSpecCountRef.current = 0; lowSpecConfirmedRef.current = false; ackedIndicesRef.current = new Set(); workerStatsRef.current = new Map(); globalItemIdxRef.current = 0
    setResults([]); setDroppedCount(0); setMemoryGuardAlert(null); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setAttemptsPerValid(0); setAckSavedCount(0); setElapsedMs(0); setSpeedPerSec(0); setAutoSaveCapped(false); setLowSpecialnessModalOpen(false); setLowSpecialnessCount(0); setBulkProgress(null)
    pinnedIndicesRef.current = new Set(); ringBufferRef.current = []; setLogLines([]); setStatus('Running'); terminateWorkersNow()
    void acquireWakeLock().then((rel) => { wakeLockReleaseRef.current = rel })

    const runAssignments = orderingMode !== 'random' ? prepareRunShards(onlyWorkerId) : [{ spec: null, initialVisitIndex: '0' }]
    const totalClampedQty = Math.min(1000, Math.max(1, targetQuantity)), workerCountActive = runAssignments.length
    let completedWorkers = 0

    runAssignments.forEach((assign, idx) => {
      const worker = new Worker(new URL('@/lib/batch-generator-worker.ts', import.meta.url), { type: 'module' })
      workersRef.current.push(worker)
      const wKey = assign.spec ? assign.spec.workerId : idx
      workerStatsRef.current.set(wKey, { count: 0, attempts: 0 })
      const workerQty = Math.max(1, Math.floor(totalClampedQty / workerCountActive) + (idx < totalClampedQty % workerCountActive ? 1 : 0))

      worker.onmessage = (e: MessageEvent<BatchGeneratorEvent>): void => {
        const ev = e.data
        if (ev.type === 'sample' || ev.type === 'progress' || ev.type === 'completed') {
          const curCount = ev.type === 'sample' ? ev.valid : ev.count, curAtt = ev.type === 'sample' ? ev.generated : ev.totalAttempts
          workerStatsRef.current.set(wKey, { count: curCount, attempts: curAtt })
          if (ev.shardId) recordWorkerShardTick({ shardId: ev.shardId, workerId: ev.workerId, visitIndex: ev.visitIndex, cursor: ev.cursor, phase: ev.phase, totalAttempts: curAtt })
        }
        let sumCount = 0, sumAtt = 0
        for (const st of workerStatsRef.current.values()) { sumCount += st.count; sumAtt += st.attempts }

        if (ev.type === 'sample') {
          setTotalAttempts(sumAtt); setLiveCount(sumCount); setElapsedMs(ev.elapsedMs); setSpeedPerSec(ev.elapsedMs > 0 ? Math.round(((sumCount > 0 ? sumCount : sumAtt) / ev.elapsedMs) * 1000) : ev.speedPerSec)
          if (!isLogPausedRef.current) {
            logSeqRef.current += 1
            ringBufferRef.current = [{ id: logSeqRef.current, timeText: new Date(ev.timeIso).toLocaleTimeString([], { hour12: false }), index: sumCount || ev.index, derivedAddress: ev.derivedAddress, checksumStatus: ev.checksumStatus, ...(ev.seedPhrase ? { seedPhrase: ev.seedPhrase } : {}) }, ...ringBufferRef.current].slice(0, MAX_LOG_LINES)
            if (rafIdRef.current === null) rafIdRef.current = requestAnimationFrame((ts) => { rafIdRef.current = null; if (ts - lastLogFlushMsRef.current >= LOG_RENDER_INTERVAL_MS) { lastLogFlushMsRef.current = ts; setLogLines([...ringBufferRef.current]) } })
          }
        } else if (ev.type === 'progress') {
          setLiveCount(sumCount); setTotalAttempts(sumAtt); setAttemptsPerValid(sumCount > 0 ? Number((sumAtt / sumCount).toFixed(2)) : sumAtt); setElapsedMs(ev.elapsedMs); setSpeedPerSec(ev.elapsedMs > 0 ? Math.round(((sumCount > 0 ? sumCount : sumAtt) / ev.elapsedMs) * 1000) : 0)
          const cap = bufferCapRef.current, guardMb = computeMemoryGuardThresholdMb(cap), heapMb = readCurrentHeapUsageMb()
          if (heapMb !== null && heapMb >= guardMb) { setMemoryGuardAlert(`Memory guard (${heapMb} MB >= ${guardMb} MB). Stopped.`); finishRun(sumAtt, sumCount, ev.elapsedMs, 'memory_guard'); terminateWorkersNow(); setStatus('Stopped'); return }
          const reindexed = ev.items.map((item) => { globalItemIdxRef.current += 1; return { ...item, index: globalItemIdxRef.current } })
          if (processBatchProgressItems({ items: reindexed, getAutoSaveToggle, targetSet: targetSetRef.current, soundAlert, playTone: playMatchAlertTone, stopOnMatch: stopOnMatchRef.current, bufferCap: cap, pinnedIndices: pinnedIndicesRef.current, chainFamily: chainFamilyRef.current, chainSlug: chainSlugRef.current, addressType: addressTypeRef.current, labelPrefix: prefixRef.current, batchId: batchIdRef.current, runId: runIdRef.current, lowSpecCountRef, lowSpecConfirmedRef, autoSaveQueue: autoSaveQueueRef.current, onNewMatches: (m) => setMatchedItems((p) => [...p, ...m]), onUpdateResults: setResults, onIncrementDropped: (d) => setDroppedCount((c) => c + d), onSpecialnessPause: (cnt) => { setAutoSaveCapped(true); setLowSpecialnessCount(cnt); setLowSpecialnessModalOpen(true) }, onSaveProgress: setBulkProgress, onItemsSaved: recordAckIndices })) {
            const reason = lowSpecCountRef.current > readStorageManagementConfig().autoSaveLowSpecialnessLimit && !lowSpecConfirmedRef.current ? 'low_specialness_cap' : 'target_match'
            finishRun(sumAtt, sumCount, ev.elapsedMs, reason); terminateWorkersNow(); setStatus('Stopped')
          }
        } else if (ev.type === 'completed' || ev.type === 'error') {
          completedWorkers += 1
          if (completedWorkers >= workerCountActive || ev.type === 'error') {
            if (ev.type === 'completed') { setLiveCount(sumCount); setTotalAttempts(sumAtt); setAttemptsPerValid(sumCount > 0 ? Number((sumAtt / sumCount).toFixed(2)) : sumAtt); setElapsedMs(ev.elapsedMs); setSpeedPerSec(ev.elapsedMs > 0 ? Math.round(((sumCount > 0 ? sumCount : sumAtt) / ev.elapsedMs) * 1000) : 0); finishRun(sumAtt, sumCount, ev.elapsedMs, ev.reason) }
            else finishRun(sumAtt, sumCount, elapsedMs, 'error')
            setStatus(ev.type === 'error' || ev.reason === 'stopped' ? 'Stopped' : 'Done'); terminateWorkersNow()
          }
        }
      }
      worker.postMessage({
        type: 'start', chainFamily, ...(chainSlug ? { chainSlug } : {}), addressType, secretType: orderingMode !== 'random' ? 'seed' : secretType, wordCount, runMode,
        targetQuantity: workerQty, targetDurationSeconds: Math.min(60, Math.max(1, targetDuration)), throttle, sourceMode,
        customPool: poolAnalysis.distinctValidWords, allowRepeats, targetAddresses: selectedTargets, includeSeedsInSample: true,
        ...(isFixedLastActive ? { fixedLastWord: fixedLastWord.word } : {}),
        orderingMode, ...(assign.spec ? { workerId: assign.spec.workerId, workerCount: assign.spec.workerCount, dateKey: assign.spec.dateKey, initialVisitIndex: assign.initialVisitIndex } : {}),
      } satisfies BatchGeneratorCommand)
    })
  }
  return (
    <div className="space-y-6">
      <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-3.5 sm:p-5 space-y-4">
        <StorageLimitBanner />
        <LowSpecialnessAutoSavePauseModal open={lowSpecialnessModalOpen} lowSpecialnessCount={lowSpecialnessCount} thresholdCount={readStorageManagementConfig().autoSaveLowSpecialnessLimit} specialnessCutoff={readStorageManagementConfig().cleanupSpecialnessThreshold} onContinueAutoSave={() => { lowSpecConfirmedRef.current = true; setLowSpecialnessModalOpen(false); setAutoSaveCapped(false) }} onDisableAutoSave={() => { handleSetAutoSave(false); setLowSpecialnessModalOpen(false) }} />
        <LoadedFromLinkBanner visible={loadedFromLink} appliedParts={appliedParts} ignoredParts={ignoredParts} onDismiss={dismissBanner} />
        <AutostartCountdownBanner isAutostartRequested={autostart.requested} delaySeconds={autostart.delaySeconds} isAllowed={autostart.allowed} isRunning={status === 'Running'} onStartNow={() => handleStart()} onCancel={autostart.cancel} />
        <WordlistGenerateHeader status={status} autoSave={autoSave} onToggleAutoSave={handleSetAutoSave} shareUrl={shareUrl} recordHistory={recordHistory} onToggleRecordHistory={setRecordHistory} ackSavedCount={ackSavedCount} />
        <BulkSaveProgressBar progress={bulkProgress} label="Sheet Queue Sync" />
        <WordlistControlsCard chainTarget={chainTarget} setChainTarget={(ct) => { setChainTargetState(ct); setResults([]); setDroppedCount(0); ackedIndicesRef.current = new Set(); setAckSavedCount(0) }} addressType={addressType} setAddressType={(at) => { setAddressTypeState(at); setResults([]); setDroppedCount(0); ackedIndicesRef.current = new Set(); setAckSavedCount(0) }} orderingMode={orderingMode} setOrderingMode={setOrderingMode} secretType={secretType} setSecretType={setSecretType} effectiveEntropyBits={effectiveEntropyBits} wordCount={wordCount} setWordCount={setWordCount} runMode={runMode} setRunMode={setRunMode} targetQuantity={targetQuantity} setTargetQuantity={setTargetQuantity} targetDuration={targetDuration} setTargetDuration={setTargetDuration} throttle={throttle} setThrottle={setThrottle} labelPrefix={labelPrefix} setLabelPrefix={setLabelPrefix} status={status} canStart={canStart} onStart={() => handleStart()} onStop={() => { finishRun(totalAttempts, liveCount, elapsedMs, 'user_stop'); terminateWorkersNow(); setStatus('Stopped') }} />
        <WordlistFixedLastWordControl setting={fixedLastWord} onChange={setFixedLastWord} onSwitchToRandomSeed={() => { setOrderingMode('random'); setSecretType('seed'); setSourceMode('full-bip39') }} wordCount={wordCount} orderingMode={orderingMode} secretType={secretType} sourceMode={sourceMode} disabled={status === 'Running'} />
        <WordlistSequentialBar orderingMode={orderingMode} wordCount={wordCount} isRunning={status === 'Running'} dateKey={dateKey} shardWorkerCount={shardWorkerCount} onChangeShardWorkerCount={setShardWorkerCount} shardSpecs={shardSpecs} shardCheckpoints={shardCheckpoints} progressSource={progressSource} activePhase={activePhase} onContinueAll={() => handleStart()} onRestartAllFromZero={() => { void resetShardsToZero().then(() => handleStart()) }} onContinueShard={(wId) => handleStart(wId)} onRestartShardFromZero={(wId) => { void resetShardsToZero(wId) }} />
        <WordlistStatsStrip status={status} secretType={orderingMode !== 'random' ? 'seed' : secretType} effectiveEntropyBits={effectiveEntropyBits} liveCount={liveCount} attemptsPerValid={attemptsPerValid} totalAttempts={totalAttempts} speedPerSec={speedPerSec} elapsedMs={elapsedMs} resultsCount={results.length} ackSavedCount={ackSavedCount} isSavingToSheet={isSavingToSheet} onSaveAllToSheet={() => { if (!isSavingToSheet) { setIsSavingToSheet(true); void saveUnsavedWordlistResults({ results, ackedIndices: ackedIndicesRef.current, chainFamily, chainSlug, addressType, labelPrefix, batchId: activeBatchId, runId: activeRunId, onBulkProgress: setBulkProgress, onUpdateResults: setResults, onItemsSaved: recordAckIndices }).finally(() => setIsSavingToSheet(false)) } }} isContinuousOrDropped={runMode === 'until-stopped' || droppedCount > 0} droppedCount={droppedCount} autoSaveCapped={autoSaveCapped} memoryGuardAlert={memoryGuardAlert} />
        <BatchTargetMatcher selectedAddresses={selectedTargets} onChangeSelectedAddresses={setSelectedTargets} stopOnMatch={stopOnMatch} onChangeStopOnMatch={setStopOnMatch} soundAlert={soundAlert} onChangeSoundAlert={setSoundAlert} matchedItems={matchedItems} onDismissMatches={() => setMatchedItems([])} disabled={status === 'Running'} />
        {orderingMode === 'random' && secretType === 'seed' && <CustomPoolPanel sourceMode={sourceMode} onChangeSourceMode={setSourceMode} poolText={poolText} onChangePoolText={setPoolText} allowRepeats={allowRepeats} onChangeAllowRepeats={setAllowRepeats} wordCount={wordCount} analysis={poolAnalysis} effectiveEntropyBits={effectiveEntropyBits} attemptsPerValid={attemptsPerValid} disabled={status === 'Running'} />}
        <BatchActivityLog status={status} lines={logLines} isLogPaused={isLogPaused} showSeeds={showSeeds} onToggleShowSeeds={() => { const n = !showSeeds; setShowSeeds(n); writeStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, n) }} onHideNow={() => { setShowSeeds(false); writeStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, false) }} onTogglePauseLog={() => setIsLogPaused((p) => !p)} onClearLog={() => { ringBufferRef.current = []; setLogLines([]) }} />
        <BatchGeneratorResults items={results} chainFamily={chainFamily} chainSlug={chainSlug} addressType={addressType} totalGeneratedCount={liveCount} isGeneratorRunning={status === 'Running'} labelPrefix={labelPrefix} batchId={activeBatchId} runId={activeRunId} sortParam={sortParam} onSortParamChange={setSortParam} onPinnedIndicesChange={(p) => { pinnedIndicesRef.current = p }} onItemsSaved={recordAckIndices} onDeleteItem={(idx) => setResults((prev) => prev.filter((r) => r.index !== idx))} onClear={() => { pinnedIndicesRef.current = new Set(); ackedIndicesRef.current = new Set(); setResults([]); setDroppedCount(0); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setAckSavedCount(0); setElapsedMs(0); setBulkProgress(null); setStatus('Idle') }} />
      </section>
      <VanityHistoryTab title="Wordlist & Sheet Run History" history={mergedHistory} defaultSourceFilter="wordlist" sheetRefreshKey={sheetRefreshKey} onDeleteEntry={handleDeleteEntry} onClearHistory={handleClearHistory} />
    </div>
  )
}

// components/vault/batch-generator-section.tsx — Web Worker offline batch generator with query autostart, Wake Lock, 50-cap auto-save, and rolling buffer
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AutostartCountdownBanner } from '@/components/vault/autostart-countdown-banner'
import { BatchActivityLog, type BatchActivityLogLine } from '@/components/vault/batch-activity-log'
import { BatchGeneratorControls, type BatchGeneratorStatus } from '@/components/vault/batch-generator-controls'
import { BatchGeneratorResults } from '@/components/vault/batch-generator-results'
import { BatchHeaderBar } from '@/components/vault/batch-header-bar'
import { BatchTargetMatcher, playMatchAlertTone } from '@/components/vault/batch-target-matcher'
import { CustomPoolPanel } from '@/components/vault/custom-pool-panel'
import { acquireWakeLock, AutoSaveQueueManager, parseWordlistQueryParams, readAllowLinkAutostart, readStoredPref, WORDLIST_AUTO_SAVE_KEY, writeStoredPref, type MatchSyncStatus } from '@/lib/autostart-manager'
import { retainRollingBufferWithPinned } from '@/lib/batch-export'
import type { BatchGeneratorCommand, BatchGeneratorEvent, BatchRunMode, BatchSecretType, BatchThrottle, GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { BITCOIN_DEFAULT_PATHS, isValidWif, type BitcoinAddressType } from '@/lib/btc'
import { saveWalletsChunkedBulk, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import { analyzeCustomWordPool, computeCustomPoolEntropyBits, type WordPoolSourceMode } from '@/lib/custom-pool'
import { RAW_PRIVATE_KEY_ENTROPY_BITS } from '@/lib/secp256k1-key'
import { readStoredBooleanPref, WORDLIST_SHOW_SEEDS_STORAGE_KEY, writeStoredBooleanPref } from '@/lib/wordlist-ticker'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { useWalletStore } from '@/store/wallets'
import type { ChainFamily, MnemonicWordCount } from '@/types/wallet'

const MAX_LOG_LINES = 50, LOG_RENDER_INTERVAL_MS = 200, ROLLING_BUFFER_CAP = 1000, HEAP_LIMIT_BYTES = 300 * 1024 * 1024
export const WORDLIST_RUNS_STORAGE_KEY = 'ledgerly.wordlist.runs.v1'

export interface WordlistBatchRunSummary {
  id: string
  timestamp: string
  runMode: BatchRunMode
  secretType: BatchSecretType
  chainFamily?: ChainFamily
  addressType?: BitcoinAddressType
  generated: number
  valid: number
  elapsedMs: number
  labelPrefix: string
}

export const BatchGeneratorSection = (): React.ReactElement => {
  const initQuery = typeof window !== 'undefined' ? parseWordlistQueryParams(new URLSearchParams(window.location.search)) : null
  const [chainFamily, setChainFamilyState] = useState<ChainFamily>('evm'), [addressType, setAddressTypeState] = useState<BitcoinAddressType>('p2wpkh')
  const [secretType, setSecretType] = useState<BatchSecretType>(() => initQuery?.secretType ?? 'seed')
  const [wordCount, setWordCount] = useState<MnemonicWordCount>(() => initQuery?.wordCount ?? 12)
  const [runMode, setRunMode] = useState<BatchRunMode>(() => initQuery?.runMode ?? 'quantity')
  const [targetQuantity, setTargetQuantity] = useState<number>(() => initQuery?.targetQuantity ?? 50)
  const [targetDuration, setTargetDuration] = useState<number>(() => initQuery?.targetDuration ?? 10)
  const [throttle, setThrottle] = useState<BatchThrottle>('Medium')
  const [autoSave, setAutoSave] = useState<boolean>(() => {
    if (initQuery?.save && readAllowLinkAutostart()) { writeStoredPref(WORDLIST_AUTO_SAVE_KEY, true); return true }
    return readStoredPref(WORDLIST_AUTO_SAVE_KEY, false)
  })
  const [labelPrefix, setLabelPrefix] = useState<string>(() => initQuery?.labelPrefix ?? 'Batch-Wallet-')
  const [activeBatchId, setActiveBatchId] = useState<string>(() => createBatchId()), [sourceMode, setSourceMode] = useState<WordPoolSourceMode>('full-bip39'), [allowRepeats, setAllowRepeats] = useState<boolean>(true)
  const [poolText, setPoolText] = useState<string>('abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid')
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]), [stopOnMatch, setStopOnMatch] = useState<boolean>(true), [soundAlert, setSoundAlert] = useState<boolean>(true)
  const [matchedItems, setMatchedItems] = useState<GeneratedWalletResult[]>([]), [status, setStatus] = useState<BatchGeneratorStatus>('Idle')
  const [liveCount, setLiveCount] = useState<number>(0), [totalAttempts, setTotalAttempts] = useState<number>(0), [attemptsPerValid, setAttemptsPerValid] = useState<number>(0)
  const [savedCount, setSavedCount] = useState<number>(0), [elapsedMs, setElapsedMs] = useState<number>(0), [speedPerSec, setSpeedPerSec] = useState<number>(0)
  const [results, setResults] = useState<GeneratedWalletResult[]>([]), [droppedCount, setDroppedCount] = useState<number>(0), [memoryGuardAlert, setMemoryGuardAlert] = useState<string | null>(null)
  const [logLines, setLogLines] = useState<BatchActivityLogLine[]>([]), [isLogPaused, setIsLogPaused] = useState<boolean>(false), [showSeeds, setShowSeeds] = useState<boolean>(() => readStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, true))
  const [autostartQuery, setAutostartQuery] = useState<{ requested: boolean; delay: number; allowed: boolean }>(() => ({ requested: initQuery?.autostart ?? false, delay: initQuery?.delay ?? 30, allowed: readAllowLinkAutostart() }))
  const [autoSaveCapped, setAutoSaveCapped] = useState<boolean>(false)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)

  const workerRef = useRef<Worker | null>(null), autoSaveRef = useRef<boolean>(autoSave), prefixRef = useRef<string>(labelPrefix), batchIdRef = useRef<string>(activeBatchId)
  const chainFamilyRef = useRef<ChainFamily>(chainFamily), addressTypeRef = useRef<BitcoinAddressType>(addressType), isLogPausedRef = useRef<boolean>(isLogPaused), stopOnMatchRef = useRef<boolean>(stopOnMatch)
  const targetSetRef = useRef<Set<string>>(new Set()), pinnedIndicesRef = useRef<ReadonlySet<number>>(new Set()), ringBufferRef = useRef<BatchActivityLogLine[]>([])
  const logSeqRef = useRef<number>(0), rafIdRef = useRef<number | null>(null), lastLogFlushMsRef = useRef<number>(0), autoSaveQueueRef = useRef<AutoSaveQueueManager>(new AutoSaveQueueManager())
  const wakeLockReleaseRef = useRef<(() => void) | null>(null)

  const handleSetAutoSave = (val: boolean): void => { setAutoSave(val); writeStoredPref(WORDLIST_AUTO_SAVE_KEY, val) }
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

  const handleStart = (): void => {
    if (status === 'Running' || !canStart) return
    const nextBatchId = createBatchId(); batchIdRef.current = nextBatchId; setActiveBatchId(nextBatchId); autoSaveQueueRef.current.resetRun()
    setResults([]); setDroppedCount(0); setMemoryGuardAlert(null); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setAttemptsPerValid(0); setSavedCount(0); setElapsedMs(0); setSpeedPerSec(0); setAutoSaveCapped(false); setBulkProgress(null)
    pinnedIndicesRef.current = new Set(); ringBufferRef.current = []; setLogLines([]); setStatus('Running'); terminateWorkerNow()
    void acquireWakeLock().then((rel) => { wakeLockReleaseRef.current = rel })
    const worker = new Worker(new URL('@/lib/batch-generator-worker.ts', import.meta.url), { type: 'module' }); workerRef.current = worker

    worker.onmessage = (e: MessageEvent<BatchGeneratorEvent>): void => {
      if (typeof performance !== 'undefined') {
        const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory
        if (mem?.usedJSHeapSize && mem.usedJSHeapSize > HEAP_LIMIT_BYTES) { terminateWorkerNow(); setStatus('Stopped'); setMemoryGuardAlert('Memory guard paused generation: heap exceeded 300MB'); return }
      }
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
        if (ev.items.length > 0) {
          const tagged = ev.items.map((item) => (item.matchedTarget || targetSetRef.current.has(item.address.toLowerCase()) ? { ...item, matchedTarget: true } : item))
          const newlyMatched = tagged.filter((i) => i.matchedTarget)
          if (newlyMatched.length > 0) { setMatchedItems((p) => [...p, ...newlyMatched]); if (soundAlert) playMatchAlertTone(); if (stopOnMatchRef.current) { terminateWorkerNow(); setStatus('Stopped') } }
          setResults((prev) => { const { retained, evictedCount } = retainRollingBufferWithPinned([...prev, ...tagged], pinnedIndicesRef.current, ROLLING_BUFFER_CAP); if (evictedCount > 0) setDroppedCount((d) => d + evictedCount); return retained })
          if (autoSaveRef.current) {
            const fam = chainFamilyRef.current, addrT = addressTypeRef.current, pfx = prefixRef.current.trim().replace(/[-_\s]+$/, '') || 'Batch-Wallet'
            const toBulkSave: Array<{ item: GeneratedWalletResult; bulkItem: BulkWalletSaveItem }> = []
            for (const item of tagged) {
              if (autoSaveQueueRef.current.isRunCapped()) { setAutoSaveCapped(true); break }
              const addrLower = item.address.toLowerCase()
              if (!autoSaveQueueRef.current.isAddressSeen(addrLower)) {
                autoSaveQueueRef.current.markSeen(addrLower)
                const isKey = item.secretType === 'private-key', wId = `wlt-${Date.now()}-${item.index}`
                const label = formatCanonicalWalletLabel(pfx, batchIdRef.current, item.index)
                const dPath = item.derivationPath ?? (fam === 'bitcoin' ? (isKey ? `wif/${addrT}` : BITCOIN_DEFAULT_PATHS[addrT].replace('{index}', '0')) : fam === 'solana' ? 'key/ed25519' : fam === 'tron' ? 'key/tron-secp256k1' : 'key/secp256k1')
                toBulkSave.push({
                  item,
                  bulkItem: {
                    id: wId, label, chain: fam === 'evm' ? 'ethereum' : fam, family: fam, address: item.address, batchId: batchIdRef.current, tracked: false,
                    type: isKey ? 'key' : 'seed', secretType: isKey ? (fam === 'bitcoin' && isValidWif(item.phrase) ? 'wif' : 'key') : 'seed', secret: item.phrase,
                    ...(fam === 'bitcoin' ? { addressType: addrT } : {}), derivationPath: dPath,
                  },
                })
              }
            }
            if (toBulkSave.length > 0) {
              void (async () => {
                for (const entry of toBulkSave) {
                  const isKey = entry.item.secretType === 'private-key'
                  await useWalletStore.getState().addWallet({
                    id: entry.bulkItem.id, label: entry.bulkItem.label, labelPrefix: pfx, batchId: batchIdRef.current, index: entry.item.index, batchTag: pfx,
                    chain: entry.bulkItem.chain, chainFamily: fam, ...(fam === 'bitcoin' ? { addressType: addrT } : {}), address: entry.item.address,
                    derivationPath: entry.bulkItem.derivationPath, type: isKey ? 'key' : 'seed',
                    ...(isKey ? (fam === 'bitcoin' ? { wif: entry.item.phrase } : { privateKey: entry.item.phrase }) : { seedPhrase: entry.item.phrase }),
                    isAutoSave: true, autoSaveEnabled: true, skipRemoteSync: true,
                  }).catch(() => {})
                }
                setSavedCount((c) => c + toBulkSave.length)
                const prog = await saveWalletsChunkedBulk(toBulkSave.map((x) => x.bulkItem), setBulkProgress)
                const statusVal: MatchSyncStatus = prog.failed === 0 ? 'Saved' : 'Pending'
                const idxSet = new Set(toBulkSave.map((x) => x.item.index))
                setResults((prev) => prev.map((r) => idxSet.has(r.index) ? { ...r, syncStatus: statusVal } : r))
              })()
            }
          }
        }
      } else if (ev.type === 'completed' || ev.type === 'error') {
        if (ev.type === 'completed') {
          setLiveCount(ev.count); setTotalAttempts(ev.totalAttempts); setAttemptsPerValid(ev.attemptsPerValid); setElapsedMs(ev.elapsedMs)
          setSpeedPerSec(ev.elapsedMs > 0 ? Math.round(((ev.count > 0 ? ev.count : ev.totalAttempts) / ev.elapsedMs) * 1000) : 0)
        }
        setStatus(ev.type === 'error' || ev.reason === 'stopped' ? 'Stopped' : 'Done'); terminateWorkerNow()
      }
    }
    worker.postMessage({ type: 'start', chainFamily, addressType, secretType, wordCount, runMode, targetQuantity: Math.min(1000, Math.max(1, targetQuantity)), targetDurationSeconds: Math.min(60, Math.max(1, targetDuration)), throttle, sourceMode, customPool: poolAnalysis.distinctValidWords, allowRepeats, targetAddresses: selectedTargets, includeSeedsInSample: true } satisfies BatchGeneratorCommand)
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
      <AutostartCountdownBanner isAutostartRequested={autostartQuery.requested} delaySeconds={autostartQuery.delay} isAllowed={autostartQuery.allowed} isRunning={status === 'Running'} onStartNow={handleStart} onCancel={() => setAutostartQuery((p) => ({ ...p, requested: false }))} />
      <BatchHeaderBar status={status} chainFamily={chainFamily} addressType={addressType} secretType={secretType} speedPerSec={speedPerSec} effectiveEntropyBits={effectiveEntropyBits} liveCount={liveCount} attemptsPerValid={attemptsPerValid} totalAttempts={totalAttempts} savedCount={savedCount} elapsedMs={elapsedMs} isContinuousOrDropped={runMode === 'until-stopped' || droppedCount > 0} bufferLength={results.length} droppedCount={droppedCount} memoryGuardAlert={memoryGuardAlert} autoSaveCapped={autoSaveCapped} />
      <BulkSaveProgressBar progress={bulkProgress} label="Auto-Save Bulk Sync" />
      <BatchTargetMatcher selectedAddresses={selectedTargets} onChangeSelectedAddresses={setSelectedTargets} stopOnMatch={stopOnMatch} onChangeStopOnMatch={setStopOnMatch} soundAlert={soundAlert} onChangeSoundAlert={setSoundAlert} matchedItems={matchedItems} onDismissMatches={() => setMatchedItems([])} disabled={status === 'Running'} />
      {secretType === 'seed' && <CustomPoolPanel sourceMode={sourceMode} onChangeSourceMode={setSourceMode} poolText={poolText} onChangePoolText={setPoolText} allowRepeats={allowRepeats} onChangeAllowRepeats={setAllowRepeats} wordCount={wordCount} analysis={poolAnalysis} effectiveEntropyBits={effectiveEntropyBits} attemptsPerValid={attemptsPerValid} disabled={status === 'Running'} />}
      <BatchGeneratorControls chainFamily={chainFamily} setChainFamily={(cf) => { setChainFamilyState(cf); setResults([]); setDroppedCount(0) }} addressType={addressType} setAddressType={(at) => { setAddressTypeState(at); setResults([]); setDroppedCount(0) }} secretType={secretType} setSecretType={setSecretType} effectiveEntropyBits={effectiveEntropyBits} wordCount={wordCount} setWordCount={setWordCount} runMode={runMode} setRunMode={setRunMode} targetQuantity={targetQuantity} setTargetQuantity={setTargetQuantity} targetDuration={targetDuration} setTargetDuration={setTargetDuration} throttle={throttle} setThrottle={setThrottle} autoSave={autoSave} setAutoSave={handleSetAutoSave} labelPrefix={labelPrefix} setLabelPrefix={setLabelPrefix} status={status} canStart={canStart} onStart={handleStart} onStop={() => { terminateWorkerNow(); setStatus('Stopped') }} />
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400"><span>Batch Progress ({status})</span><span>{runMode === 'until-stopped' && status === 'Running' ? 'Continuous' : `${runMode === 'quantity' ? Math.min(100, Math.round((liveCount / Math.max(1, targetQuantity)) * 100)) : Math.min(100, Math.round((elapsedMs / Math.max(1000, targetDuration * 1000)) * 100))}%`}</span></div>
        <div className="w-full h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden"><div className={`h-full transition-all duration-150 ${status === 'Done' ? 'bg-emerald-400' : status === 'Stopped' ? 'bg-amber-400' : 'bg-sky-400'}`} style={{ width: `${runMode === 'quantity' ? Math.min(100, Math.round((liveCount / Math.max(1, targetQuantity)) * 100)) : Math.min(100, Math.round((elapsedMs / Math.max(1000, targetDuration * 1000)) * 100))}%` }} /></div>
      </div>
      <BatchActivityLog status={status} lines={logLines} generatedCount={totalAttempts} validCount={liveCount} speedPerSec={speedPerSec} elapsedMs={elapsedMs} isLogPaused={isLogPaused} showSeeds={showSeeds} onToggleShowSeeds={() => { const n = !showSeeds; setShowSeeds(n); writeStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, n) }} onHideNow={() => { setShowSeeds(false); writeStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, false) }} onTogglePauseLog={() => setIsLogPaused((p) => !p)} onClearLog={() => { ringBufferRef.current = []; setLogLines([]) }} />
      <BatchGeneratorResults items={results} chainFamily={chainFamily} addressType={addressType} totalGeneratedCount={liveCount} isGeneratorRunning={status === 'Running'} labelPrefix={labelPrefix} batchId={activeBatchId} onPinnedIndicesChange={(p) => { pinnedIndicesRef.current = p }} onDeleteItem={(idx) => setResults((prev) => prev.filter((r) => r.index !== idx))} onClear={() => { pinnedIndicesRef.current = new Set(); setResults([]); setDroppedCount(0); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setSavedCount(0); setElapsedMs(0); setBulkProgress(null); setStatus('Idle') }} />
    </section>
  )
}

// components/vault/batch-generator-section.tsx — Web Worker offline batch generator (EVM & Bitcoin, single-format batches, 1000 rolling buffer & 300 MB heap guard)
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Info } from 'lucide-react'
import { BatchActivityLog, type BatchActivityLogLine } from '@/components/vault/batch-activity-log'
import { BatchGeneratorControls, type BatchGeneratorStatus } from '@/components/vault/batch-generator-controls'
import { BatchGeneratorResults } from '@/components/vault/batch-generator-results'
import { BatchTargetMatcher, playMatchAlertTone } from '@/components/vault/batch-target-matcher'
import { CustomPoolPanel } from '@/components/vault/custom-pool-panel'
import { retainRollingBufferWithPinned } from '@/lib/batch-export'
import type { BatchGeneratorCommand, BatchGeneratorEvent, BatchRunMode, BatchSecretType, BatchThrottle, GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { BITCOIN_DEFAULT_PATHS, type BitcoinAddressType } from '@/lib/btc'
import { analyzeCustomWordPool, computeCustomPoolEntropyBits, type WordPoolSourceMode } from '@/lib/custom-pool'
import { RAW_PRIVATE_KEY_ENTROPY_BITS } from '@/lib/secp256k1-key'
import { useWalletStore } from '@/store/wallets'
import type { ChainFamily, MnemonicWordCount } from '@/types/wallet'

const MAX_LOG_LINES = 50, LOG_RENDER_INTERVAL_MS = 200, SHOW_SEEDS_TIMEOUT_SEC = 60, ROLLING_BUFFER_CAP = 1000, HEAP_LIMIT_BYTES = 300 * 1024 * 1024
export const WORDLIST_RUNS_STORAGE_KEY = 'ledgerly.wordlist.runs.v1'

export interface WordlistBatchRunSummary {
  id: string; timestamp: string; runMode: BatchRunMode; secretType: BatchSecretType
  chainFamily?: ChainFamily; addressType?: BitcoinAddressType
  generated: number; valid: number; elapsedMs: number; labelPrefix: string
}

const recordWordlistRunSummary = (entry: WordlistBatchRunSummary): void => {
  if (typeof window === 'undefined') return
  try {
    const raw = window.localStorage.getItem(WORDLIST_RUNS_STORAGE_KEY), prev = raw ? (JSON.parse(raw) as WordlistBatchRunSummary[]) : []
    window.localStorage.setItem(WORDLIST_RUNS_STORAGE_KEY, JSON.stringify([entry, ...(Array.isArray(prev) ? prev : [])].slice(0, 10)))
  } catch {}
}

const getUsedHeapBytes = (): number => {
  if (typeof performance === 'undefined') return 0
  const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory
  return typeof mem?.usedJSHeapSize === 'number' ? mem.usedJSHeapSize : 0
}

const STATUS_PILL_STYLES: Record<BatchGeneratorStatus, string> = {
  Idle: 'bg-slate-800/80 text-slate-300 border-slate-700', Running: 'bg-sky-950/80 text-sky-300 border-sky-500/60',
  Done: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60', Stopped: 'bg-amber-950/80 text-amber-300 border-amber-500/60',
}

export const BatchGeneratorSection = (): React.ReactElement => {
  const [chainFamily, setChainFamilyState] = useState<ChainFamily>('evm')
  const [addressType, setAddressTypeState] = useState<BitcoinAddressType>('p2wpkh')
  const [secretType, setSecretType] = useState<BatchSecretType>('seed'), [wordCount, setWordCount] = useState<MnemonicWordCount>(12)
  const [runMode, setRunMode] = useState<BatchRunMode>('quantity'), [targetQuantity, setTargetQuantity] = useState<number>(50), [targetDuration, setTargetDuration] = useState<number>(10)
  const [throttle, setThrottle] = useState<BatchThrottle>('Medium'), [autoSave, setAutoSave] = useState<boolean>(false), [labelPrefix, setLabelPrefix] = useState<string>('Batch-Wallet-')
  const [activeBatchId, setActiveBatchId] = useState<string>(() => createBatchId())
  const [sourceMode, setSourceMode] = useState<WordPoolSourceMode>('full-bip39'), [allowRepeats, setAllowRepeats] = useState<boolean>(true)
  const [poolText, setPoolText] = useState<string>('abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid')
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]), [stopOnMatch, setStopOnMatch] = useState<boolean>(true), [soundAlert, setSoundAlert] = useState<boolean>(true)
  const [matchedItems, setMatchedItems] = useState<GeneratedWalletResult[]>([]), [status, setStatus] = useState<BatchGeneratorStatus>('Idle')
  const [liveCount, setLiveCount] = useState<number>(0), [totalAttempts, setTotalAttempts] = useState<number>(0), [attemptsPerValid, setAttemptsPerValid] = useState<number>(0)
  const [savedCount, setSavedCount] = useState<number>(0), [elapsedMs, setElapsedMs] = useState<number>(0), [speedPerSec, setSpeedPerSec] = useState<number>(0)
  const [results, setResults] = useState<GeneratedWalletResult[]>([]), [droppedCount, setDroppedCount] = useState<number>(0), [memoryGuardAlert, setMemoryGuardAlert] = useState<string | null>(null)
  const [logLines, setLogLines] = useState<BatchActivityLogLine[]>([]), [isLogPaused, setIsLogPaused] = useState<boolean>(false)
  const [showSeeds, setShowSeeds] = useState<boolean>(false), [showSeedsRemainingSec, setShowSeedsRemainingSec] = useState<number>(SHOW_SEEDS_TIMEOUT_SEC)

  const workerRef = useRef<Worker | null>(null), autoSaveRef = useRef<boolean>(autoSave), prefixRef = useRef<string>(labelPrefix), batchIdRef = useRef<string>(activeBatchId)
  const chainFamilyRef = useRef<ChainFamily>(chainFamily), addressTypeRef = useRef<BitcoinAddressType>(addressType)
  const isLogPausedRef = useRef<boolean>(isLogPaused), showSeedsRef = useRef<boolean>(showSeeds), stopOnMatchRef = useRef<boolean>(stopOnMatch), soundAlertRef = useRef<boolean>(soundAlert)
  const targetSetRef = useRef<Set<string>>(new Set()), pinnedIndicesRef = useRef<ReadonlySet<number>>(new Set()), ringBufferRef = useRef<BatchActivityLogLine[]>([])
  const logSeqRef = useRef<number>(0), rafIdRef = useRef<number | null>(null), lastLogFlushMsRef = useRef<number>(0)

  const resetBatchForFormatChange = useCallback((nextFamily: ChainFamily, nextAddrType: BitcoinAddressType): void => {
    const freshBatchId = createBatchId()
    batchIdRef.current = freshBatchId; setActiveBatchId(freshBatchId)
    chainFamilyRef.current = nextFamily; addressTypeRef.current = nextAddrType
    pinnedIndicesRef.current = new Set(); setResults([]); setDroppedCount(0); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setSavedCount(0)
  }, [])

  const handleSetChainFamily = useCallback((cf: ChainFamily): void => {
    if (cf === chainFamily) return
    setChainFamilyState(cf); resetBatchForFormatChange(cf, addressType)
  }, [chainFamily, addressType, resetBatchForFormatChange])

  const handleSetAddressType = useCallback((at: BitcoinAddressType): void => {
    if (at === addressType) return
    setAddressTypeState(at); resetBatchForFormatChange(chainFamily, at)
  }, [addressType, chainFamily, resetBatchForFormatChange])

  const disableShowSeedsAndScrub = useCallback((): void => {
    showSeedsRef.current = false; setShowSeeds(false); setShowSeedsRemainingSec(SHOW_SEEDS_TIMEOUT_SEC)
    workerRef.current?.postMessage({ type: 'set-show-seeds', showSeeds: false } satisfies BatchGeneratorCommand)
    if (ringBufferRef.current.length > 0) {
      ringBufferRef.current = ringBufferRef.current.map(({ seedPhrase: _scrubbed, ...rest }) => rest)
      setLogLines([...ringBufferRef.current])
    }
  }, [])

  const terminateWorkerNow = useCallback((): void => {
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
    workerRef.current?.terminate(); workerRef.current = null
  }, [])

  useEffect(() => {
    autoSaveRef.current = autoSave; prefixRef.current = labelPrefix; batchIdRef.current = activeBatchId; isLogPausedRef.current = isLogPaused
    chainFamilyRef.current = chainFamily; addressTypeRef.current = addressType
    showSeedsRef.current = showSeeds; stopOnMatchRef.current = stopOnMatch; soundAlertRef.current = soundAlert
    targetSetRef.current = new Set(selectedTargets.map((a) => a.toLowerCase()))
  }, [autoSave, labelPrefix, activeBatchId, chainFamily, addressType, isLogPaused, showSeeds, stopOnMatch, soundAlert, selectedTargets])

  useEffect(() => {
    if (!showSeeds) return
    setShowSeedsRemainingSec(SHOW_SEEDS_TIMEOUT_SEC)
    const startedAt = Date.now(), intervalId = window.setInterval(() => {
      const remaining = SHOW_SEEDS_TIMEOUT_SEC - Math.floor((Date.now() - startedAt) / 1000)
      if (remaining <= 0) disableShowSeedsAndScrub(); else setShowSeedsRemainingSec(remaining)
    }, 250)
    return () => window.clearInterval(intervalId)
  }, [showSeeds, disableShowSeedsAndScrub])

  useEffect(() => {
    const onVis = (): void => { if (document.visibilityState === 'hidden') disableShowSeedsAndScrub() }
    const onUnload = (): void => { disableShowSeedsAndScrub(); terminateWorkerNow() }
    document.addEventListener('visibilitychange', onVis); window.addEventListener('pagehide', onUnload); window.addEventListener('beforeunload', onUnload)
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', onUnload); window.addEventListener('beforeunload', onUnload); ringBufferRef.current = []; terminateWorkerNow() }
  }, [disableShowSeedsAndScrub, terminateWorkerNow])

  const handleToggleShowSeeds = (): void => {
    if (showSeedsRef.current) disableShowSeedsAndScrub()
    else { showSeedsRef.current = true; setShowSeeds(true); setShowSeedsRemainingSec(SHOW_SEEDS_TIMEOUT_SEC); workerRef.current?.postMessage({ type: 'set-show-seeds', showSeeds: true } satisfies BatchGeneratorCommand) }
  }

  const scheduleLogFlush = (): void => {
    if (rafIdRef.current !== null) return
    rafIdRef.current = requestAnimationFrame((ts) => {
      rafIdRef.current = null
      if (ts - lastLogFlushMsRef.current >= LOG_RENDER_INTERVAL_MS) { lastLogFlushMsRef.current = ts; setLogLines([...ringBufferRef.current]) }
      else scheduleLogFlush()
    })
  }

  const checkMemoryGuard = useCallback((): boolean => {
    const used = getUsedHeapBytes()
    if (used > HEAP_LIMIT_BYTES) {
      terminateWorkerNow(); disableShowSeedsAndScrub(); setStatus('Stopped')
      setMemoryGuardAlert(`Memory guard paused generation: Page heap (${Math.round(used / (1024 * 1024))} MB) passed 300 MB limit.`)
      return true
    }
    return false
  }, [terminateWorkerNow, disableShowSeedsAndScrub])

  const poolAnalysis = useMemo(() => analyzeCustomWordPool(poolText), [poolText])
  const effectiveEntropyBits = useMemo(() => {
    if (secretType === 'private-key') return RAW_PRIVATE_KEY_ENTROPY_BITS
    return sourceMode === 'full-bip39' ? (wordCount === 24 ? 256 : 128) : computeCustomPoolEntropyBits(poolAnalysis.distinctValidWords.length, wordCount, allowRepeats)
  }, [secretType, sourceMode, wordCount, poolAnalysis.distinctValidWords.length, allowRepeats])

  const minDistinctRequired = allowRepeats ? 12 : Math.max(12, wordCount)
  const canStart = secretType === 'private-key' || sourceMode === 'full-bip39' || (poolAnalysis.distinctValidWords.length >= minDistinctRequired && poolAnalysis.unknownWords.length === 0)
  const progressPercent = useMemo((): number => {
    if (status === 'Done') return 100
    if (status === 'Idle') return 0
    if (runMode === 'until-stopped') return status === 'Running' ? 100 : 0
    return runMode === 'quantity' ? Math.min(100, Math.round((liveCount / Math.max(1, targetQuantity)) * 100)) : Math.min(100, Math.round((elapsedMs / Math.max(1000, targetDuration * 1000)) * 100))
  }, [status, runMode, liveCount, targetQuantity, elapsedMs, targetDuration])

  const handleStart = (): void => {
    if (status === 'Running' || !canStart) return
    const nextBatchId = createBatchId()
    batchIdRef.current = nextBatchId; setActiveBatchId(nextBatchId)
    setResults([]); setDroppedCount(0); setMemoryGuardAlert(null); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setAttemptsPerValid(0); setSavedCount(0); setElapsedMs(0); setSpeedPerSec(0)
    pinnedIndicesRef.current = new Set(); ringBufferRef.current = []; setLogLines([]); setStatus('Running'); terminateWorkerNow()
    const worker = new Worker(new URL('@/lib/batch-generator-worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker

    worker.onmessage = (e: MessageEvent<BatchGeneratorEvent>): void => {
      if (checkMemoryGuard()) return
      const ev = e.data
      if (ev.type === 'sample') {
        setTotalAttempts(ev.generated); setLiveCount(ev.valid); setSpeedPerSec(ev.speedPerSec); setElapsedMs(ev.elapsedMs)
        if (!isLogPausedRef.current) {
          logSeqRef.current += 1
          const nextLine: BatchActivityLogLine = { id: logSeqRef.current, timeText: new Date(ev.timeIso).toLocaleTimeString([], { hour12: false }), index: ev.index, derivedAddress: ev.derivedAddress, checksumStatus: ev.checksumStatus, ...(showSeedsRef.current && ev.seedPhrase ? { seedPhrase: ev.seedPhrase } : {}) }
          ringBufferRef.current = [nextLine, ...ringBufferRef.current].slice(0, MAX_LOG_LINES); scheduleLogFlush()
        }
      } else if (ev.type === 'progress') {
        setLiveCount(ev.count); setTotalAttempts(ev.totalAttempts); setAttemptsPerValid(ev.attemptsPerValid); setElapsedMs(ev.elapsedMs)
        setSpeedPerSec(ev.elapsedMs > 0 ? Math.round((ev.totalAttempts / ev.elapsedMs) * 1000) : 0)
        if (ev.items.length > 0) {
          const taggedItems = ev.items.map((item) => (item.matchedTarget || targetSetRef.current.has(item.address.toLowerCase()) ? { ...item, matchedTarget: true } : item))
          const newlyMatched = taggedItems.filter((item) => item.matchedTarget)
          setResults((prev) => {
            const { retained, evictedCount } = retainRollingBufferWithPinned([...prev, ...taggedItems], pinnedIndicesRef.current, ROLLING_BUFFER_CAP)
            if (evictedCount > 0) setDroppedCount((d) => d + evictedCount)
            return retained
          })
          if (newlyMatched.length > 0) {
            setMatchedItems((prev) => [...prev, ...newlyMatched])
            if (soundAlertRef.current) playMatchAlertTone()
            if (stopOnMatchRef.current) { terminateWorkerNow(); disableShowSeedsAndScrub(); setLogLines([...ringBufferRef.current]); setStatus('Stopped') }
          }
          if (autoSaveRef.current) {
            const add = useWalletStore.getState().addWallet, prefix = prefixRef.current.trim().replace(/[-_\s]+$/, '') || 'Batch-Wallet', runBatchId = batchIdRef.current
            const fam = chainFamilyRef.current, addrT = addressTypeRef.current
            void (async () => {
              for (const item of taggedItems) {
                try {
                  const canonicalLabel = formatCanonicalWalletLabel(prefix, runBatchId, item.index)
                  const isKey = item.secretType === 'private-key'
                  const defaultPath = fam === 'bitcoin' ? (isKey ? `wif/${addrT}` : BITCOIN_DEFAULT_PATHS[addrT].replace('{index}', '0')) : (isKey ? 'key/secp256k1' : "m/44'/60'/0'/0/0")
                  await add({
                    label: canonicalLabel, labelPrefix: prefix, batchId: runBatchId, index: item.index, batchTag: prefix,
                    chain: fam === 'bitcoin' ? 'bitcoin' : 'ethereum', chainFamily: fam, ...(fam === 'bitcoin' ? { addressType: addrT } : {}),
                    address: item.address, derivationPath: item.derivationPath ?? defaultPath, type: isKey ? 'key' : 'seed',
                    ...(isKey ? (fam === 'bitcoin' ? { wif: item.phrase } : { privateKey: item.phrase }) : { seedPhrase: item.phrase }),
                    isAutoSave: true, autoSaveEnabled: autoSaveRef.current,
                  })
                  setSavedCount((c) => c + 1)
                } catch {}
              }
            })()
          }
        }
      } else if (ev.type === 'completed') {
        setLiveCount(ev.count); setTotalAttempts(ev.totalAttempts); setAttemptsPerValid(ev.attemptsPerValid); setElapsedMs(ev.elapsedMs)
        setSpeedPerSec(ev.elapsedMs > 0 ? Math.round((ev.totalAttempts / ev.elapsedMs) * 1000) : 0)
        recordWordlistRunSummary({ id: batchIdRef.current, timestamp: new Date().toISOString(), runMode, secretType, chainFamily: chainFamilyRef.current, ...(chainFamilyRef.current === 'bitcoin' ? { addressType: addressTypeRef.current } : {}), generated: ev.totalAttempts, valid: ev.count, elapsedMs: ev.elapsedMs, labelPrefix: prefixRef.current.trim() || 'Batch-Wallet-' })
        disableShowSeedsAndScrub(); setLogLines([...ringBufferRef.current]); setStatus(ev.reason === 'stopped' ? 'Stopped' : 'Done'); terminateWorkerNow()
      } else if (ev.type === 'error') {
        disableShowSeedsAndScrub(); setStatus('Stopped'); terminateWorkerNow()
      }
    }

    worker.postMessage({ type: 'start', chainFamily, addressType, secretType, wordCount, runMode, targetQuantity: Math.min(1000, Math.max(1, targetQuantity)), targetDurationSeconds: Math.min(60, Math.max(1, targetDuration)), throttle, sourceMode, customPool: poolAnalysis.distinctValidWords, allowRepeats, targetAddresses: selectedTargets, includeSeedsInSample: showSeedsRef.current } satisfies BatchGeneratorCommand)
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">BIP-39 &amp; Private Key Batch Wallet Generator (EVM &amp; Bitcoin)</h2>
          <p className="text-xs text-slate-400 mt-0.5">Generates checksum-verified BIP-39 mnemonics or 256-bit CSPRNG secp256k1 / WIF keys offline (single format per batch, newest 1,000 rolling buffer).</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border ${STATUS_PILL_STYLES[status]}`}>
            <span className={`w-2 h-2 rounded-full ${status === 'Running' ? 'bg-sky-400 animate-pulse' : status === 'Done' ? 'bg-emerald-400' : status === 'Stopped' ? 'bg-amber-400' : 'bg-slate-400'}`} /><span>{status}</span>
          </span>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums bg-slate-950 border border-slate-800 rounded-md px-3 py-1.5">
            <span>Format: <strong className="text-amber-300">{chainFamily === 'bitcoin' ? `BTC (${addressType})` : 'EVM (0x)'}</strong></span><span className="text-slate-700">|</span>
            <span>Entropy: <strong className="text-emerald-400">{effectiveEntropyBits.toFixed(0)} bits</strong></span><span className="text-slate-700">|</span>
            <span>Generated: <strong className="text-sky-400">{liveCount.toLocaleString()}</strong></span><span className="text-slate-700">|</span>
            <span>Attempts/valid: <strong className="text-violet-400">{attemptsPerValid > 0 ? attemptsPerValid.toFixed(1) : '—'}</strong> ({totalAttempts.toLocaleString()})</span><span className="text-slate-700">|</span>
            <span>Saved: <strong className="text-emerald-400">{savedCount}</strong></span><span className="text-slate-700">|</span>
            <span>Elapsed: <strong className="text-amber-400">{(elapsedMs / 1000).toFixed(1)}s</strong></span>
          </div>
        </div>
      </div>

      {(runMode === 'until-stopped' || droppedCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-md border border-sky-500/40 bg-sky-950/25 text-xs text-sky-200">
          <span className="inline-flex items-center gap-2 font-medium"><Info className="w-4 h-4 text-sky-400 shrink-0" /><span>Older results are dropped; Save selected keeps wallets</span></span>
          <span className="font-mono text-[11px] text-sky-300 tabular-nums">Buffer: {results.length}/{ROLLING_BUFFER_CAP}{droppedCount > 0 ? ` · Dropped: ${droppedCount.toLocaleString()}` : ''}</span>
        </div>
      )}

      {memoryGuardAlert && (
        <div role="alert" className="flex items-center gap-2 px-3.5 py-2.5 rounded-md border border-amber-500/50 bg-amber-950/35 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" /><span>{memoryGuardAlert}</span>
        </div>
      )}

      <BatchTargetMatcher selectedAddresses={selectedTargets} onChangeSelectedAddresses={setSelectedTargets} stopOnMatch={stopOnMatch} onChangeStopOnMatch={setStopOnMatch} soundAlert={soundAlert} onChangeSoundAlert={setSoundAlert} matchedItems={matchedItems} onDismissMatches={() => setMatchedItems([])} disabled={status === 'Running'} />
      {secretType === 'seed' && <CustomPoolPanel sourceMode={sourceMode} onChangeSourceMode={setSourceMode} poolText={poolText} onChangePoolText={setPoolText} allowRepeats={allowRepeats} onChangeAllowRepeats={setAllowRepeats} wordCount={wordCount} analysis={poolAnalysis} effectiveEntropyBits={effectiveEntropyBits} attemptsPerValid={attemptsPerValid} disabled={status === 'Running'} />}
      <BatchGeneratorControls chainFamily={chainFamily} setChainFamily={handleSetChainFamily} addressType={addressType} setAddressType={handleSetAddressType} secretType={secretType} setSecretType={setSecretType} effectiveEntropyBits={effectiveEntropyBits} wordCount={wordCount} setWordCount={setWordCount} runMode={runMode} setRunMode={setRunMode} targetQuantity={targetQuantity} setTargetQuantity={setTargetQuantity} targetDuration={targetDuration} setTargetDuration={setTargetDuration} throttle={throttle} setThrottle={setThrottle} autoSave={autoSave} setAutoSave={setAutoSave} labelPrefix={labelPrefix} setLabelPrefix={setLabelPrefix} status={status} canStart={canStart} onStart={handleStart} onStop={() => { terminateWorkerNow(); disableShowSeedsAndScrub(); recordWordlistRunSummary({ id: batchIdRef.current, timestamp: new Date().toISOString(), runMode, secretType, chainFamily, ...(chainFamily === 'bitcoin' ? { addressType } : {}), generated: totalAttempts, valid: liveCount, elapsedMs, labelPrefix: prefixRef.current.trim() || 'Batch-Wallet-' }); setStatus('Stopped') }} />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400"><span>Batch Progress ({status})</span><span>{runMode === 'until-stopped' && status === 'Running' ? 'Continuous (Until I stop)' : `${progressPercent}%`}</span></div>
        <div className="w-full h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden"><div className={`h-full transition-all duration-150 ${status === 'Done' ? 'bg-emerald-400' : status === 'Stopped' ? 'bg-amber-400' : 'bg-sky-400'}`} style={{ width: `${progressPercent}%` }} /></div>
      </div>

      <BatchActivityLog lines={logLines} generatedCount={totalAttempts} validCount={liveCount} speedPerSec={speedPerSec} elapsedMs={elapsedMs} isLogPaused={isLogPaused} showSeeds={showSeeds} showSeedsRemainingSec={showSeedsRemainingSec} onToggleShowSeeds={handleToggleShowSeeds} onTogglePauseLog={() => setIsLogPaused((prev) => { const next = !prev; if (next) disableShowSeedsAndScrub(); return next })} onClearLog={() => { disableShowSeedsAndScrub(); ringBufferRef.current = []; setLogLines([]) }} />
      <BatchGeneratorResults items={results} chainFamily={chainFamily} addressType={addressType} totalGeneratedCount={liveCount} isGeneratorRunning={status === 'Running'} labelPrefix={labelPrefix} batchId={activeBatchId} onPinnedIndicesChange={(pinned) => { pinnedIndicesRef.current = pinned }} onDeleteItem={(idx) => setResults((prev) => prev.filter((r) => r.index !== idx))} onClear={() => { disableShowSeedsAndScrub(); pinnedIndicesRef.current = new Set(); setResults([]); setDroppedCount(0); setMemoryGuardAlert(null); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setAttemptsPerValid(0); setSavedCount(0); setElapsedMs(0); setSpeedPerSec(0); ringBufferRef.current = []; setLogLines([]); setStatus('Idle') }} />
    </section>
  )
}

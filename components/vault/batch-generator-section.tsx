// components/vault/batch-generator-section.tsx — Web Worker offline batch generator (Seed phrase or Raw private key) with target match alerts and memory-only Show seeds toggle
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BatchActivityLog, type BatchActivityLogLine } from '@/components/vault/batch-activity-log'
import { BatchGeneratorControls, type BatchGeneratorStatus } from '@/components/vault/batch-generator-controls'
import { BatchGeneratorResults } from '@/components/vault/batch-generator-results'
import { BatchTargetMatcher, playMatchAlertTone } from '@/components/vault/batch-target-matcher'
import { CustomPoolPanel } from '@/components/vault/custom-pool-panel'
import type { BatchGeneratorCommand, BatchGeneratorEvent, BatchSecretType, BatchThrottle, GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { analyzeCustomWordPool, computeCustomPoolEntropyBits, type WordPoolSourceMode } from '@/lib/custom-pool'
import { RAW_PRIVATE_KEY_ENTROPY_BITS } from '@/lib/secp256k1-key'
import { useWalletStore } from '@/store/wallets'
import type { MnemonicWordCount } from '@/types/wallet'

const MAX_LOG_LINES = 50
const LOG_RENDER_INTERVAL_MS = 200
const SHOW_SEEDS_TIMEOUT_SEC = 60

const STATUS_PILL_STYLES: Record<BatchGeneratorStatus, string> = {
  Idle: 'bg-slate-800/80 text-slate-300 border-slate-700',
  Running: 'bg-sky-950/80 text-sky-300 border-sky-500/60',
  Done: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60',
  Stopped: 'bg-amber-950/80 text-amber-300 border-amber-500/60',
}

export const BatchGeneratorSection = (): React.ReactElement => {
  const [secretType, setSecretType] = useState<BatchSecretType>('seed')
  const [wordCount, setWordCount] = useState<MnemonicWordCount>(12)
  const [runMode, setRunMode] = useState<'quantity' | 'duration'>('quantity')
  const [targetQuantity, setTargetQuantity] = useState<number>(50)
  const [targetDuration, setTargetDuration] = useState<number>(10)
  const [throttle, setThrottle] = useState<BatchThrottle>('Medium')
  const [autoSave, setAutoSave] = useState<boolean>(false)
  const [labelPrefix, setLabelPrefix] = useState<string>('Batch-Wallet-')
  const [sourceMode, setSourceMode] = useState<WordPoolSourceMode>('full-bip39')
  const [poolText, setPoolText] = useState<string>('abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid')
  const [allowRepeats, setAllowRepeats] = useState<boolean>(true)
  const [selectedTargets, setSelectedTargets] = useState<string[]>([])
  const [stopOnMatch, setStopOnMatch] = useState<boolean>(true)
  const [soundAlert, setSoundAlert] = useState<boolean>(true)
  const [matchedItems, setMatchedItems] = useState<GeneratedWalletResult[]>([])

  const [status, setStatus] = useState<BatchGeneratorStatus>('Idle')
  const [liveCount, setLiveCount] = useState<number>(0)
  const [totalAttempts, setTotalAttempts] = useState<number>(0)
  const [attemptsPerValid, setAttemptsPerValid] = useState<number>(0)
  const [savedCount, setSavedCount] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [speedPerSec, setSpeedPerSec] = useState<number>(0)
  const [results, setResults] = useState<GeneratedWalletResult[]>([])
  const [logLines, setLogLines] = useState<BatchActivityLogLine[]>([])
  const [isLogPaused, setIsLogPaused] = useState<boolean>(false)
  const [showSeeds, setShowSeeds] = useState<boolean>(false)
  const [showSeedsRemainingSec, setShowSeedsRemainingSec] = useState<number>(SHOW_SEEDS_TIMEOUT_SEC)

  const workerRef = useRef<Worker | null>(null)
  const autoSaveRef = useRef<boolean>(autoSave)
  const prefixRef = useRef<string>(labelPrefix)
  const isLogPausedRef = useRef<boolean>(isLogPaused)
  const showSeedsRef = useRef<boolean>(showSeeds)
  const stopOnMatchRef = useRef<boolean>(stopOnMatch)
  const soundAlertRef = useRef<boolean>(soundAlert)
  const targetSetRef = useRef<Set<string>>(new Set())
  const ringBufferRef = useRef<BatchActivityLogLine[]>([])
  const logSeqRef = useRef<number>(0)
  const rafIdRef = useRef<number | null>(null)
  const lastLogFlushMsRef = useRef<number>(0)

  const disableShowSeedsAndScrub = useCallback((): void => {
    showSeedsRef.current = false; setShowSeeds(false); setShowSeedsRemainingSec(SHOW_SEEDS_TIMEOUT_SEC)
    workerRef.current?.postMessage({ type: 'set-show-seeds', showSeeds: false } satisfies BatchGeneratorCommand)
    if (ringBufferRef.current.length > 0) {
      ringBufferRef.current = ringBufferRef.current.map(({ seedPhrase: _scrubbed, ...rest }) => rest)
      setLogLines([...ringBufferRef.current])
    }
  }, [])

  useEffect(() => {
    autoSaveRef.current = autoSave; prefixRef.current = labelPrefix; isLogPausedRef.current = isLogPaused
    showSeedsRef.current = showSeeds; stopOnMatchRef.current = stopOnMatch; soundAlertRef.current = soundAlert
    targetSetRef.current = new Set(selectedTargets.map((a) => a.toLowerCase()))
  }, [autoSave, labelPrefix, isLogPaused, showSeeds, stopOnMatch, soundAlert, selectedTargets])

  useEffect(() => {
    if (!showSeeds) return
    setShowSeedsRemainingSec(SHOW_SEEDS_TIMEOUT_SEC)
    const startedAt = Date.now()
    const intervalId = window.setInterval(() => {
      const remaining = SHOW_SEEDS_TIMEOUT_SEC - Math.floor((Date.now() - startedAt) / 1000)
      if (remaining <= 0) disableShowSeedsAndScrub(); else setShowSeedsRemainingSec(remaining)
    }, 250)
    return () => window.clearInterval(intervalId)
  }, [showSeeds, disableShowSeedsAndScrub])

  useEffect(() => {
    const onVisibilityOrHide = (): void => { if (document.visibilityState === 'hidden') disableShowSeedsAndScrub() }
    document.addEventListener('visibilitychange', onVisibilityOrHide); window.addEventListener('pagehide', disableShowSeedsAndScrub)
    return () => { document.removeEventListener('visibilitychange', onVisibilityOrHide); window.removeEventListener('pagehide', disableShowSeedsAndScrub) }
  }, [disableShowSeedsAndScrub])

  useEffect(() => () => {
    if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current)
    ringBufferRef.current = []; workerRef.current?.terminate(); workerRef.current = null
  }, [])

  const handleToggleShowSeeds = (): void => {
    if (showSeedsRef.current) disableShowSeedsAndScrub()
    else {
      showSeedsRef.current = true; setShowSeeds(true); setShowSeedsRemainingSec(SHOW_SEEDS_TIMEOUT_SEC)
      workerRef.current?.postMessage({ type: 'set-show-seeds', showSeeds: true } satisfies BatchGeneratorCommand)
    }
  }

  const scheduleLogFlush = (): void => {
    if (rafIdRef.current !== null) return
    rafIdRef.current = requestAnimationFrame((ts) => {
      rafIdRef.current = null
      if (ts - lastLogFlushMsRef.current >= LOG_RENDER_INTERVAL_MS) { lastLogFlushMsRef.current = ts; setLogLines([...ringBufferRef.current]) }
      else scheduleLogFlush()
    })
  }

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
    return runMode === 'quantity' ? Math.min(100, Math.round((liveCount / Math.max(1, targetQuantity)) * 100)) : Math.min(100, Math.round((elapsedMs / Math.max(1000, targetDuration * 1000)) * 100))
  }, [status, runMode, liveCount, targetQuantity, elapsedMs, targetDuration])

  const handleStart = (): void => {
    if (status === 'Running' || !canStart) return
    setResults([]); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setAttemptsPerValid(0); setSavedCount(0); setElapsedMs(0); setSpeedPerSec(0)
    ringBufferRef.current = []; setLogLines([]); setStatus('Running')
    workerRef.current?.terminate()
    const worker = new Worker(new URL('@/lib/batch-generator-worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker

    worker.onmessage = (e: MessageEvent<BatchGeneratorEvent>): void => {
      const ev = e.data
      if (ev.type === 'sample') {
        setTotalAttempts(ev.generated); setLiveCount(ev.valid); setSpeedPerSec(ev.speedPerSec); setElapsedMs(ev.elapsedMs)
        if (!isLogPausedRef.current) {
          logSeqRef.current += 1
          const nextLine: BatchActivityLogLine = { id: logSeqRef.current, timeText: new Date(ev.timeIso).toLocaleTimeString([], { hour12: false }), index: ev.index, derivedAddress: ev.derivedAddress, checksumStatus: ev.checksumStatus, ...(showSeedsRef.current && ev.seedPhrase ? { seedPhrase: ev.seedPhrase } : {}) }
          ringBufferRef.current = [nextLine, ...ringBufferRef.current].slice(0, MAX_LOG_LINES)
          scheduleLogFlush()
        }
      } else if (ev.type === 'progress') {
        setLiveCount(ev.count); setTotalAttempts(ev.totalAttempts); setAttemptsPerValid(ev.attemptsPerValid); setElapsedMs(ev.elapsedMs)
        setSpeedPerSec(ev.elapsedMs > 0 ? Math.round((ev.totalAttempts / ev.elapsedMs) * 1000) : 0)
        if (ev.items.length > 0) {
          const taggedItems = ev.items.map((item) => (item.matchedTarget || targetSetRef.current.has(item.address.toLowerCase()) ? { ...item, matchedTarget: true } : item))
          const newlyMatched = taggedItems.filter((item) => item.matchedTarget)
          setResults((prev) => [...prev, ...taggedItems])
          if (newlyMatched.length > 0) {
            setMatchedItems((prev) => [...prev, ...newlyMatched])
            if (soundAlertRef.current) playMatchAlertTone()
            if (stopOnMatchRef.current) { workerRef.current?.terminate(); workerRef.current = null; disableShowSeedsAndScrub(); setLogLines([...ringBufferRef.current]); setStatus('Stopped') }
          }
          if (autoSaveRef.current) {
            const add = useWalletStore.getState().addWallet
            const prefix = prefixRef.current.trim() || 'Batch-Wallet-'
            void (async () => {
              for (const item of taggedItems) {
                try {
                  if (item.secretType === 'private-key') await add({ label: `${prefix}${item.index}`, chain: 'ethereum', address: item.address, derivationPath: 'key/secp256k1', type: 'key', privateKey: item.phrase })
                  else await add({ label: `${prefix}${item.index}`, chain: 'ethereum', address: item.address, derivationPath: "m/44'/60'/0'/0/0", type: 'seed', seedPhrase: item.phrase })
                  setSavedCount((c) => c + 1)
                } catch {}
              }
            })()
          }
        }
      } else if (ev.type === 'completed') {
        setLiveCount(ev.count); setTotalAttempts(ev.totalAttempts); setAttemptsPerValid(ev.attemptsPerValid); setElapsedMs(ev.elapsedMs)
        setSpeedPerSec(ev.elapsedMs > 0 ? Math.round((ev.totalAttempts / ev.elapsedMs) * 1000) : 0)
        disableShowSeedsAndScrub(); setLogLines([...ringBufferRef.current]); setStatus('Done'); workerRef.current?.terminate(); workerRef.current = null
      } else if (ev.type === 'error') {
        disableShowSeedsAndScrub(); setStatus('Stopped'); workerRef.current?.terminate(); workerRef.current = null
      }
    }

    const cmd: BatchGeneratorCommand = { type: 'start', secretType, wordCount, runMode, targetQuantity: Math.min(1000, Math.max(1, targetQuantity)), targetDurationSeconds: Math.min(60, Math.max(1, targetDuration)), throttle, sourceMode, customPool: poolAnalysis.distinctValidWords, allowRepeats, targetAddresses: selectedTargets, includeSeedsInSample: showSeedsRef.current }
    worker.postMessage(cmd)
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">BIP-39 &amp; Raw Key Batch Wallet Generator</h2>
          <p className="text-xs text-slate-400 mt-0.5">Generates checksum-verified BIP-39 mnemonics or 256-bit CSPRNG secp256k1 private keys offline (capped at 1,000 results).</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border ${STATUS_PILL_STYLES[status]}`}>
            <span className={`w-2 h-2 rounded-full ${status === 'Running' ? 'bg-sky-400 animate-pulse' : status === 'Done' ? 'bg-emerald-400' : status === 'Stopped' ? 'bg-amber-400' : 'bg-slate-400'}`} />
            <span>{status}</span>
          </span>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums bg-slate-950 border border-slate-800 rounded-md px-3 py-1.5">
            <span>Entropy: <strong className="text-emerald-400">{effectiveEntropyBits.toFixed(0)} bits</strong></span><span className="text-slate-700">|</span>
            <span>Generated: <strong className="text-sky-400">{liveCount}</strong></span><span className="text-slate-700">|</span>
            <span>Attempts/valid: <strong className="text-violet-400">{attemptsPerValid > 0 ? attemptsPerValid.toFixed(1) : '—'}</strong> ({totalAttempts.toLocaleString()})</span><span className="text-slate-700">|</span>
            <span>Saved: <strong className="text-emerald-400">{savedCount}</strong></span><span className="text-slate-700">|</span>
            <span>Elapsed: <strong className="text-amber-400">{(elapsedMs / 1000).toFixed(1)}s</strong></span>
          </div>
        </div>
      </div>

      <BatchTargetMatcher selectedAddresses={selectedTargets} onChangeSelectedAddresses={setSelectedTargets} stopOnMatch={stopOnMatch} onChangeStopOnMatch={setStopOnMatch} soundAlert={soundAlert} onChangeSoundAlert={setSoundAlert} matchedItems={matchedItems} onDismissMatches={() => setMatchedItems([])} disabled={status === 'Running'} />
      {secretType === 'seed' && <CustomPoolPanel sourceMode={sourceMode} onChangeSourceMode={setSourceMode} poolText={poolText} onChangePoolText={setPoolText} allowRepeats={allowRepeats} onChangeAllowRepeats={setAllowRepeats} wordCount={wordCount} analysis={poolAnalysis} effectiveEntropyBits={effectiveEntropyBits} attemptsPerValid={attemptsPerValid} disabled={status === 'Running'} />}
      <BatchGeneratorControls secretType={secretType} setSecretType={setSecretType} effectiveEntropyBits={effectiveEntropyBits} wordCount={wordCount} setWordCount={setWordCount} runMode={runMode} setRunMode={setRunMode} targetQuantity={targetQuantity} setTargetQuantity={setTargetQuantity} targetDuration={targetDuration} setTargetDuration={setTargetDuration} throttle={throttle} setThrottle={setThrottle} autoSave={autoSave} setAutoSave={setAutoSave} labelPrefix={labelPrefix} setLabelPrefix={setLabelPrefix} status={status} canStart={canStart} onStart={handleStart} onStop={() => { workerRef.current?.terminate(); workerRef.current = null; disableShowSeedsAndScrub(); setStatus('Stopped') }} />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400"><span>Batch Progress ({status})</span><span>{progressPercent}%</span></div>
        <div className="w-full h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
          <div className={`h-full transition-all duration-150 ${status === 'Done' ? 'bg-emerald-400' : status === 'Stopped' ? 'bg-amber-400' : 'bg-sky-400'}`} style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      <BatchActivityLog
        lines={logLines} generatedCount={totalAttempts} validCount={liveCount} speedPerSec={speedPerSec} elapsedMs={elapsedMs}
        isLogPaused={isLogPaused} showSeeds={showSeeds} showSeedsRemainingSec={showSeedsRemainingSec} onToggleShowSeeds={handleToggleShowSeeds}
        onTogglePauseLog={() => setIsLogPaused((prev) => { const next = !prev; if (next) disableShowSeedsAndScrub(); return next })}
        onClearLog={() => { disableShowSeedsAndScrub(); ringBufferRef.current = []; setLogLines([]) }}
      />
      <BatchGeneratorResults items={results} isGeneratorRunning={status === 'Running'} labelPrefix={labelPrefix} onClear={() => { disableShowSeedsAndScrub(); setResults([]); setMatchedItems([]); setLiveCount(0); setTotalAttempts(0); setAttemptsPerValid(0); setSavedCount(0); setElapsedMs(0); setSpeedPerSec(0); ringBufferRef.current = []; setLogLines([]); setStatus('Idle') }} />
    </section>
  )
}

// components/vault/recovery-panel.tsx — BIP-39 mnemonic recovery orchestrator with 3s benchmark, measured performance, and mobile-optimized layout
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Gauge, Pause, Play, Search, ShieldCheck, Square } from 'lucide-react'
import { RecoveryGrid } from '@/components/vault/recovery-grid'
import { RecoveryOptionsBar } from '@/components/vault/recovery-options-bar'
import { RecoveryNoMatchCard, RecoveryResultCard } from '@/components/vault/recovery-result-card'
import { RecoveryStatusBar } from '@/components/vault/recovery-status-bar'
import { RecoveryWordPoolInput } from '@/components/vault/recovery-word-pool-input'
import { tokenizePoolInput } from '@/lib/custom-pool'
import { DERIVATION_PATH_PRESETS, type DerivationPresetId } from '@/lib/derive'
import type { RecoveryBenchmarkResult } from '@/lib/recovery-benchmark'
import {
  computeRecoveryMetrics, formatDurationEstimate,
  type RecoveryCellHint, type RecoveryFoundResult, type RecoveryProgressResult,
  type RecoverySearchMode, type RecoveryStartCommand, type RecoveryWorkerEvent,
} from '@/lib/recovery-helpers'
import { getRecoverySampleById, type RecoverySampleId } from '@/lib/recovery-samples'
import { parseUrlStateForPage, type ParsedUrlStateResult, type RecoverUrlState, useUrlState } from '@/lib/url-state'
import { readSourcePrefix, writeSourcePrefix } from '@/lib/wallet-naming'

const IDLE_TIMEOUT_MS = 5 * 60 * 1000

export const RecoveryPanel = (): React.ReactElement => {
  const [initUrl] = useState(() => parseUrlStateForPage('recover', typeof window !== 'undefined' ? window.location.search : '').state)
  const [wordCount, setWordCount] = useState<12 | 24>(12)
  const [targetAddress, setTargetAddress] = useState<string>(() => initUrl.target || '')
  const [mode, setMode] = useState<RecoverySearchMode>('missing')
  const [wrongWordPosition, setWrongWordPosition] = useState<number>(0)
  const [selectedPresetIds, setSelectedPresetIds] = useState<DerivationPresetId[]>(['metamask'])
  const [indexFrom, setIndexFrom] = useState<number>(() => initUrl.from || 0)
  const [indexTo, setIndexTo] = useState<number>(() => initUrl.to ?? 0)
  const [passphrase, setPassphrase] = useState<string>('')
  const [sourcePrefix, setSourcePrefix] = useState<string>(() => readSourcePrefix('recover'))
  const [words, setWords] = useState<string[]>(() => Array.from({ length: 12 }, () => ''))
  const [poolText, setPoolText] = useState<string>('')
  const [hints, setHints] = useState<Record<number, RecoveryCellHint>>({})
  const [activeSampleId, setActiveSampleId] = useState<RecoverySampleId | null>(null)
  const [benchmark, setBenchmark] = useState<RecoveryBenchmarkResult | null>(null)
  const [isBenchmarking, setIsBenchmarking] = useState<boolean>(false)
  const [isSearching, setIsSearching] = useState<boolean>(false)
  const [isPaused, setIsPaused] = useState<boolean>(false)
  const [progressData, setProgressData] = useState<RecoveryProgressResult | null>(null)
  const [foundResult, setFoundResult] = useState<RecoveryFoundResult | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [noMatchStats, setNoMatchStats] = useState<{ tested: number; elapsedMs: number } | null>(null)
  const workerRef = useRef<Worker | null>(null)

  const terminateWorker = useCallback((): void => {
    workerRef.current?.terminate(); workerRef.current = null; setIsSearching(false); setIsPaused(false); setIsBenchmarking(false)
  }, [])

  const handleResetAll = useCallback((): void => {
    terminateWorker()
    setWords(Array.from({ length: wordCount }, () => '')); setPoolText(''); setHints({})
    setPassphrase(''); setTargetAddress(''); setWrongWordPosition(0); setActiveSampleId(null)
    setProgressData(null); setFoundResult(null); setErrorMessage(null); setNoMatchStats(null)
  }, [terminateWorker, wordCount])

  useEffect(() => {
    let idleTimer: ReturnType<typeof setTimeout> = setTimeout(handleResetAll, IDLE_TIMEOUT_MS)
    const resetIdle = (): void => { clearTimeout(idleTimer); idleTimer = setTimeout(handleResetAll, IDLE_TIMEOUT_MS) }
    const handleVisibility = (): void => { if (document.visibilityState === 'hidden') handleResetAll() }
    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart'] as const
    events.forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }))
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      clearTimeout(idleTimer); events.forEach((ev) => window.removeEventListener(ev, resetIdle))
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [handleResetAll])

  useEffect(() => () => terminateWorker(), [terminateWorker])

  const handleInitialUrlLoad = useCallback((parsed: ParsedUrlStateResult<'recover'>) => {
    if (parsed.state.target) setTargetAddress(parsed.state.target)
  }, [])

  const recoverUrlState = useMemo<Partial<RecoverUrlState>>(
    () => ({ target: targetAddress, from: indexFrom, to: Math.max(indexFrom + 1, indexTo) }),
    [targetAddress, indexFrom, indexTo]
  )
  useUrlState('recover', recoverUrlState, handleInitialUrlLoad)

  const selectedTemplates = useMemo(() => DERIVATION_PATH_PRESETS.filter((p) => selectedPresetIds.includes(p.id)).map((p) => p.template), [selectedPresetIds])
  const poolWords = useMemo(() => tokenizePoolInput(poolText), [poolText])
  const metrics = useMemo(
    () => computeRecoveryMetrics({ words, poolWords, wordCount, hints, mode, wrongWordPosition, presetCount: selectedTemplates.length, indexFrom, indexTo, liveRatePerSec: progressData?.ratePerSec, benchmark }),
    [words, poolWords, wordCount, hints, mode, wrongWordPosition, selectedTemplates.length, indexFrom, indexTo, progressData?.ratePerSec, benchmark]
  )

  const handleSelectSample = (sampleId: RecoverySampleId): void => {
    const sample = getRecoverySampleById(sampleId)
    if (!sample) return
    terminateWorker()
    setActiveSampleId(sample.id); setWordCount(sample.wordCount); setMode(sample.mode)
    setWords([...sample.words]); setTargetAddress(sample.targetAddress); setSelectedPresetIds([sample.presetId])
    setIndexFrom(sample.indexFrom); setIndexTo(sample.indexTo); setHints({ ...sample.hints })
    setPassphrase(''); setPoolText(''); setWrongWordPosition(0)
    setErrorMessage(null); setFoundResult(null); setNoMatchStats(null); setProgressData(null)
  }

  const handleRunBenchmark = (): void => {
    if (isSearching || isBenchmarking) return
    terminateWorker(); setErrorMessage(null); setIsBenchmarking(true)
    const worker = new Worker(new URL('@/lib/recovery-worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker
    worker.onmessage = (e: MessageEvent<RecoveryWorkerEvent>) => {
      if (e.data.type === 'benchmark-done') { setBenchmark(e.data.result); terminateWorker() }
      else if (e.data.type === 'error') { setErrorMessage(e.data.message); terminateWorker() }
    }
    worker.postMessage({ type: 'benchmark', wordCount, pathTemplates: selectedTemplates, indexFrom, indexTo, passphrase })
  }

  const handleStartSearch = (): void => {
    const trimmedTarget = targetAddress.trim()
    const cleanAddr = (trimmedTarget.startsWith('0x') || trimmedTarget.startsWith('0X') ? `0x${trimmedTarget.slice(2)}` : `0x${trimmedTarget}`).toLowerCase()
    if (!/^0x[0-9a-f]{40}$/.test(cleanAddr)) return setErrorMessage('Enter a valid 40-hex-character (0–9, a–f) Ethereum target address.')
    if (metrics.invalidCells.length > 0) return setErrorMessage(`Fix ${metrics.invalidCells.length} word(s) not in the BIP-39 wordlist before starting.`)
    if (mode === 'word-pool') {
      if (!metrics.isPoolCountValid) return setErrorMessage(`Word pool mode requires 12 to 16 known words (currently ${metrics.poolWordCount}).`)
      if (metrics.exceedsCombinationsCap) return setErrorMessage('Refused: Combination count exceeds 10^11. Please narrow the word pool.')
    } else if (mode === 'missing' && metrics.exceedsMissingCap) {
      return setErrorMessage(`Found ${metrics.missingCount} missing words. Maximum 2 missing words supported.`)
    } else if (mode !== 'missing' && metrics.missingCount > 0) {
      return setErrorMessage('Fill all word positions when using Wrong Word or Adjacent Swap mode.')
    }

    setErrorMessage(null); setFoundResult(null); setNoMatchStats(null)
    setProgressData({ type: 'progress', tested: 0, total: metrics.rawCandidates, validChecksums: 0, derivationsExecuted: 0, expectedDerivations: metrics.expectedDerivations, elapsedMs: 0, ratePerSec: 0, derivationsPerSec: 0, checksumPassRatePercent: 0, etaSec: metrics.estimatedSeconds, paused: false })
    setIsSearching(true); setIsPaused(false)

    workerRef.current?.terminate()
    const worker = new Worker(new URL('@/lib/recovery-worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker
    worker.onmessage = (e: MessageEvent<RecoveryWorkerEvent>) => {
      const ev = e.data
      if (ev.type === 'progress') { setProgressData(ev); setIsPaused(ev.paused) }
      else if (ev.type === 'found') { setFoundResult(ev); terminateWorker() }
      else if (ev.type === 'finished') { if (!ev.found) setNoMatchStats({ tested: ev.tested, elapsedMs: ev.elapsedMs }); terminateWorker() }
      else if (ev.type === 'error') { setErrorMessage(ev.message); terminateWorker() }
    }

    const cmd: RecoveryStartCommand = {
      type: 'start', mode, knownWords: words.slice(0, wordCount), wordPool: poolWords, targetWordCount: wordCount,
      targetAddress: cleanAddr, pathTemplates: selectedTemplates, indexFrom, indexTo, passphrase, wrongWordPosition, hints,
    }
    worker.postMessage(cmd)
  }

  const handleTogglePause = (): void => {
    if (!workerRef.current || !isSearching) return
    workerRef.current.postMessage({ type: isPaused ? 'resume' : 'pause' }); setIsPaused((prev) => !prev)
  }

  const targetHasInvalidHex = targetAddress.trim().length > 0 && !/^(0x)?[0-9a-fA-F]*$/.test(targetAddress.trim())
  const percent = progressData && progressData.total > 0 ? Math.min(100, (progressData.tested / progressData.total) * 100) : 0
  const isStartDisabled = isBenchmarking || targetHasInvalidHex || metrics.exceedsMissingCap || metrics.exceedsCombinationsCap || (mode === 'word-pool' && !metrics.isPoolCountValid)

  return (
    <div className="space-y-6">
      <div className="border border-slate-800 bg-slate-900/50 rounded-lg p-3.5 sm:p-6 space-y-5 sm:space-y-6">
        <RecoveryOptionsBar
          wordCount={wordCount} onChangeWordCount={(c) => { setWordCount(c); setWords((p) => Array.from({ length: c }, (_, i) => p[i] ?? '')); setWrongWordPosition((p) => Math.min(p, c - 1)); setFoundResult(null); setNoMatchStats(null) }}
          targetAddress={targetAddress} onChangeTargetAddress={setTargetAddress}
          mode={mode} onChangeMode={(m) => { setMode(m); if (m === 'word-pool') { setIndexFrom(0); setIndexTo(5) }; setErrorMessage(null); setFoundResult(null); setNoMatchStats(null) }}
          wrongWordPosition={wrongWordPosition} onChangeWrongWordPosition={setWrongWordPosition}
          selectedPresetIds={selectedPresetIds} onChangeSelectedPresetIds={setSelectedPresetIds}
          indexFrom={indexFrom} indexTo={indexTo} onChangeIndexRange={(from, to) => { setIndexFrom(from); setIndexTo(to) }}
          passphrase={passphrase} onChangePassphrase={setPassphrase}
          sourcePrefix={sourcePrefix} onChangeSourcePrefix={(v) => setSourcePrefix(writeSourcePrefix('recover', v))}
          activeSampleId={activeSampleId} onSelectSample={handleSelectSample} disabled={isSearching || isBenchmarking}
        />

        <RecoveryStatusBar metrics={metrics} mode={mode} wrongWordPosition={wrongWordPosition} benchmark={benchmark} progressData={progressData} isBenchmarking={isBenchmarking} />

        {mode === 'word-pool' ? (
          <RecoveryWordPoolInput poolText={poolText} onChangePoolText={setPoolText} onResetAll={handleResetAll} disabled={isSearching || isBenchmarking} />
        ) : (
          <RecoveryGrid
            wordCount={wordCount} words={words} hints={hints} mode={mode} wrongWordPosition={wrongWordPosition}
            onChangeWord={(idx, val) => setWords((prev) => { const n = [...prev]; n[idx] = val; return n })}
            onChangeHint={(idx, h) => setHints((prev) => ({ ...prev, [idx]: h }))}
            onPasteFullPhrase={(phrase) => { const t = phrase.trim().split(/[\s,]+/).filter(Boolean); setWords(Array.from({ length: wordCount }, (_, i) => t[i]?.toLowerCase() ?? '?')); setFoundResult(null); setNoMatchStats(null) }}
            onResetAll={handleResetAll} disabled={isSearching || isBenchmarking}
          />
        )}

        {errorMessage && (
          <div className="flex items-center gap-2 p-3 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md">
            <AlertCircle className="w-4 h-4 shrink-0" /><span>{errorMessage}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
          <div className="flex items-center gap-2 text-xs text-sky-300/90 font-medium">
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" /><span>Verify with a trusted offline wallet before funding.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {!isSearching ? (
              <>
                <button type="button" disabled={isBenchmarking} onClick={handleRunBenchmark} className="flex-1 sm:flex-none justify-center inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 rounded-md transition-colors cursor-pointer">
                  <Gauge className="w-3.5 h-3.5 text-emerald-400" /><span>{isBenchmarking ? 'Running 3s Benchmark…' : 'Run 3s Benchmark'}</span>
                </button>
                <button type="button" disabled={isStartDisabled} onClick={handleStartSearch} className="flex-1 sm:flex-none justify-center inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md transition-colors cursor-pointer">
                  <Search className="w-3.5 h-3.5" /><span>Start Recovery Search</span>
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={handleTogglePause} className="flex-1 sm:flex-none justify-center inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors cursor-pointer">
                  {isPaused ? <Play className="w-3.5 h-3.5 text-emerald-400" /> : <Pause className="w-3.5 h-3.5 text-amber-400" />}<span>{isPaused ? 'Resume' : 'Pause'}</span>
                </button>
                <button type="button" onClick={terminateWorker} className="flex-1 sm:flex-none justify-center inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md transition-colors cursor-pointer">
                  <Square className="w-3.5 h-3.5 fill-current" /><span>Cancel</span>
                </button>
              </>
            )}
          </div>
        </div>

        {isSearching && progressData && (
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-300">
              <span>{isPaused ? '[PAUSED] ' : ''}Candidates: {progressData.tested.toLocaleString()} / {progressData.total.toLocaleString()} ({percent.toFixed(1)}%) · Valid checksums: {progressData.validChecksums.toLocaleString()} ({progressData.checksumPassRatePercent.toFixed(2)}%) · Derivations: {progressData.derivationsExecuted.toLocaleString()}</span>
              <span>{progressData.ratePerSec.toLocaleString()} cand/s · {progressData.derivationsPerSec.toLocaleString()} deriv/s · {(progressData.elapsedMs / 1000).toFixed(1)}s · ETA: {formatDurationEstimate(progressData.etaSec)}</span>
            </div>
            <div className="w-full h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
              <div className={`h-full transition-all duration-150 rounded-full ${isPaused ? 'bg-amber-400' : 'bg-sky-400'}`} style={{ width: `${percent}%` }} />
            </div>
          </div>
        )}
      </div>

      {foundResult && <RecoveryResultCard {...foundResult} sourcePrefix={sourcePrefix} onChangeSourcePrefix={(v) => setSourcePrefix(writeSourcePrefix('recover', v))} />}
      {noMatchStats && <RecoveryNoMatchCard tested={noMatchStats.tested} elapsedMs={noMatchStats.elapsedMs} />}
    </div>
  )
}

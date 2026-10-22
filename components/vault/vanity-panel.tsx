// components/vault/vanity-panel.tsx — Multi-pattern vanity generator with 3s benchmark, safeguards, stop reasons, and 5fps activity log
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Play, RotateCcw, Square } from 'lucide-react'
import { VanityActivityLog, type VanityActivityLogLine } from '@/components/vault/vanity-activity-log'
import { VanityPatternList } from '@/components/vault/vanity-pattern-list'
import { VanityResultsList, type VanityMatchEntry } from '@/components/vault/vanity-results-list'
import { VanitySafeguardsBar } from '@/components/vault/vanity-safeguards-bar'
import {
  compileVanityConfig, CONFIRM_EXPECTED_SECONDS, formatDurationEta, formatProbabilityReadout,
  getDefaultWorkerCount, MAX_ALLOWED_EXPECTED_SECONDS, MAX_VANITY_PATTERNS,
  type VanityPatternInput, type VanityStopMode, type VanityStopReason,
} from '@/lib/vanity'
import { createVanityWorkerPool, runVanityBenchmark } from '@/lib/vanity-pool'

type GeneratorStatus = 'idle' | 'running' | 'stopped' | 'error'
const DEFAULT_BASELINE_SPEED_PER_WORKER = 45000
const MAX_RING_BUFFER_LINES = 50
const RAF_RENDER_INTERVAL_MS = 200

export const VanityPanel = (): React.ReactElement => {
  const [patterns, setPatterns] = useState<VanityPatternInput[]>([
    { id: 'pat-0', mode: 'prefix', prefix: 'dead', suffix: '' },
    { id: 'pat-1', mode: 'suffix', prefix: '', suffix: 'beef' },
  ])
  const [workerCount, setWorkerCount] = useState<number>(() => getDefaultWorkerCount())
  const [stopMode, setStopMode] = useState<VanityStopMode>('matches')
  const [targetMatches, setTargetMatches] = useState<number>(5)
  const [targetSeconds, setTargetSeconds] = useState<number>(30)
  const [maxRunMinutes, setMaxRunMinutes] = useState<number>(10)
  const [maxAttemptsCap, setMaxAttemptsCap] = useState<number>(50_000_000)
  const [confirmedOver24h, setConfirmedOver24h] = useState<boolean>(false)
  const [measuredSpeed, setMeasuredSpeed] = useState<number>(0)
  const [isBenchmarking, setIsBenchmarking] = useState<boolean>(true)
  const [status, setStatus] = useState<GeneratorStatus>('idle')
  const [stopReason, setStopReason] = useState<VanityStopReason | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [attempts, setAttempts] = useState<number>(0)
  const [attemptsPerSecond, setAttemptsPerSecond] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [results, setResults] = useState<VanityMatchEntry[]>([])
  const [logLines, setLogLines] = useState<VanityActivityLogLine[]>([])
  const [bestMatch, setBestMatch] = useState<{ len: number; targetLen: number; address: string } | null>(null)
  const [workerSpeed, setWorkerSpeed] = useState<number>(0)
  const [nearMissCount, setNearMissCount] = useState<number>(0)
  const [isLogPaused, setIsLogPaused] = useState<boolean>(false)

  const poolRef = useRef<{ stop: () => void; workerCount: number } | null>(null)
  const benchRef = useRef<{ cancel: () => void } | null>(null)
  const ringBufferRef = useRef<VanityActivityLogLine[]>([])
  const bestMatchRef = useRef<{ len: number; targetLen: number; address: string } | null>(null)
  const workerSpeedRef = useRef<number>(0)
  const nearMissRef = useRef<number>(0)
  const sampleIdRef = useRef<number>(0)
  const isLogPausedRef = useRef<boolean>(false)
  const lastRafFlushMsRef = useRef<number>(0)
  const rafIdRef = useRef<number | null>(null)

  useEffect(() => { isLogPausedRef.current = isLogPaused }, [isLogPaused])
  const spawnWorker = useCallback(() => new Worker(new URL('@/lib/vanity-worker.ts', import.meta.url), { type: 'module' }), [])

  useEffect(() => {
    benchRef.current?.cancel()
    benchRef.current = runVanityBenchmark({
      workerCount, durationMs: 3000, spawnWorker,
      onUpdate: (rate) => { if (rate > 0) setMeasuredSpeed(rate) },
      onComplete: (speed) => { setMeasuredSpeed(speed); setIsBenchmarking(false); benchRef.current = null },
    })
    return () => { benchRef.current?.cancel(); benchRef.current = null }
  }, [workerCount, spawnWorker])

  const handleRunBenchmark = useCallback((): void => {
    benchRef.current?.cancel(); setIsBenchmarking(true)
    benchRef.current = runVanityBenchmark({
      workerCount, durationMs: 3000, spawnWorker,
      onUpdate: (rate) => { if (rate > 0) setMeasuredSpeed(rate) },
      onComplete: (speed) => { setMeasuredSpeed(speed); setIsBenchmarking(false); benchRef.current = null },
    })
  }, [workerCount, spawnWorker])

  const scheduleLogFlush = useCallback((): void => {
    if (rafIdRef.current !== null) return
    rafIdRef.current = window.requestAnimationFrame((now) => {
      rafIdRef.current = null
      if (now - lastRafFlushMsRef.current < RAF_RENDER_INTERVAL_MS) return
      lastRafFlushMsRef.current = now
      setLogLines([...ringBufferRef.current])
      setBestMatch(bestMatchRef.current ? { ...bestMatchRef.current } : null)
      setWorkerSpeed(workerSpeedRef.current); setNearMissCount(nearMissRef.current)
    })
  }, [])

  const handleStopAll = useCallback((): void => {
    benchRef.current?.cancel(); benchRef.current = null; setIsBenchmarking(false)
    poolRef.current?.stop(); poolRef.current = null
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
  }, [])
  useEffect(() => () => handleStopAll(), [handleStopAll])

  const validation = useMemo(() => compileVanityConfig({ patterns }), [patterns])
  const expectedAttempts = validation.combinedExpectedAttempts
  const effectiveSpeed = attemptsPerSecond > 0 ? attemptsPerSecond : measuredSpeed > 0 ? measuredSpeed : DEFAULT_BASELINE_SPEED_PER_WORKER * workerCount
  const meanSeconds = expectedAttempts / Math.max(1, effectiveSpeed)
  const medianSeconds = meanSeconds * 0.693
  const exceeds24h = meanSeconds > CONFIRM_EXPECTED_SECONDS
  const exceeds30d = meanSeconds > MAX_ALLOWED_EXPECTED_SECONDS
  const startBlockedBySafeguard = exceeds30d || (exceeds24h && !confirmedOver24h)
  const probReadout = useMemo(() => formatProbabilityReadout(attempts, expectedAttempts), [attempts, expectedAttempts])

  const handleStart = (): void => {
    if (!validation.valid) { setErrorMessage(validation.error); return }
    if (exceeds30d) { setErrorMessage('Pattern too hard for the browser, shorten it'); return }
    if (exceeds24h && !confirmedOver24h) { setErrorMessage('Confirm the >24h expected time checkbox before starting.'); return }
    handleStopAll()
    setErrorMessage(null); setStopReason(null); setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setStatus('running')
    poolRef.current = createVanityWorkerPool({
      patterns: validation.compiledPatterns, workerCount, stopMode, targetMatches, targetSeconds,
      maxRunSeconds: maxRunMinutes * 60, maxAttempts: maxAttemptsCap, spawnWorker,
      onProgress: (total, rate, elapsed) => { setAttempts(total); setAttemptsPerSecond(rate); setElapsedMs(elapsed); if (rate > 0) setMeasuredSpeed(rate) },
      onSample: (sample, wSpeed) => {
        workerSpeedRef.current = wSpeed
        if (sample.isNearMiss) nearMissRef.current += 1
        if (!bestMatchRef.current || sample.matchedPrefixLen > bestMatchRef.current.len) bestMatchRef.current = { len: sample.matchedPrefixLen, targetLen: sample.targetLen, address: sample.address }
        if (!isLogPausedRef.current) {
          sampleIdRef.current += 1
          const now = new Date()
          const timeText = `${now.toTimeString().slice(0, 8)}.${now.getMilliseconds().toString().padStart(3, '0')}`
          ringBufferRef.current = [{ id: sampleIdRef.current, timeText, ...sample }, ...ringBufferRef.current.slice(0, MAX_RING_BUFFER_LINES - 1)]
        }
        scheduleLogFlush()
      },
      onFound: (address, privateKey, matchedPattern, highlightRanges, total, elapsed) => {
        setAttempts(total); setElapsedMs(elapsed)
        setResults((prev) => prev.some((r) => r.address.toLowerCase() === address.toLowerCase()) ? prev : [
          { id: `match-${Date.now()}-${prev.length}`, address, privateKey, matchedPattern, highlightRanges, attempts: total, elapsedMs: elapsed }, ...prev,
        ])
      },
      onStopped: (total, elapsed, reason) => { setAttempts(total); setElapsedMs(elapsed); setStopReason(reason); setStatus('stopped') },
      onError: (msg) => { setErrorMessage(msg); setStatus('error') },
    })
  }

  const handleClearLog = (): void => {
    ringBufferRef.current = []; bestMatchRef.current = null; nearMissRef.current = 0
    setLogLines([]); setBestMatch(null); setNearMissCount(0)
  }

  return (
    <div className="space-y-6">
      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Multi-Pattern Vanity Builder & Safeguards</h2>
            <p className="text-xs text-slate-400">Mean: <strong className="font-mono text-emerald-300">{formatDurationEta(meanSeconds)}</strong> · Median (0.693×): <strong className="font-mono text-sky-300">{formatDurationEta(medianSeconds)}</strong> at ~{effectiveSpeed.toLocaleString()} /s.</p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-300">
            Status: <strong className={status === 'running' ? 'text-sky-400' : status === 'stopped' ? 'text-amber-400' : 'text-slate-400'}>{status.toUpperCase()}{status === 'stopped' && stopReason ? ` (${stopReason})` : ''}</strong>
          </div>
        </div>
        <VanityPatternList patterns={patterns} onChangePattern={(idx, next) => { setConfirmedOver24h(false); setPatterns((p) => p.map((item, i) => (i === idx ? next : item))) }} onAddPattern={() => { if (patterns.length < MAX_VANITY_PATTERNS) setPatterns((p) => [...p, { id: `pat-${Date.now()}`, mode: 'prefix', prefix: '', suffix: '' }]) }} onRemovePattern={(idx) => { if (patterns.length > 1) setPatterns((p) => p.filter((_, i) => i !== idx)) }} workerCount={workerCount} onChangeWorkerCount={(c) => { setIsBenchmarking(true); setWorkerCount(c) }} validation={validation} effectiveSpeed={effectiveSpeed} disabled={status === 'running'} />
        <VanitySafeguardsBar stopMode={stopMode} onChangeStopMode={setStopMode} targetMatches={targetMatches} onChangeTargetMatches={setTargetMatches} targetSeconds={targetSeconds} onChangeTargetSeconds={setTargetSeconds} maxRunMinutes={maxRunMinutes} onChangeMaxRunMinutes={setMaxRunMinutes} maxAttemptsCap={maxAttemptsCap} onChangeMaxAttemptsCap={setMaxAttemptsCap} meanSeconds={meanSeconds} medianSeconds={medianSeconds} confirmedOver24h={confirmedOver24h} onChangeConfirmedOver24h={setConfirmedOver24h} measuredSpeed={effectiveSpeed} isBenchmarking={isBenchmarking} onRunBenchmark={handleRunBenchmark} isRunning={status === 'running'} elapsedMs={elapsedMs} attempts={attempts} />
        {(errorMessage || !validation.valid) && (
          <div className="flex items-center gap-2 p-3 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md">
            <AlertCircle className="w-4 h-4 shrink-0" /><span>{errorMessage ?? validation.error}</span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
          <button type="button" disabled={!validation.valid || status === 'running' || isBenchmarking || startBlockedBySafeguard} onClick={handleStart} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
            <Play className="w-3.5 h-3.5" /><span>{exceeds30d ? 'Pattern too hard for the browser, shorten it' : 'Start'}</span>
          </button>
          <button type="button" disabled={status !== 'running'} onClick={handleStopAll} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer">
            <Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span>
          </button>
          <button type="button" onClick={() => { handleStopAll(); setStopReason(null); setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setResults([]); handleClearLog(); setStatus('idle') }} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" /><span>Reset</span>
          </button>
        </div>
      </section>
      <section className="p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono">
          <span>Cumulative Probability: {probReadout.text} (1 in {expectedAttempts.toLocaleString()})</span>
          <span>Mean: {formatDurationEta(meanSeconds)} · Median: {formatDurationEta(medianSeconds)}</span>
        </div>
        <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
          <div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${probReadout.barPct}%` }} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1 font-mono tabular-nums text-xs">
          <div><span className="text-slate-400 block">Matches Found</span><strong className="text-sm text-emerald-400">{results.length}</strong></div>
          <div><span className="text-slate-400 block">Attempts</span><strong className="text-sm text-slate-100">{attempts.toLocaleString()}</strong></div>
          <div><span className="text-slate-400 block">Speed</span><strong className="text-sm text-sky-300">{attemptsPerSecond > 0 ? `${attemptsPerSecond.toLocaleString()} /s` : `~${effectiveSpeed.toLocaleString()} /s`}</strong></div>
          <div><span className="text-slate-400 block">Stop Reason</span><strong className="text-sm text-slate-100">{stopReason ?? '—'}</strong></div>
          <div><span className="text-slate-400 block">Elapsed Time</span><strong className="text-sm text-amber-300">{(elapsedMs / 1000).toFixed(2)}s</strong></div>
        </div>
      </section>
      <VanityActivityLog lines={logLines} bestMatch={bestMatch} workerAttemptsPerSec={workerSpeed} nearMissCount={nearMissCount} isLogPaused={isLogPaused} onTogglePauseLog={() => setIsLogPaused((p) => !p)} onClearLog={handleClearLog} />
      <VanityResultsList results={results} onClearResults={() => setResults([])} />
    </div>
  )
}

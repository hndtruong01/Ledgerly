// components/vault/vanity-panel.tsx — Multi-pattern vanity generator with continuous matches, stop modes, 5fps rAF activity log, and results table
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Play, RotateCcw, Square } from 'lucide-react'
import { VanityActivityLog, type VanityActivityLogLine } from '@/components/vault/vanity-activity-log'
import { VanityPatternList } from '@/components/vault/vanity-pattern-list'
import { VanityResultsList, type VanityMatchEntry } from '@/components/vault/vanity-results-list'
import {
  compileVanityConfig,
  createVanityWorkerPool,
  formatDurationEta,
  getDefaultWorkerCount,
  MAX_VANITY_PATTERNS,
  type VanityMatchMode,
  type VanityPatternInput,
  type VanityRepeatingConfig,
  type VanityStopMode,
} from '@/lib/vanity'

type GeneratorStatus = 'idle' | 'running' | 'stopped' | 'error'

const DEFAULT_BASELINE_SPEED = 45000
const MAX_RING_BUFFER_LINES = 50
const RAF_RENDER_INTERVAL_MS = 200 // At most 5 re-renders per second

export const VanityPanel = (): React.ReactElement => {
  const [mode, setMode] = useState<VanityMatchMode>('prefix')
  const [patterns, setPatterns] = useState<VanityPatternInput[]>([
    { id: 'pat-0', prefix: 'dead', suffix: 'beef' },
    { id: 'pat-1', prefix: 'cafe', suffix: '' },
  ])
  const [repeating, setRepeating] = useState<VanityRepeatingConfig>({ enabled: false, length: 5 })
  const [workerCount, setWorkerCount] = useState<number>(() => getDefaultWorkerCount())
  const [stopMode, setStopMode] = useState<VanityStopMode>('matches')
  const [targetMatches, setTargetMatches] = useState<number>(5)
  const [targetSeconds, setTargetSeconds] = useState<number>(30)

  const [status, setStatus] = useState<GeneratorStatus>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [attempts, setAttempts] = useState<number>(0)
  const [attemptsPerSecond, setAttemptsPerSecond] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [results, setResults] = useState<VanityMatchEntry[]>([])

  // Activity log state (rendered at most 5 times/sec via rAF)
  const [logLines, setLogLines] = useState<VanityActivityLogLine[]>([])
  const [bestMatch, setBestMatch] = useState<{ len: number; targetLen: number; address: string } | null>(null)
  const [workerSpeed, setWorkerSpeed] = useState<number>(0)
  const [nearMissCount, setNearMissCount] = useState<number>(0)
  const [isLogPaused, setIsLogPaused] = useState<boolean>(false)

  const poolRef = useRef<{ stop: () => void; workerCount: number } | null>(null)
  const ringBufferRef = useRef<VanityActivityLogLine[]>([])
  const bestMatchRef = useRef<{ len: number; targetLen: number; address: string } | null>(null)
  const workerSpeedRef = useRef<number>(0)
  const nearMissRef = useRef<number>(0)
  const sampleIdRef = useRef<number>(0)
  const isLogPausedRef = useRef<boolean>(false)
  const lastRafFlushMsRef = useRef<number>(0)
  const rafIdRef = useRef<number | null>(null)

  useEffect(() => { isLogPausedRef.current = isLogPaused }, [isLogPaused])

  const scheduleLogFlush = useCallback((): void => {
    if (rafIdRef.current !== null) return
    rafIdRef.current = window.requestAnimationFrame((now) => {
      rafIdRef.current = null
      if (now - lastRafFlushMsRef.current < RAF_RENDER_INTERVAL_MS) return
      lastRafFlushMsRef.current = now
      setLogLines([...ringBufferRef.current])
      setBestMatch(bestMatchRef.current ? { ...bestMatchRef.current } : null)
      setWorkerSpeed(workerSpeedRef.current)
      setNearMissCount(nearMissRef.current)
    })
  }, [])

  const handleStopAll = useCallback((): void => {
    poolRef.current?.stop()
    poolRef.current = null
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
  }, [])

  useEffect(() => () => handleStopAll(), [handleStopAll])

  const validation = useMemo(() => compileVanityConfig({ mode, patterns, repeating }), [mode, patterns, repeating])
  const expectedAttempts = validation.combinedExpectedAttempts
  const effectiveSpeed = attemptsPerSecond > 0 ? attemptsPerSecond : DEFAULT_BASELINE_SPEED * workerCount
  const estimatedSecondsPerMatch = expectedAttempts / Math.max(1, effectiveSpeed)

  const progressPercent = useMemo((): number => {
    if (attempts <= 0 || expectedAttempts <= 0) return 0
    const prob = 1 - Math.exp(-attempts / expectedAttempts)
    return Math.min(99.9, Math.max(1.5, Math.round(prob * 1000) / 10))
  }, [attempts, expectedAttempts])

  const handleStart = (): void => {
    if (!validation.valid) { setErrorMessage(validation.error); return }
    handleStopAll()
    setErrorMessage(null)
    setAttempts(0)
    setAttemptsPerSecond(0)
    setElapsedMs(0)
    setStatus('running')

    poolRef.current = createVanityWorkerPool({
      mode: validation.mode,
      patterns: validation.compiledPatterns.map((c) => ({ id: c.id, label: c.label, cleanPrefix: c.cleanPrefix, cleanSuffix: c.cleanSuffix })),
      repeating: validation.repeating,
      workerCount,
      stopMode,
      targetMatches,
      targetSeconds,
      spawnWorker: () => new Worker(new URL('@/lib/vanity-worker.ts', import.meta.url), { type: 'module' }),
      onProgress: (total, rate, elapsed) => { setAttempts(total); setAttemptsPerSecond(rate); setElapsedMs(elapsed) },
      onSample: (sample, wSpeed) => {
        workerSpeedRef.current = wSpeed
        if (sample.isNearMiss) nearMissRef.current += 1
        if (!bestMatchRef.current || sample.matchedPrefixLen > bestMatchRef.current.len) {
          bestMatchRef.current = { len: sample.matchedPrefixLen, targetLen: sample.targetLen, address: sample.address }
        }
        if (!isLogPausedRef.current) {
          sampleIdRef.current += 1
          const now = new Date()
          const timeText = `${now.toTimeString().slice(0, 8)}.${now.getMilliseconds().toString().padStart(3, '0')}`
          ringBufferRef.current = [
            { id: sampleIdRef.current, timeText, ...sample },
            ...ringBufferRef.current.slice(0, MAX_RING_BUFFER_LINES - 1),
          ]
        }
        scheduleLogFlush()
      },
      onFound: (address, privateKey, matchedPattern, total, elapsed) => {
        setAttempts(total)
        setElapsedMs(elapsed)
        const matchedRule = validation.compiledPatterns.find((p) => p.label === matchedPattern)
        setResults((prev) => {
          if (prev.some((r) => r.address.toLowerCase() === address.toLowerCase())) return prev
          return [
            {
              id: `match-${Date.now()}-${prev.length}`,
              address,
              privateKey,
              matchedPattern,
              cleanPrefix: matchedRule?.cleanPrefix,
              cleanSuffix: matchedRule?.cleanSuffix,
              attempts: total,
              elapsedMs: elapsed,
            },
            ...prev,
          ]
        })
      },
      onStopped: (total, elapsed) => { setAttempts(total); setElapsedMs(elapsed); setStatus('stopped') },
      onError: (msg) => { setErrorMessage(msg); setStatus('error') },
    })
  }

  const handleClearLog = (): void => {
    ringBufferRef.current = []
    bestMatchRef.current = null
    nearMissRef.current = 0
    setLogLines([])
    setBestMatch(null)
    setNearMissCount(0)
  }

  return (
    <div className="space-y-6">
      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Multi-Pattern & Continuous Vanity Configuration</h2>
            <p className="text-xs text-slate-400">
              Expected time per match: <strong className="font-mono text-sky-300">{formatDurationEta(estimatedSecondsPerMatch)}</strong> at ~{effectiveSpeed.toLocaleString()} attempts/s across {workerCount} workers.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-300">
            Status: <strong className={status === 'running' ? 'text-sky-400' : status === 'stopped' ? 'text-amber-400' : 'text-slate-400'}>{status.toUpperCase()}</strong>
          </div>
        </div>

        <VanityPatternList
          mode={mode} onChangeMode={setMode}
          patterns={patterns} onChangePattern={(idx, next) => setPatterns((p) => p.map((item, i) => (i === idx ? next : item)))}
          onAddPattern={() => { if (patterns.length < MAX_VANITY_PATTERNS) setPatterns((p) => [...p, { id: `pat-${Date.now()}`, prefix: '', suffix: '' }]) }}
          onRemovePattern={(idx) => { if (patterns.length > 1) setPatterns((p) => p.filter((_, i) => i !== idx)) }}
          repeating={repeating} onChangeRepeating={setRepeating}
          workerCount={workerCount} onChangeWorkerCount={setWorkerCount}
          validation={validation} disabled={status === 'running'}
        />

        {/* Stop Mode Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-md border border-slate-800 bg-slate-950/70">
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-xs font-medium text-slate-300">Stop Mode</label>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                { id: 'matches', label: 'After N matches' },
                { id: 'duration', label: 'After T seconds' },
                { id: 'manual', label: 'Until I press Stop' },
              ] as const).map((opt) => (
                <button
                  key={opt.id} type="button" disabled={status === 'running'} onClick={() => setStopMode(opt.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded border cursor-pointer ${
                    stopMode === opt.id ? 'bg-sky-400 text-slate-950 border-sky-400 font-semibold' : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {stopMode === 'matches' && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-300">Target Matches (1–50)</label>
              <input
                type="number" min={1} max={50} disabled={status === 'running'} value={targetMatches}
                onChange={(e) => setTargetMatches(Math.max(1, Math.min(50, Number(e.target.value) || 5)))}
                className="w-full px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
              />
            </div>
          )}
          {stopMode === 'duration' && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-300">Duration Seconds (1–600s)</label>
              <input
                type="number" min={1} max={600} disabled={status === 'running'} value={targetSeconds}
                onChange={(e) => setTargetSeconds(Math.max(1, Math.min(600, Number(e.target.value) || 30)))}
                className="w-full px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
              />
            </div>
          )}
        </div>

        {(errorMessage || !validation.valid) && (
          <div className="flex items-center gap-2 p-3 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md">
            <AlertCircle className="w-4 h-4 shrink-0" /><span>{errorMessage ?? validation.error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
          <button type="button" disabled={!validation.valid || status === 'running'} onClick={handleStart} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
            <Play className="w-3.5 h-3.5" /><span>Start</span>
          </button>
          <button type="button" disabled={status !== 'running'} onClick={handleStopAll} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer">
            <Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span>
          </button>
          <button type="button" onClick={() => { handleStopAll(); setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setResults([]); handleClearLog(); setStatus('idle') }} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" /><span>Reset</span>
          </button>
        </div>
      </section>

      <section className="p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono">
          <span>Cumulative Probability: {progressPercent.toFixed(1)}% (1 in {expectedAttempts.toLocaleString()})</span>
          <span>Expected Time / Match: {formatDurationEta(estimatedSecondsPerMatch)}</span>
        </div>
        <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
          <div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${progressPercent}%` }} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1 font-mono tabular-nums text-xs">
          <div><span className="text-slate-400 block">Matches Found</span><strong className="text-sm text-emerald-400">{results.length}</strong></div>
          <div><span className="text-slate-400 block">Attempts</span><strong className="text-sm text-slate-100">{attempts.toLocaleString()}</strong></div>
          <div><span className="text-slate-400 block">Speed</span><strong className="text-sm text-sky-300">{attemptsPerSecond > 0 ? `${attemptsPerSecond.toLocaleString()} /s` : `~${effectiveSpeed.toLocaleString()} /s`}</strong></div>
          <div><span className="text-slate-400 block">Expected / Match</span><strong className="text-sm text-slate-100">{formatDurationEta(estimatedSecondsPerMatch)}</strong></div>
          <div><span className="text-slate-400 block">Elapsed Time</span><strong className="text-sm text-amber-300">{(elapsedMs / 1000).toFixed(2)}s</strong></div>
        </div>
      </section>

      <VanityActivityLog
        lines={logLines} bestMatch={bestMatch} workerAttemptsPerSec={workerSpeed}
        nearMissCount={nearMissCount} isLogPaused={isLogPaused}
        onTogglePauseLog={() => setIsLogPaused((p) => !p)} onClearLog={handleClearLog}
      />

      <VanityResultsList results={results} onClearResults={() => setResults([])} />
    </div>
  )
}

// components/vault/vanity-panel.tsx — Multi-pattern & repeating-char vanity generator orchestrator with odds, ETA, and cumulative probability
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Play, RotateCcw, Square } from 'lucide-react'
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
} from '@/lib/vanity'

type GeneratorStatus = 'idle' | 'running' | 'found' | 'stopped' | 'error'

const DEFAULT_BASELINE_SPEED = 45000

export const VanityPanel = (): React.ReactElement => {
  const [mode, setMode] = useState<VanityMatchMode>('prefix')
  const [patterns, setPatterns] = useState<VanityPatternInput[]>([
    { id: 'pat-0', prefix: 'dead', suffix: 'beef' },
    { id: 'pat-1', prefix: 'cafe', suffix: '' },
  ])
  const [repeating, setRepeating] = useState<VanityRepeatingConfig>({ enabled: false, length: 5 })
  const [workerCount, setWorkerCount] = useState<number>(() => getDefaultWorkerCount())
  const [status, setStatus] = useState<GeneratorStatus>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [attempts, setAttempts] = useState<number>(0)
  const [attemptsPerSecond, setAttemptsPerSecond] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [results, setResults] = useState<VanityMatchEntry[]>([])

  const poolRef = useRef<{ stop: () => void; workerCount: number } | null>(null)

  const handleStopAll = useCallback((): void => {
    poolRef.current?.stop()
    poolRef.current = null
  }, [])

  useEffect(() => () => handleStopAll(), [handleStopAll])

  const validation = useMemo(
    () => compileVanityConfig({ mode, patterns, repeating }),
    [mode, patterns, repeating]
  )

  const expectedAttempts = validation.combinedExpectedAttempts
  const effectiveSpeed = attemptsPerSecond > 0 ? attemptsPerSecond : DEFAULT_BASELINE_SPEED * workerCount
  const estimatedSeconds = expectedAttempts / Math.max(1, effectiveSpeed)

  const progressPercent = useMemo((): number => {
    if (status === 'found') return 100
    if (attempts <= 0 || expectedAttempts <= 0) return 0
    const prob = 1 - Math.exp(-attempts / expectedAttempts)
    return Math.min(99.9, Math.max(1.5, Math.round(prob * 1000) / 10))
  }, [attempts, expectedAttempts, status])

  const handleChangePattern = (index: number, next: VanityPatternInput): void => {
    setPatterns((prev) => prev.map((p, i) => (i === index ? next : p)))
  }

  const handleAddPattern = (): void => {
    if (patterns.length >= MAX_VANITY_PATTERNS) return
    setPatterns((prev) => [...prev, { id: `pat-${Date.now()}-${prev.length}`, prefix: '', suffix: '' }])
  }

  const handleRemovePattern = (index: number): void => {
    if (patterns.length <= 1) return
    setPatterns((prev) => prev.filter((_, i) => i !== index))
  }

  const handleStart = (): void => {
    if (!validation.valid) {
      setErrorMessage(validation.error)
      return
    }
    handleStopAll()
    setErrorMessage(null)
    setAttempts(0)
    setAttemptsPerSecond(0)
    setElapsedMs(0)
    setStatus('running')

    poolRef.current = createVanityWorkerPool({
      mode: validation.mode,
      patterns: validation.compiledPatterns.map((c) => ({
        id: c.id,
        label: c.label,
        cleanPrefix: c.cleanPrefix,
        cleanSuffix: c.cleanSuffix,
      })),
      repeating: validation.repeating,
      workerCount,
      spawnWorker: () => new Worker(new URL('@/lib/vanity-worker.ts', import.meta.url), { type: 'module' }),
      onProgress: (total, rate, elapsed) => {
        setAttempts(total)
        setAttemptsPerSecond(rate)
        setElapsedMs(elapsed)
      },
      onFound: (address, privateKey, matchedPattern, total, elapsed) => {
        setAttempts(total)
        setElapsedMs(elapsed)
        setStatus('found')
        setResults((prev) => [
          { id: `match-${Date.now()}`, address, privateKey, matchedPattern, attempts: total, elapsedMs: elapsed },
          ...prev,
        ])
      },
      onStopped: (total, elapsed) => {
        setAttempts(total)
        setElapsedMs(elapsed)
        setStatus('stopped')
      },
      onError: (msg) => {
        setErrorMessage(msg)
        setStatus('error')
      },
    })
  }

  const handleReset = (): void => {
    handleStopAll()
    setErrorMessage(null)
    setAttempts(0)
    setAttemptsPerSecond(0)
    setElapsedMs(0)
    setResults([])
    setStatus('idle')
  }

  const statusBadge: Record<GeneratorStatus, { text: string; tone: string }> = {
    idle: { text: 'Idle · Ready', tone: 'text-slate-400' },
    running: { text: `Running (${workerCount} Workers)`, tone: 'text-sky-400' },
    found: { text: 'Match Verified (viem)', tone: 'text-emerald-400' },
    stopped: { text: 'Stopped · Workers Terminated', tone: 'text-amber-400' },
    error: { text: 'Configuration / Worker Error', tone: 'text-rose-400' },
  }

  return (
    <div className="space-y-6">
      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Multi-Pattern & Repeating Vanity Configuration</h2>
            <p className="text-xs text-slate-400">
              Match up to {MAX_VANITY_PATTERNS} hex patterns simultaneously or repeating character runs across {workerCount} parallel workers.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            <span>Status: </span>
            <strong className={statusBadge[status].tone}>{statusBadge[status].text}</strong>
          </div>
        </div>

        <VanityPatternList
          mode={mode} onChangeMode={setMode}
          patterns={patterns} onChangePattern={handleChangePattern}
          onAddPattern={handleAddPattern} onRemovePattern={handleRemovePattern}
          repeating={repeating} onChangeRepeating={setRepeating}
          workerCount={workerCount} onChangeWorkerCount={setWorkerCount}
          validation={validation} disabled={status === 'running'}
        />

        {(errorMessage || !validation.valid) && (
          <div className="flex items-center gap-2 p-3 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage ?? validation.error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
          <button
            type="button" disabled={!validation.valid || status === 'running'} onClick={handleStart}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 disabled:opacity-40 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /><span>Start Generator</span>
          </button>
          <button
            type="button" disabled={status !== 'running'} onClick={handleStopAll}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span>
          </button>
          <button
            type="button" onClick={handleReset}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /><span>Reset</span>
          </button>
        </div>
      </section>

      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span className="font-medium text-slate-200">
            Cumulative Match Probability ({validation.compiledPatterns.length} pattern{validation.compiledPatterns.length === 1 ? '' : 's'}{repeating.enabled ? ' + repeating' : ''})
          </span>
          <span className="font-mono tabular-nums text-slate-300">
            {progressPercent.toFixed(1)}% cumulative probability · Combined 1 in {expectedAttempts.toLocaleString()}
          </span>
        </div>

        <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
          <div
            className={`h-full transition-all duration-150 ${status === 'found' ? 'bg-emerald-400' : status === 'running' ? 'bg-sky-400' : 'bg-slate-600'}`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-2 border-t border-slate-800/80 font-mono tabular-nums">
          <div><p className="text-xs text-slate-400 font-sans">Attempts Checked</p><p className="text-base font-semibold text-slate-100">{attempts.toLocaleString()}</p></div>
          <div><p className="text-xs text-slate-400 font-sans">Measured Speed</p><p className="text-base font-semibold text-slate-100">{attemptsPerSecond > 0 ? `${attemptsPerSecond.toLocaleString()} /s` : `~${effectiveSpeed.toLocaleString()} /s`}</p></div>
          <div><p className="text-xs text-slate-400 font-sans">Combined Expected</p><p className="text-base font-semibold text-slate-100">{expectedAttempts.toLocaleString()}</p></div>
          <div><p className="text-xs text-slate-400 font-sans">Estimated Time (50%/avg)</p><p className="text-base font-semibold text-sky-300">{formatDurationEta(estimatedSeconds)}</p></div>
          <div><p className="text-xs text-slate-400 font-sans">Elapsed Time</p><p className="text-base font-semibold text-slate-100">{(elapsedMs / 1000).toFixed(2)}s</p></div>
        </div>
      </section>

      <VanityResultsList results={results} />
    </div>
  )
}

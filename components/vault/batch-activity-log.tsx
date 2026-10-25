// components/vault/batch-activity-log.tsx — Wordlist Live Activity Log with run-bound 24fps ticker, static Idle/Done/Stopped placeholders, remembered Show seeds, Hide now (Ctrl+Shift+H), and 50-line history
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, Eye, EyeOff, History, Pause, Play, ShieldOff, Sparkles, Trash2 } from 'lucide-react'
import type { BatchGeneratorStatus } from '@/components/vault/batch-generator-controls'
import {
  buildTickerAddressText,
  buildTickerIndexText,
  buildTickerSecretText,
  MASKED_SEED_PLACEHOLDER,
  readStoredBooleanPref,
  STATIC_ADDRESS_PLACEHOLDER,
  STATIC_INDEX_PLACEHOLDER,
  STATIC_SECRET_PLACEHOLDER,
  TICKER_FRAME_INTERVAL_MS,
  TICKER_MAX_FRAME_MS,
  TICKER_SETTLE_DURATION_MS,
  WORDLIST_LOG_EFFECTS_STORAGE_KEY,
  WORDLIST_LOG_HISTORY_STORAGE_KEY,
  WORDLIST_SHOW_SEEDS_STORAGE_KEY,
  writeStoredBooleanPref,
} from '@/lib/wordlist-ticker'

export { WORDLIST_LOG_EFFECTS_STORAGE_KEY, WORDLIST_LOG_HISTORY_STORAGE_KEY, WORDLIST_SHOW_SEEDS_STORAGE_KEY }

export interface BatchActivityLogLine {
  id: number
  timeText: string
  index: number
  derivedAddress: string
  checksumStatus: 'valid' | 'invalid'
  seedPhrase?: string
}

export interface BatchActivityLogProps {
  status: BatchGeneratorStatus
  lines: BatchActivityLogLine[]
  generatedCount: number
  validCount: number
  speedPerSec: number
  elapsedMs: number
  isLogPaused: boolean
  showSeeds: boolean
  onToggleShowSeeds: () => void
  onHideNow: () => void
  onTogglePauseLog: () => void
  onClearLog: () => void
}

export const BatchActivityLog = ({
  status,
  lines,
  generatedCount,
  validCount,
  speedPerSec,
  elapsedMs,
  isLogPaused,
  showSeeds,
  onToggleShowSeeds,
  onHideNow,
  onTogglePauseLog,
  onClearLog,
}: BatchActivityLogProps): React.ReactElement => {
  const [effectsEnabled, setEffectsEnabled] = useState<boolean>(() =>
    readStoredBooleanPref(WORDLIST_LOG_EFFECTS_STORAGE_KEY, true)
  )
  const [showHistory, setShowHistory] = useState<boolean>(() =>
    readStoredBooleanPref(WORDLIST_LOG_HISTORY_STORAGE_KEY, false)
  )
  const [autoPaused, setAutoPaused] = useState<boolean>(false)
  const [reducedMotion, setReducedMotion] = useState<boolean>(false)

  const indexNodeRef = useRef<HTMLSpanElement | null>(null)
  const addressNodeRef = useRef<HTMLSpanElement | null>(null)
  const secretNodeRef = useRef<HTMLSpanElement | null>(null)

  const rafIdRef = useRef<number | null>(null)
  const latestLineRef = useRef<BatchActivityLogLine | null>(lines[0] ?? null)
  const showSeedsRef = useRef<boolean>(showSeeds)
  const isRunningRef = useRef<boolean>(status === 'Running')
  const lastSeenSampleIdRef = useRef<number | null>(null)
  const hasPreviousSampleRef = useRef<boolean>(false)
  const sampleArrivalMsRef = useRef<number>(0)

  const isRunning = status === 'Running'
  const newestLine = lines[0] ?? null
  latestLineRef.current = newestLine
  showSeedsRef.current = showSeeds
  isRunningRef.current = isRunning

  const writeTickerStaticOrPlain = useCallback((): void => {
    const running = isRunningRef.current
    const sample = latestLineRef.current
    if (!running || !sample) {
      if (indexNodeRef.current) indexNodeRef.current.textContent = STATIC_INDEX_PLACEHOLDER
      if (addressNodeRef.current) addressNodeRef.current.textContent = STATIC_ADDRESS_PLACEHOLDER
      if (secretNodeRef.current) secretNodeRef.current.textContent = STATIC_SECRET_PLACEHOLDER
      return
    }
    const revealOn = showSeedsRef.current
    if (indexNodeRef.current) indexNodeRef.current.textContent = buildTickerIndexText(sample.index, true)
    if (addressNodeRef.current) addressNodeRef.current.textContent = sample.derivedAddress
    if (secretNodeRef.current) {
      secretNodeRef.current.textContent = buildTickerSecretText(sample.seedPhrase ?? null, revealOn, true, true)
    }
  }, [])

  const stopTickerLoop = useCallback((): void => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = null
    }
    writeTickerStaticOrPlain()
  }, [writeTickerStaticOrPlain])

  useEffect(() => {
    setEffectsEnabled(readStoredBooleanPref(WORDLIST_LOG_EFFECTS_STORAGE_KEY, true))
    setShowHistory(readStoredBooleanPref(WORDLIST_LOG_HISTORY_STORAGE_KEY, false))
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReducedMotion(mq.matches)
    if (mq.matches) setAutoPaused(true)
    const onChange = (ev: MediaQueryListEvent): void => {
      setReducedMotion(ev.matches)
      if (ev.matches) { stopTickerLoop(); setAutoPaused(true) }
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [stopTickerLoop])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault()
        onHideNow()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onHideNow])

  useEffect(() => {
    if (isLogPaused || !isRunning) {
      stopTickerLoop()
      if (isLogPaused) setAutoPaused(true)
    }
  }, [isLogPaused, isRunning, stopTickerLoop])

  useEffect(() => {
    const onVisChange = (): void => {
      if (document.visibilityState === 'hidden') {
        stopTickerLoop()
        setAutoPaused(true)
      }
    }
    document.addEventListener('visibilitychange', onVisChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisChange)
      stopTickerLoop()
    }
  }, [stopTickerLoop])

  const isEffectsPaused = autoPaused || isLogPaused || reducedMotion
  const isEffectsActive = effectsEnabled && !isEffectsPaused

  useEffect(() => {
    if (lines.length === 0) {
      lastSeenSampleIdRef.current = null
      hasPreviousSampleRef.current = false
      sampleArrivalMsRef.current = 0
      writeTickerStaticOrPlain()
      return
    }
    if (newestLine && newestLine.id !== lastSeenSampleIdRef.current) {
      if (lastSeenSampleIdRef.current !== null) {
        hasPreviousSampleRef.current = true
        sampleArrivalMsRef.current = performance.now()
      }
      lastSeenSampleIdRef.current = newestLine.id
    }
    writeTickerStaticOrPlain()
  }, [lines.length, newestLine, showSeeds, status, writeTickerStaticOrPlain])

  useEffect(() => {
    if (!isRunning || !isEffectsActive) {
      stopTickerLoop()
      return
    }
    let lastTickMs = 0
    const step = (now: number): void => {
      if (!isRunningRef.current) {
        rafIdRef.current = null
        writeTickerStaticOrPlain()
        return
      }
      const frameStart = performance.now()
      if (lastTickMs === 0 || now - lastTickMs >= TICKER_FRAME_INTERVAL_MS) {
        lastTickMs = now
        const sample = latestLineRef.current
        if (!sample) {
          writeTickerStaticOrPlain()
        } else {
          const revealOn = showSeedsRef.current
          const hasPrev = hasPreviousSampleRef.current
          let settleProgress: number | null = 1
          if (hasPrev && sampleArrivalMsRef.current > 0) {
            const elapsed = now - sampleArrivalMsRef.current
            settleProgress = elapsed < TICKER_SETTLE_DURATION_MS ? Math.max(0, elapsed / TICKER_SETTLE_DURATION_MS) : 1
          }
          if (indexNodeRef.current) indexNodeRef.current.textContent = buildTickerIndexText(sample.index, true)
          if (addressNodeRef.current) {
            addressNodeRef.current.textContent = buildTickerAddressText(sample.derivedAddress, settleProgress, true, hasPrev)
          }
          if (secretNodeRef.current) {
            secretNodeRef.current.textContent = buildTickerSecretText(sample.seedPhrase ?? null, revealOn, true, true)
          }
        }
      }
      if (performance.now() - frameStart > TICKER_MAX_FRAME_MS) {
        rafIdRef.current = null
        writeTickerStaticOrPlain()
        setAutoPaused(true)
        return
      }
      rafIdRef.current = requestAnimationFrame(step)
    }
    rafIdRef.current = requestAnimationFrame(step)
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
    }
  }, [isRunning, isEffectsActive, stopTickerLoop, writeTickerStaticOrPlain])

  const handleToggleEffects = (): void => {
    if (effectsEnabled && isEffectsPaused && !reducedMotion && !isLogPaused) { setAutoPaused(false); return }
    const next = !effectsEnabled
    setEffectsEnabled(next)
    if (next && !reducedMotion && !isLogPaused) setAutoPaused(false)
    else stopTickerLoop()
    writeStoredBooleanPref(WORDLIST_LOG_EFFECTS_STORAGE_KEY, next)
  }

  const handleToggleHistory = (): void => {
    const next = !showHistory
    setShowHistory(next)
    writeStoredBooleanPref(WORDLIST_LOG_HISTORY_STORAGE_KEY, next)
  }

  const initialSample = isRunning ? (lines[0] ?? null) : null
  const initialIndexText = initialSample ? `#${initialSample.index}` : STATIC_INDEX_PLACEHOLDER
  const initialAddressText = initialSample ? initialSample.derivedAddress : STATIC_ADDRESS_PLACEHOLDER
  const initialSecretText = initialSample
    ? buildTickerSecretText(initialSample.seedPhrase ?? null, showSeeds, true, true)
    : STATIC_SECRET_PLACEHOLDER

  return (
    <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-lg space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400 shrink-0" />
          <h3 className="text-xs sm:text-sm font-semibold text-slate-100">Live Activity Log</h3>
          <span className="text-[11px] font-mono text-slate-400">(24 fps ticker · plain-text secret · 50-line history)</span>
          {effectsEnabled && isEffectsPaused && (
            <span role="status" className="px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wide rounded bg-amber-950/80 border border-amber-500/50 text-amber-300">
              Effects paused
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" role="switch" aria-checked={showHistory} onClick={handleToggleHistory} className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${showHistory ? 'bg-sky-950/70 border-sky-500/60 text-sky-200 hover:bg-sky-900/60' : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'}`}>
            <History className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span>Show history</span><span className="font-mono text-[10px] opacity-80">{showHistory ? 'ON' : 'OFF'}</span>
          </button>

          <button type="button" role="switch" aria-checked={isEffectsActive} onClick={handleToggleEffects} className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${isEffectsActive ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-200 hover:bg-emerald-900/60' : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'}`}>
            <Sparkles className={`w-3.5 h-3.5 shrink-0 ${isEffectsActive ? 'text-emerald-400' : 'text-slate-400'}`} /><span>Effects</span><span className="font-mono text-[10px] opacity-80">{!effectsEnabled ? 'OFF' : isEffectsPaused ? 'PAUSED' : 'ON'}</span>
          </button>

          <button type="button" role="switch" aria-checked={showSeeds} onClick={onToggleShowSeeds} className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${showSeeds ? 'bg-amber-950/70 border-amber-500/70 text-amber-200 hover:bg-amber-900/60' : 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800'}`}>
            {showSeeds ? <Eye className="w-3.5 h-3.5 text-amber-400 shrink-0" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
            <span>Show seeds</span>
            <span className="font-mono text-[10px] opacity-80">{showSeeds ? 'ON' : 'OFF'}</span>
          </button>

          <button type="button" disabled={!showSeeds} onClick={onHideNow} title="Immediately mask all secrets in ticker and history (Shortcut: Ctrl+Shift+H)" className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-rose-200 bg-rose-950/70 border border-rose-500/50 hover:bg-rose-900/70 disabled:opacity-40 rounded cursor-pointer">
            <ShieldOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>Hide now</span>
            <kbd className="hidden sm:inline font-mono text-[10px] text-rose-300/90">Ctrl+Shift+H</kbd>
          </button>

          <button type="button" onClick={onTogglePauseLog} className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
            {isLogPaused ? <Play className="w-3 h-3 text-emerald-400" /> : <Pause className="w-3 h-3 text-amber-400" />}
            <span>{isLogPaused ? 'Resume log' : 'Pause log'}</span>
          </button>

          <button type="button" disabled={lines.length === 0} onClick={onClearLog} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer">
            <Trash2 className="w-3 h-3" /><span>Clear</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-md bg-slate-900/90 border border-slate-800 text-xs font-mono tabular-nums">
        <div className="flex items-center justify-between sm:justify-start gap-2"><span className="text-slate-400">Generated:</span><span className="text-sky-300 font-semibold">{generatedCount.toLocaleString()}</span></div>
        <div className="flex items-center justify-between sm:justify-start gap-2"><span className="text-slate-400">Valid:</span><span className="text-emerald-300 font-semibold">{validCount.toLocaleString()}</span></div>
        <div className="flex items-center justify-between sm:justify-start gap-2"><span className="text-slate-400">Speed/sec:</span><span className="text-violet-300 font-semibold">{speedPerSec > 0 ? `${speedPerSec.toLocaleString()} /s` : '—'}</span></div>
        <div className="flex items-center justify-between sm:justify-start gap-2"><span className="text-slate-400">Elapsed:</span><span className="text-amber-300 font-semibold">{(elapsedMs / 1000).toFixed(1)}s</span></div>
      </div>

      <div aria-label="Live single-row ticker" className={`px-3 py-2.5 rounded-md border font-mono text-xs flex flex-wrap sm:flex-nowrap items-center gap-3 overflow-x-auto ${isRunning && isEffectsActive ? 'bg-emerald-950/25 border-emerald-500/40 shadow-[inset_0_0_14px_rgba(16,185,129,0.16)]' : 'bg-slate-950 border-slate-800'}`}>
        <span ref={indexNodeRef} className="text-sky-300 font-semibold tabular-nums shrink-0 min-w-[4.5rem]">{initialIndexText}</span>
        <span ref={addressNodeRef} className={`font-semibold tracking-tight shrink-0 ${isRunning && initialSample ? 'text-emerald-300' : 'text-slate-400'}`}>{initialAddressText}</span>
        <span ref={secretNodeRef} className={`flex-1 min-w-[16rem] truncate ${isRunning && initialSample && showSeeds ? 'text-amber-200' : 'text-slate-500 select-none'}`}>{initialSecretText}</span>
      </div>

      {showHistory && (
        <div className="rounded-md border border-slate-800 bg-slate-950 overflow-hidden">
          {lines.length === 0 ? (
            <div className="h-20 flex items-center justify-center text-xs font-mono text-slate-500 px-3 text-center">
              No sampled activity lines yet. Press Start to stream live checksum &amp; derivation samples.
            </div>
          ) : (
            <div className={`max-h-60 overflow-y-auto divide-y divide-slate-900 font-mono text-xs ${isEffectsActive ? '[mask-image:linear-gradient(to_bottom,#000_0%,rgba(0,0,0,0.92)_22%,rgba(0,0,0,0.55)_65%,rgba(0,0,0,0.22)_100%)]' : ''}`}>
              {lines.map((line, idx) => {
                const isNewest = idx === 0, isLast = idx === lines.length - 1, isValid = line.checksumStatus === 'valid'
                const visiblePhrase = showSeeds && line.seedPhrase ? line.seedPhrase : null
                return (
                  <div key={line.id} className={`h-9 px-3 flex items-center gap-3 overflow-hidden ${isNewest && isEffectsActive ? 'bg-emerald-950/30 border-l-2 border-l-emerald-400 shadow-[inset_0_0_16px_rgba(16,185,129,0.24)]' : isNewest ? 'bg-sky-950/25' : ''}`}>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">{line.timeText}</span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0 w-12">#{line.index}</span>
                      <span className="shrink-0 text-slate-200">{line.derivedAddress}</span>
                      <span className={`px-1.5 py-0.5 text-[10px] font-semibold uppercase rounded shrink-0 ${isValid ? 'bg-emerald-950/70 border border-emerald-600/50 text-emerald-300' : 'bg-rose-950/70 border border-rose-600/50 text-rose-300'}`}>{isValid ? 'Valid' : 'Invalid'}</span>
                    </div>
                    <div className={`flex-1 min-w-0 max-h-8 overflow-hidden font-mono text-[11px] leading-4 flex items-center ${visiblePhrase ? 'text-amber-200' : 'text-slate-600 select-none'}`}>
                      <span className="truncate">{visiblePhrase ?? MASKED_SEED_PLACEHOLDER}</span>
                      {isLast && isEffectsActive && isRunning && <span aria-hidden="true" className="inline-block w-2 h-3.5 ml-1.5 bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)] animate-[pulse_0.9s_steps(2,start)_infinite] motion-reduce:animate-none shrink-0" />}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}


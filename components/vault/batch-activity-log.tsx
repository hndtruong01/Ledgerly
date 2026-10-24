// components/vault/batch-activity-log.tsx — 50-line live activity log with 30fps 300ms hex-decode effect on newest line, CSS position fade, green glow, and blinking cursor
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, ChevronDown, ChevronUp, Eye, EyeOff, Pause, Play, Sparkles, Trash2 } from 'lucide-react'

export interface BatchActivityLogLine {
  id: number; timeText: string; index: number; derivedAddress: string
  checksumStatus: 'valid' | 'invalid'; seedPhrase?: string
}

export interface BatchActivityLogProps {
  lines: BatchActivityLogLine[]; generatedCount: number; validCount: number
  speedPerSec: number; elapsedMs: number; isLogPaused: boolean
  showSeeds: boolean; showSeedsRemainingSec: number
  onToggleShowSeeds: () => void; onTogglePauseLog: () => void; onClearLog: () => void
}

export const WORDLIST_LOG_EFFECTS_STORAGE_KEY = 'ledgerly.wordlist.log_effects.v1'
const MASKED_SEED_PLACEHOLDER = '•••• •••• •••• •••• •••• •••• •••• •••• •••• •••• •••• ••••'
const DECODE_DURATION_MS = 300
const FRAME_INTERVAL_MS = 1000 / 30
const MAX_FRAME_TIME_MS = 20
const HEX_CHARS = '0123456789abcdef'

const scrambleLeftToRight = (target: string, progress: number): string => {
  if (progress >= 1) return target
  const settledCount = Math.floor(Math.max(0, Math.min(1, progress)) * target.length)
  let out = target.slice(0, settledCount)
  for (let i = settledCount; i < target.length; i += 1) {
    out += target[i] === ' ' ? ' ' : HEX_CHARS[Math.floor(Math.random() * 16)]
  }
  return out
}

const readStoredEffectsPref = (): boolean => {
  if (typeof window === 'undefined') return true
  try {
    const raw = window.localStorage.getItem(WORDLIST_LOG_EFFECTS_STORAGE_KEY)
    return raw === null ? true : raw === 'true'
  } catch { return true }
}

export const BatchActivityLog = ({
  lines, generatedCount, validCount, speedPerSec, elapsedMs,
  isLogPaused, showSeeds, showSeedsRemainingSec,
  onToggleShowSeeds, onTogglePauseLog, onClearLog,
}: BatchActivityLogProps): React.ReactElement => {
  const [mobileOpen, setMobileOpen] = useState<boolean>(false)
  const [effectsEnabled, setEffectsEnabled] = useState<boolean>(() => readStoredEffectsPref())
  const [autoPaused, setAutoPaused] = useState<boolean>(false)
  const [reducedMotion, setReducedMotion] = useState<boolean>(false)
  const [decodeFrame, setDecodeFrame] = useState<{ lineId: number; addrText: string; secretText: string } | null>(null)

  const rafIdRef = useRef<number | null>(null)
  const lastAnimatedIdRef = useRef<number | null>(null)

  const stopDecodeLoop = useCallback((): void => {
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
    setDecodeFrame(null)
  }, [])

  useEffect(() => {
    setEffectsEnabled(readStoredEffectsPref())
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReducedMotion(mq.matches)
    if (mq.matches) setAutoPaused(true)
    const onChange = (ev: MediaQueryListEvent): void => {
      setReducedMotion(ev.matches)
      if (ev.matches) { stopDecodeLoop(); setAutoPaused(true) }
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [stopDecodeLoop])

  useEffect(() => {
    if (isLogPaused) { stopDecodeLoop(); setAutoPaused(true) }
  }, [isLogPaused, stopDecodeLoop])

  useEffect(() => {
    const onVisChange = (): void => {
      if (document.visibilityState === 'hidden') { stopDecodeLoop(); setAutoPaused(true) }
    }
    document.addEventListener('visibilitychange', onVisChange)
    return () => { document.removeEventListener('visibilitychange', onVisChange); stopDecodeLoop() }
  }, [stopDecodeLoop])

  const isEffectsPaused = autoPaused || isLogPaused || reducedMotion
  const isEffectsActive = effectsEnabled && !isEffectsPaused
  const newestLine = lines[0] ?? null

  useEffect(() => {
    if (!isEffectsActive || !newestLine) { stopDecodeLoop(); return }
    if (lastAnimatedIdRef.current === newestLine.id) return
    lastAnimatedIdRef.current = newestLine.id
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }

    const targetAddr = newestLine.derivedAddress
    // Never reference or animate real seed/key values while masked
    const targetSecret = showSeeds && newestLine.seedPhrase ? newestLine.seedPhrase : null
    const lineId = newestLine.id
    const startMs = performance.now()
    let lastTickMs = 0

    const step = (now: number): void => {
      const frameStart = performance.now()
      const elapsed = now - startMs
      if (elapsed >= DECODE_DURATION_MS) { rafIdRef.current = null; setDecodeFrame(null); return }
      if (lastTickMs === 0 || now - lastTickMs >= FRAME_INTERVAL_MS) {
        lastTickMs = now
        const progress = Math.min(1, Math.max(0, elapsed / DECODE_DURATION_MS))
        const addrText = scrambleLeftToRight(targetAddr, progress)
        const secretText = targetSecret ? scrambleLeftToRight(targetSecret, progress) : MASKED_SEED_PLACEHOLDER
        setDecodeFrame({ lineId, addrText, secretText })
      }
      if (performance.now() - frameStart > MAX_FRAME_TIME_MS) {
        rafIdRef.current = null; setDecodeFrame(null); setAutoPaused(true); return
      }
      rafIdRef.current = requestAnimationFrame(step)
    }

    rafIdRef.current = requestAnimationFrame(step)
    return () => { if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null } }
  }, [newestLine, isEffectsActive, showSeeds, stopDecodeLoop])

  const handleToggleEffects = (): void => {
    if (effectsEnabled && isEffectsPaused && !reducedMotion && !isLogPaused) { setAutoPaused(false); return }
    const next = !effectsEnabled
    setEffectsEnabled(next)
    if (next && !reducedMotion && !isLogPaused) setAutoPaused(false)
    else stopDecodeLoop()
    try { window.localStorage.setItem(WORDLIST_LOG_EFFECTS_STORAGE_KEY, String(next)) } catch {}
  }

  return (
    <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-lg space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400 shrink-0" />
          <h3 className="text-xs sm:text-sm font-semibold text-slate-100">Live Activity Log</h3>
          <span className="text-[11px] font-mono text-slate-400">(10 samples/s · 50 lines · 5 renders/s · memory only)</span>
          {effectsEnabled && isEffectsPaused && (
            <span role="status" className="px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wide rounded bg-amber-950/80 border border-amber-500/50 text-amber-300">
              Effects paused
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button" role="switch" aria-checked={isEffectsActive} onClick={handleToggleEffects}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${
              isEffectsActive ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-200 hover:bg-emerald-900/60' : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Sparkles className={`w-3.5 h-3.5 shrink-0 ${isEffectsActive ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Effects</span>
            <span className="font-mono text-[10px] opacity-80">{!effectsEnabled ? 'OFF' : isEffectsPaused ? 'PAUSED' : 'ON'}</span>
          </button>

          <button
            type="button" role="switch" aria-checked={showSeeds} onClick={onToggleShowSeeds}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${
              showSeeds ? 'bg-amber-950/70 border-amber-500/70 text-amber-200 hover:bg-amber-900/60' : 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800'
            }`}
          >
            {showSeeds ? <Eye className="w-3.5 h-3.5 text-amber-400 shrink-0" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
            <span>Show seeds</span>
            <span className="font-mono text-[10px] opacity-80">{showSeeds ? `ON (${showSeedsRemainingSec}s)` : 'OFF'}</span>
          </button>

          <button type="button" onClick={() => setMobileOpen((p) => !p)} aria-expanded={mobileOpen} className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded cursor-pointer">
            <span>{mobileOpen ? 'Hide Log' : 'Show Log'}</span>
            {mobileOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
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

      <div className={`${mobileOpen ? 'block' : 'hidden'} sm:block rounded-md border border-slate-800 bg-slate-950 overflow-hidden`}>
        {lines.length === 0 ? (
          <div className="h-24 flex items-center justify-center text-xs font-mono text-slate-500 px-3 text-center">
            No sampled activity lines yet. Press Start to stream live checksum &amp; derivation samples.
          </div>
        ) : (
          <div className={`max-h-60 overflow-y-auto divide-y divide-slate-900 font-mono text-xs ${isEffectsActive ? '[mask-image:linear-gradient(to_bottom,#000_0%,rgba(0,0,0,0.92)_22%,rgba(0,0,0,0.55)_65%,rgba(0,0,0,0.22)_100%)]' : ''}`}>
            {lines.map((line, idx) => {
              const isNewest = idx === 0, isLast = idx === lines.length - 1, isValid = line.checksumStatus === 'valid'
              const visiblePhrase = showSeeds && line.seedPhrase ? line.seedPhrase : null
              const isAnimatingThisRow = isNewest && isEffectsActive && decodeFrame?.lineId === line.id
              const displayedAddress = isAnimatingThisRow ? decodeFrame.addrText : line.derivedAddress
              const displayedSecret = visiblePhrase ? (isAnimatingThisRow ? decodeFrame.secretText : visiblePhrase) : MASKED_SEED_PLACEHOLDER

              return (
                <div
                  key={line.id}
                  className={`h-9 px-3 flex items-center gap-3 overflow-hidden ${
                    isNewest && isEffectsActive
                      ? 'bg-emerald-950/30 border-l-2 border-l-emerald-400 shadow-[inset_0_0_16px_rgba(16,185,129,0.24),0_0_10px_rgba(16,185,129,0.16)]'
                      : isNewest ? 'bg-sky-950/25' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-500 tabular-nums shrink-0">{line.timeText}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0 w-12">#{line.index}</span>
                    <span className={`shrink-0 w-36 sm:w-44 truncate ${isNewest && isEffectsActive ? 'text-emerald-200 font-semibold' : 'text-slate-200'}`}>{displayedAddress}</span>
                    <span className={`px-1.5 py-0.5 text-[10px] font-semibold uppercase rounded shrink-0 ${isValid ? 'bg-emerald-950/70 border border-emerald-600/50 text-emerald-300' : 'bg-rose-950/70 border border-rose-600/50 text-rose-300'}`}>
                      {isValid ? 'Valid' : 'Invalid'}
                    </span>
                  </div>

                  <div className={`flex-1 min-w-0 max-h-8 overflow-hidden font-mono text-[11px] leading-4 whitespace-normal break-words flex items-center ${visiblePhrase ? 'text-amber-200' : 'text-slate-600 select-none'}`}>
                    <span className="truncate">{displayedSecret}</span>
                    {isLast && isEffectsActive && (
                      <span aria-hidden="true" className="inline-block w-2 h-3.5 ml-1.5 bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)] animate-[pulse_0.9s_steps(2,start)_infinite] motion-reduce:animate-none shrink-0" />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

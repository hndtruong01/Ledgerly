// components/vault/use-batch-ticker.ts — Direct DOM-ref 24fps RAF ticker hook avoiding React re-renders during Wordlist generation
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  buildTickerAddressText,
  buildTickerIndexText,
  buildTickerSecretText,
  readStoredBooleanPref,
  STATIC_ADDRESS_PLACEHOLDER,
  STATIC_INDEX_PLACEHOLDER,
  STATIC_SECRET_PLACEHOLDER,
  TICKER_FRAME_INTERVAL_MS,
  TICKER_MAX_FRAME_MS,
  TICKER_SETTLE_DURATION_MS,
  WORDLIST_LOG_EFFECTS_STORAGE_KEY,
  writeStoredBooleanPref,
} from '@/lib/wordlist-ticker'

export interface BatchTickerLine {
  id: number
  timeText: string
  index: number
  derivedAddress: string
  checksumStatus: 'valid' | 'invalid'
  seedPhrase?: string
}

export const useBatchTicker = (params: {
  isRunning: boolean
  isLogPaused: boolean
  showSeeds: boolean
  lines: BatchTickerLine[]
  onHideNow: () => void
}) => {
  const { isRunning, isLogPaused, showSeeds, lines, onHideNow } = params
  const [effectsEnabled, setEffectsEnabled] = useState<boolean>(() => readStoredBooleanPref(WORDLIST_LOG_EFFECTS_STORAGE_KEY, true))
  const [autoPaused, setAutoPaused] = useState<boolean>(false)
  const [reducedMotion, setReducedMotion] = useState<boolean>(false)

  const indexNodeRef = useRef<HTMLSpanElement | null>(null)
  const addressNodeRef = useRef<HTMLSpanElement | null>(null)
  const secretNodeRef = useRef<HTMLSpanElement | null>(null)
  const rafIdRef = useRef<number | null>(null)
  const latestLineRef = useRef<BatchTickerLine | null>(lines[0] ?? null)
  const showSeedsRef = useRef<boolean>(showSeeds)
  const isRunningRef = useRef<boolean>(isRunning)
  const lastSeenSampleIdRef = useRef<number | null>(null)
  const hasPreviousSampleRef = useRef<boolean>(false)
  const sampleArrivalMsRef = useRef<number>(0)

  const newestLine = lines[0] ?? null
  latestLineRef.current = newestLine
  showSeedsRef.current = showSeeds
  isRunningRef.current = isRunning

  const writeTickerStaticOrPlain = useCallback((): void => {
    const sample = latestLineRef.current
    if (!isRunningRef.current || !sample) {
      if (indexNodeRef.current) indexNodeRef.current.textContent = STATIC_INDEX_PLACEHOLDER
      if (addressNodeRef.current) addressNodeRef.current.textContent = STATIC_ADDRESS_PLACEHOLDER
      if (secretNodeRef.current) secretNodeRef.current.textContent = STATIC_SECRET_PLACEHOLDER
      return
    }
    if (indexNodeRef.current) indexNodeRef.current.textContent = buildTickerIndexText(sample.index, true)
    if (addressNodeRef.current) addressNodeRef.current.textContent = sample.derivedAddress
    if (secretNodeRef.current) secretNodeRef.current.textContent = buildTickerSecretText(sample.seedPhrase ?? null, showSeedsRef.current, true, true)
  }, [])

  const stopTickerLoop = useCallback((): void => {
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
    writeTickerStaticOrPlain()
  }, [writeTickerStaticOrPlain])

  useEffect(() => {
    setEffectsEnabled(readStoredBooleanPref(WORDLIST_LOG_EFFECTS_STORAGE_KEY, true))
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
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); onHideNow() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onHideNow])

  useEffect(() => {
    if (isLogPaused || !isRunning) { stopTickerLoop(); if (isLogPaused) setAutoPaused(true) }
  }, [isLogPaused, isRunning, stopTickerLoop])

  useEffect(() => {
    const onVisChange = (): void => { if (document.visibilityState === 'hidden') { stopTickerLoop(); setAutoPaused(true) } }
    document.addEventListener('visibilitychange', onVisChange)
    return () => { document.removeEventListener('visibilitychange', onVisChange); stopTickerLoop() }
  }, [stopTickerLoop])

  const isEffectsPaused = autoPaused || isLogPaused || reducedMotion
  const isEffectsActive = effectsEnabled && !isEffectsPaused

  useEffect(() => {
    if (lines.length === 0) {
      lastSeenSampleIdRef.current = null; hasPreviousSampleRef.current = false; sampleArrivalMsRef.current = 0
      writeTickerStaticOrPlain(); return
    }
    if (newestLine && newestLine.id !== lastSeenSampleIdRef.current) {
      if (lastSeenSampleIdRef.current !== null) { hasPreviousSampleRef.current = true; sampleArrivalMsRef.current = performance.now() }
      lastSeenSampleIdRef.current = newestLine.id
    }
    writeTickerStaticOrPlain()
  }, [lines.length, newestLine, showSeeds, isRunning, writeTickerStaticOrPlain])

  useEffect(() => {
    if (!isRunning || !isEffectsActive) { stopTickerLoop(); return }
    let lastTickMs = 0
    const step = (now: number): void => {
      if (!isRunningRef.current) { rafIdRef.current = null; writeTickerStaticOrPlain(); return }
      const frameStart = performance.now()
      if (lastTickMs === 0 || now - lastTickMs >= TICKER_FRAME_INTERVAL_MS) {
        lastTickMs = now
        const sample = latestLineRef.current
        if (!sample) writeTickerStaticOrPlain()
        else {
          const hasPrev = hasPreviousSampleRef.current
          let settleProgress: number | null = 1
          if (hasPrev && sampleArrivalMsRef.current > 0) {
            const elapsed = now - sampleArrivalMsRef.current
            settleProgress = elapsed < TICKER_SETTLE_DURATION_MS ? Math.max(0, elapsed / TICKER_SETTLE_DURATION_MS) : 1
          }
          if (indexNodeRef.current) indexNodeRef.current.textContent = buildTickerIndexText(sample.index, true)
          if (addressNodeRef.current) addressNodeRef.current.textContent = buildTickerAddressText(sample.derivedAddress, settleProgress, true, hasPrev)
          if (secretNodeRef.current) secretNodeRef.current.textContent = buildTickerSecretText(sample.seedPhrase ?? null, showSeedsRef.current, true, true)
        }
      }
      if (performance.now() - frameStart > TICKER_MAX_FRAME_MS) { rafIdRef.current = null; writeTickerStaticOrPlain(); setAutoPaused(true); return }
      rafIdRef.current = requestAnimationFrame(step)
    }
    rafIdRef.current = requestAnimationFrame(step)
    return () => { if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null } }
  }, [isRunning, isEffectsActive, stopTickerLoop, writeTickerStaticOrPlain])

  const handleToggleEffects = (): void => {
    if (effectsEnabled && isEffectsPaused && !reducedMotion && !isLogPaused) { setAutoPaused(false); return }
    const next = !effectsEnabled
    setEffectsEnabled(next)
    if (next && !reducedMotion && !isLogPaused) setAutoPaused(false)
    else stopTickerLoop()
    writeStoredBooleanPref(WORDLIST_LOG_EFFECTS_STORAGE_KEY, next)
  }

  return {
    effectsEnabled, isEffectsPaused, isEffectsActive,
    indexNodeRef, addressNodeRef, secretNodeRef, handleToggleEffects,
  }
}

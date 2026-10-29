// components/vault/autostart-countdown-banner.tsx — Countdown and permission banner for URL autostart queries without confirmation prompt
'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, EyeOff, Play, ShieldAlert, Timer, X } from 'lucide-react'
import { clearAutostartFromUrl, writeAllowLinkAutostart } from '@/lib/autostart-manager'

export interface AutostartCountdownBannerProps {
  isAutostartRequested: boolean
  delaySeconds: number
  isAllowed: boolean
  isRunning: boolean
  onStartNow: () => void
  onCancel?: () => void
}

export const AutostartCountdownBanner = ({
  isAutostartRequested,
  delaySeconds,
  isAllowed,
  isRunning,
  onStartNow,
  onCancel,
}: AutostartCountdownBannerProps): React.ReactElement | null => {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(() => Math.max(1, delaySeconds))
  const [isTabVisible, setIsTabVisible] = useState<boolean>(true)
  const [dismissed, setDismissed] = useState<boolean>(false)
  const [localAllowed, setLocalAllowed] = useState<boolean>(isAllowed)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const hasStartedRef = useRef<boolean>(false)
  const onStartNowRef = useRef<() => void>(onStartNow)
  const onCancelRef = useRef<(() => void) | undefined>(onCancel)

  useEffect(() => {
    onStartNowRef.current = onStartNow
    onCancelRef.current = onCancel
  }, [onStartNow, onCancel])

  useEffect(() => {
    setLocalAllowed(isAllowed)
  }, [isAllowed])

  useEffect(() => {
    setSecondsRemaining(Math.max(1, delaySeconds))
    hasStartedRef.current = false
  }, [delaySeconds])

  useEffect(() => {
    const handleVisibility = (): void => {
      setIsTabVisible(document.visibilityState === 'visible')
    }
    document.addEventListener('visibilitychange', handleVisibility)
    setIsTabVisible(document.visibilityState === 'visible')
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  const effectiveAllowed = isAllowed || localAllowed

  useEffect(() => {
    if (!isAutostartRequested || !effectiveAllowed || dismissed || isRunning) {
      if (timerRef.current) clearInterval(timerRef.current)
      return
    }

    timerRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      setSecondsRemaining((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [isAutostartRequested, effectiveAllowed, dismissed, isRunning])

  useEffect(() => {
    if (!isAutostartRequested || !effectiveAllowed || dismissed || isRunning) return
    if (secondsRemaining <= 0 && !hasStartedRef.current) {
      hasStartedRef.current = true
      setDismissed(true)
      if (timerRef.current) clearInterval(timerRef.current)
      clearAutostartFromUrl()
      onCancelRef.current?.()
      onStartNowRef.current()
    }
  }, [secondsRemaining, isAutostartRequested, effectiveAllowed, dismissed, isRunning])

  if (!isAutostartRequested || dismissed || isRunning) return null

  const handleCancel = (): void => {
    setDismissed(true)
    if (timerRef.current) clearInterval(timerRef.current)
    clearAutostartFromUrl()
    onCancelRef.current?.()
  }

  const handleImmediateStart = (): void => {
    hasStartedRef.current = true
    setDismissed(true)
    if (timerRef.current) clearInterval(timerRef.current)
    clearAutostartFromUrl()
    onCancelRef.current?.()
    onStartNowRef.current()
  }

  const handleAllowAndStart = (): void => {
    writeAllowLinkAutostart(true)
    setLocalAllowed(true)
    handleImmediateStart()
  }

  if (!effectiveAllowed) {
    return (
      <div className="rounded-lg border border-amber-500/40 bg-amber-950/40 p-3.5 sm:p-4 text-amber-200 flex flex-wrap items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="text-xs sm:text-sm font-medium">
            <span>Auto-start requested ({delaySeconds}s delay) — allow in </span>
            <Link href="/settings" className="underline font-semibold hover:text-white transition-colors">
              Settings
            </Link>
            <span> or enable now:</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAllowAndStart}
            className="text-xs px-3 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Allow &amp; Start Now</span>
          </button>
          <button
            type="button"
            onClick={handleCancel}
            className="text-xs px-2.5 py-1.5 rounded-md bg-amber-900/60 hover:bg-amber-800 text-amber-100 transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Dismiss</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-indigo-500/40 bg-indigo-950/40 p-3.5 sm:p-4 text-indigo-100 flex flex-wrap items-center justify-between gap-3 shadow-lg">
      <div className="flex items-center gap-3">
        <Timer className="w-5 h-5 text-indigo-400 animate-pulse shrink-0" />
        <div className="space-y-0.5">
          <div className="text-xs sm:text-sm font-semibold flex flex-wrap items-center gap-2">
            <span>Auto-starting in {secondsRemaining}s without confirmation…</span>
            {!isTabVisible && (
              <span className="text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded inline-flex items-center gap-1">
                <EyeOff className="w-3 h-3" /> Paused (tab hidden)
              </span>
            )}
          </div>
          <p className="text-[11px] sm:text-xs text-indigo-300/80">
            Triggered by URL <code className="font-mono">autostart=1&amp;delay={delaySeconds}</code>. Runs automatically when countdown reaches 0s.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleImmediateStart}
          className="text-xs font-semibold px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white transition-colors inline-flex items-center gap-1.5 shadow cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          <span>Start Now</span>
        </button>
        <button
          type="button"
          onClick={handleCancel}
          className="text-xs font-medium px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors inline-flex items-center gap-1 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Cancel</span>
        </button>
      </div>
    </div>
  )
}

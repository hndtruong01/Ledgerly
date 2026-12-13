// components/vault/autostart-countdown-banner.tsx — Cancellable countdown toast when allowLinkAutostart is ON; blocked banner when OFF
'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { EyeOff, ShieldAlert, Timer, X } from 'lucide-react'
import { clearAutostartFromUrl } from '@/lib/autostart-manager'

export interface AutostartCountdownBannerProps {
  isAutostartRequested: boolean
  delaySeconds: number
  isAllowed: boolean
  isCheckingAuth?: boolean
  isRunning: boolean
  onStartNow: () => void
  onCancel?: () => void
}

export const AutostartCountdownBanner = ({
  isAutostartRequested,
  delaySeconds,
  isAllowed,
  isCheckingAuth = false,
  isRunning,
  onStartNow,
  onCancel,
}: AutostartCountdownBannerProps): React.ReactElement | null => {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(() => Math.max(1, delaySeconds))
  const [isTabVisible, setIsTabVisible] = useState<boolean>(true)
  const [dismissed, setDismissed] = useState<boolean>(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const hasStartedRef = useRef<boolean>(false)
  const onStartNowRef = useRef<() => void>(onStartNow)
  const onCancelRef = useRef<(() => void) | undefined>(onCancel)

  useEffect(() => {
    onStartNowRef.current = onStartNow
    onCancelRef.current = onCancel
  }, [onStartNow, onCancel])

  useEffect(() => {
    setSecondsRemaining(Math.max(1, delaySeconds))
    hasStartedRef.current = false
  }, [delaySeconds, isCheckingAuth])

  useEffect(() => {
    const handleVisibility = (): void => {
      setIsTabVisible(document.visibilityState === 'visible')
    }
    document.addEventListener('visibilitychange', handleVisibility)
    setIsTabVisible(document.visibilityState === 'visible')
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  const effectiveAllowed = !isCheckingAuth && isAllowed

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
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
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

  if (isCheckingAuth) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 right-3 left-3 sm:right-4 sm:left-auto sm:max-w-md z-50 rounded-xl border border-slate-700 bg-slate-950/95 backdrop-blur-md p-3.5 sm:p-4 text-slate-200 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shadow-2xl"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Timer className="w-5 h-5 text-sky-400 animate-spin shrink-0" />
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs sm:text-sm font-semibold">Verifying session &amp; auto-start settings…</div>
            <p className="text-[11px] text-slate-400 truncate">Auto-start remains paused until authentication completes.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCancel}
          className="min-h-[44px] sm:min-h-[36px] text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Cancel</span>
        </button>
      </div>
    )
  }

  if (!effectiveAllowed) {
    return (
      <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-950/40 p-3.5 sm:p-4 text-amber-200 flex flex-wrap items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="text-xs sm:text-sm font-medium">
            <span>Link auto-start is blocked (<code className="font-mono">autostart=1&amp;delay={delaySeconds}</code>). Enable &ldquo;Allow link autostart&rdquo; in </span>
            <Link href="/settings" className="underline font-semibold text-amber-100 hover:text-white transition-colors">
              Settings
            </Link>
            <span> to run links automatically.</span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCancel}
          className="min-h-[44px] sm:min-h-[36px] text-xs px-3 py-1.5 rounded-md bg-amber-900/60 hover:bg-amber-800 text-amber-100 transition-colors inline-flex items-center gap-1 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Dismiss</span>
        </button>
      </div>
    )
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 right-3 left-3 sm:right-4 sm:left-auto sm:max-w-md z-50 rounded-xl border border-indigo-500/50 bg-slate-950/95 backdrop-blur-md p-3.5 sm:p-4 text-indigo-100 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shadow-2xl"
    >
      <div className="flex items-center gap-3 min-w-0">
        <Timer className="w-5 h-5 text-indigo-400 animate-pulse shrink-0" />
        <div className="space-y-0.5 min-w-0">
          <div className="text-xs sm:text-sm font-semibold flex flex-wrap items-center gap-2">
            <span>Auto-starting in {secondsRemaining}s…</span>
            {!isTabVisible && (
              <span className="text-[11px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded inline-flex items-center gap-1">
                <EyeOff className="w-3 h-3" /> Paused (tab hidden)
              </span>
            )}
          </div>
          <p className="text-[11px] text-indigo-300/80 truncate">
            Starting automatically after {delaySeconds}s delay (no confirmation required).
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={handleCancel}
        className="min-h-[44px] sm:min-h-[36px] text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
        <span>Cancel</span>
      </button>
    </div>
  )
}

// components/vault/autostart-countdown-banner.tsx — Countdown and permission banner for URL autostart queries
'use client'

import React, { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { Play, ShieldAlert, X, Timer, EyeOff } from 'lucide-react'
import { clearAutostartFromUrl } from '@/lib/autostart-manager'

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
  const [secondsRemaining, setSecondsRemaining] = useState<number>(delaySeconds)
  const [isTabVisible, setIsTabVisible] = useState<boolean>(true)
  const [dismissed, setDismissed] = useState<boolean>(false)
  const timerRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    setSecondsRemaining(delaySeconds)
  }, [delaySeconds])

  useEffect(() => {
    const handleVisibility = (): void => {
      setIsTabVisible(document.visibilityState === 'visible')
    }
    document.addEventListener('visibilitychange', handleVisibility)
    setIsTabVisible(document.visibilityState === 'visible')
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  useEffect(() => {
    if (!isAutostartRequested || !isAllowed || dismissed || isRunning) {
      if (timerRef.current) clearInterval(timerRef.current)
      return
    }

    timerRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return

      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current)
          clearAutostartFromUrl()
          onStartNow()
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [isAutostartRequested, isAllowed, dismissed, isRunning, onStartNow])

  if (!isAutostartRequested || dismissed || isRunning) return null

  const handleCancel = (): void => {
    setDismissed(true)
    if (timerRef.current) clearInterval(timerRef.current)
    clearAutostartFromUrl()
    onCancel?.()
  }

  const handleImmediateStart = (): void => {
    setDismissed(true)
    if (timerRef.current) clearInterval(timerRef.current)
    clearAutostartFromUrl()
    onStartNow()
  }

  if (!isAllowed) {
    return (
      <div className="rounded-lg border border-amber-500/40 bg-amber-950/40 p-4 text-amber-200 flex flex-wrap items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="text-sm font-medium">
            <span>Auto-start blocked: enable in </span>
            <Link href="/settings" className="underline font-semibold hover:text-white transition-colors">
              Settings
            </Link>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCancel}
          className="text-xs px-2.5 py-1 rounded bg-amber-900/60 hover:bg-amber-800 text-amber-100 transition-colors flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" /> Dismiss
        </button>
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-indigo-500/40 bg-indigo-950/40 p-4 text-indigo-100 flex flex-wrap items-center justify-between gap-3 shadow-lg animate-in fade-in duration-200">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-indigo-600/30 border border-indigo-400/30 flex items-center justify-center shrink-0">
          <Timer className="w-4 h-4 text-indigo-300 animate-pulse" />
        </div>
        <div>
          <div className="text-sm font-medium flex items-center gap-2">
            <span>Auto-start scheduled in</span>
            <span className="font-mono text-base font-bold text-indigo-300">{secondsRemaining}s</span>
          </div>
          <div className="text-xs text-indigo-300/80 flex items-center gap-1">
            {!isTabVisible ? (
              <span className="text-amber-300 flex items-center gap-1">
                <EyeOff className="w-3 h-3" /> Paused (tab is hidden)
              </span>
            ) : (
              <span>Tab must stay visible. Caps and worker limits apply.</span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleImmediateStart}
          className="text-xs font-medium px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white transition-colors flex items-center gap-1.5 shadow-sm"
        >
          <Play className="w-3.5 h-3.5 fill-current" /> Start now
        </button>
        <button
          type="button"
          onClick={handleCancel}
          className="text-xs font-medium px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" /> Cancel
        </button>
      </div>
    </div>
  )
}

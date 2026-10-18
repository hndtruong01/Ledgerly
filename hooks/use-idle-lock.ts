// hooks/use-idle-lock.ts — Hook to automatically lock vault after 5 minutes of idle time or tab hide
'use client'

import { useEffect } from 'react'

const IDLE_LOCK_TIMEOUT_MS = 5 * 60 * 1000

export const useIdleLock = (
  isUnlocked: boolean,
  lockVault: () => void
): void => {
  useEffect(() => {
    if (!isUnlocked) return
    let idleTimer = setTimeout(() => lockVault(), IDLE_LOCK_TIMEOUT_MS)

    const resetIdle = (): void => {
      clearTimeout(idleTimer)
      idleTimer = setTimeout(() => lockVault(), IDLE_LOCK_TIMEOUT_MS)
    }

    const handleVisibility = (): void => {
      if (document.visibilityState === 'hidden') {
        clearTimeout(idleTimer)
        lockVault()
      }
    }

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ]

    for (const ev of events) {
      window.addEventListener(ev, resetIdle, { passive: true })
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      clearTimeout(idleTimer)
      for (const ev of events) {
        window.removeEventListener(ev, resetIdle)
      }
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [isUnlocked, lockVault])
}

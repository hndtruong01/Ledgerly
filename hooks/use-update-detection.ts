// hooks/use-update-detection.ts — Visibility-throttled & manual build-ID update checker comparing baked client buildId against GET /api/version (no-store, zero timers)
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getClientBuildVersionInfo, type BuildVersionInfo } from '@/lib/app-version'
import {
  compareBuildVersions,
  parseVersionApiPayload,
  shouldCheckOnVisibilityChange,
  UPDATE_CHECK_THROTTLE_MS,
  type UpdateComparisonResult,
} from '@/lib/update-detection'

export interface UseUpdateDetectionResult {
  localInfo: BuildVersionInfo
  comparison: UpdateComparisonResult
  hasUpdate: boolean
  checking: boolean
  statusMessage: string | null
  checkNow: () => Promise<void>
}

export const useUpdateDetection = (): UseUpdateDetectionResult => {
  const localInfo = useMemo<BuildVersionInfo>(() => getClientBuildVersionInfo(), [])
  const [remoteInfo, setRemoteInfo] = useState<BuildVersionInfo | null>(null)
  const [checking, setChecking] = useState<boolean>(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const lastCheckedAtMsRef = useRef<number | null>(null)
  const inFlightRef = useRef<boolean>(false)

  const performCheck = useCallback(async (manual: boolean): Promise<void> => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    setChecking(true)
    if (manual) setStatusMessage(null)
    try {
      const res = await fetch('/api/version', { method: 'GET', cache: 'no-store' })
      lastCheckedAtMsRef.current = Date.now()
      if (!res.ok) {
        if (manual) setStatusMessage('Update check failed')
        return
      }
      const json: unknown = await res.json().catch(() => null)
      const parsed = parseVersionApiPayload(json)
      if (!parsed) {
        if (manual) setStatusMessage('Invalid version response')
        return
      }
      setRemoteInfo(parsed)
      if (manual) {
        const cmp = compareBuildVersions(localInfo.buildId, parsed)
        setStatusMessage(cmp.hasUpdate ? cmp.bannerText : 'You are on the latest build')
      }
    } catch {
      if (manual) setStatusMessage('Unable to reach /api/version')
    } finally {
      inFlightRef.current = false
      setChecking(false)
    }
  }, [localInfo.buildId])

  const checkNow = useCallback((): Promise<void> => performCheck(true), [performCheck])

  useEffect(() => {
    if (typeof document === 'undefined') return
    if (document.visibilityState === 'visible') {
      void performCheck(false)
    }
    const onVisibilityChange = (): void => {
      if (
        shouldCheckOnVisibilityChange({
          visibilityState: document.visibilityState,
          lastCheckedAtMs: lastCheckedAtMsRef.current,
          nowMs: Date.now(),
          throttleMs: UPDATE_CHECK_THROTTLE_MS,
        })
      ) {
        void performCheck(false)
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [performCheck])

  const comparison = useMemo<UpdateComparisonResult>(
    () => compareBuildVersions(localInfo.buildId, remoteInfo),
    [localInfo.buildId, remoteInfo],
  )

  return {
    localInfo,
    comparison,
    hasUpdate: comparison.hasUpdate,
    checking,
    statusMessage,
    checkNow,
  }
}

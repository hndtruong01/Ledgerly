// components/vault/use-vanity-autostart.ts — Client hook coordinating auth verification, settings delay, and one-shot Vanity autostart lifecycle
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  clearAutostartFromUrl,
  DEFAULT_AUTOSTART_DELAY_SECONDS,
} from '@/lib/autostart-manager'
import {
  claimVanityAutostartOnLoad,
  clearVanityAutostartStrictCache,
  markVanityAutostartInactive,
  verifyAuthAndLoadAutostartSettings,
} from '@/lib/vanity-autostart-guard'

export interface VanityAutostartState {
  requested: boolean
  delay: number
  allowed: boolean
  isCheckingAuth: boolean
  blockedReason: 'refresh' | 'duplicate' | null
  cancel: () => void
  onBannerComplete: () => void
}

export interface VanityAutostartOptions {
  waitForPlanLoad?: boolean
  planLoadFailed?: boolean
}

export const useVanityAutostart = (options?: VanityAutostartOptions): VanityAutostartState => {
  const waitForPlanLoad = Boolean(options?.waitForPlanLoad)
  const planLoadFailed = Boolean(options?.planLoadFailed)
  const [state, setState] = useState<{
    requested: boolean
    delay: number
    allowed: boolean
    isCheckingAuth: boolean
    blockedReason: 'refresh' | 'duplicate' | null
  }>({
    requested: false,
    delay: DEFAULT_AUTOSTART_DELAY_SECONDS,
    allowed: false,
    isCheckingAuth: false,
    blockedReason: null,
  })

  const signatureRef = useRef<string>('')

  useEffect(() => {
    let active = true
    const claim = claimVanityAutostartOnLoad()
    signatureRef.current = claim.signature

    if (!claim.requested) {
      setState({
        requested: false,
        delay: claim.delay,
        allowed: false,
        isCheckingAuth: false,
        blockedReason: claim.blockedReason,
      })
      return () => {
        active = false
      }
    }

    setState({
      requested: true,
      delay: claim.delay,
      allowed: false,
      isCheckingAuth: true,
      blockedReason: null,
    })

    const releaseActive = (): void => {
      markVanityAutostartInactive(claim.signature)
    }
    window.addEventListener('pagehide', releaseActive)

    void verifyAuthAndLoadAutostartSettings().then((verified) => {
      if (!active) return
      if (!verified.authenticated) {
        releaseActive()
        setState((prev) => ({
          ...prev,
          requested: false,
          allowed: false,
          isCheckingAuth: false,
        }))
        return
      }
      const resolvedDelay = claim.hasExplicitDelay ? claim.delay : verified.autostartDelaySeconds
      setState((prev) => ({
        ...prev,
        delay: resolvedDelay,
        allowed: verified.allowLinkAutostart,
        isCheckingAuth: false,
      }))
    })

    return () => {
      active = false
      window.removeEventListener('pagehide', releaseActive)
      releaseActive()
    }
  }, [])

  const finishOrCancel = useCallback((): void => {
    clearAutostartFromUrl()
    clearVanityAutostartStrictCache()
    markVanityAutostartInactive(signatureRef.current)
    setState((prev) => ({
      ...prev,
      requested: false,
      isCheckingAuth: false,
    }))
  }, [])

  useEffect(() => {
    if (planLoadFailed && state.requested) {
      finishOrCancel()
    }
  }, [planLoadFailed, state.requested, finishOrCancel])

  return {
    requested: state.requested,
    delay: state.delay,
    allowed: state.allowed,
    isCheckingAuth: state.isCheckingAuth || waitForPlanLoad,
    blockedReason: state.blockedReason,
    cancel: finishOrCancel,
    onBannerComplete: finishOrCancel,
  }
}

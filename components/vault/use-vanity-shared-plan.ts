// components/vault/use-vanity-shared-plan.ts — Loads ?plan=id Vanity plans from MongoDB after login and coordinates autostart gating
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { VanitySharedPlanDto } from '@/lib/vanity-shared-plan'
import { loadVanitySharedPlanRemote } from '@/lib/vanity-shared-plan-client'

export interface VanitySharedPlanState {
  planId: string | null
  isLoading: boolean
  loadedPlan: VanitySharedPlanDto | null
  error: string | null
  dismiss: () => void
}

const readPlanIdFromLocation = (): string | null => {
  if (typeof window === 'undefined') return null
  const raw = new URLSearchParams(window.location.search).get('plan')?.trim() ?? ''
  return raw.length > 0 ? raw : null
}

export const useVanitySharedPlan = (
  onApplyPlan: (plan: VanitySharedPlanDto) => void
): VanitySharedPlanState => {
  const [planId, setPlanId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [loadedPlan, setLoadedPlan] = useState<VanitySharedPlanDto | null>(null)
  const [error, setError] = useState<string | null>(null)

  const onApplyRef = useRef<(plan: VanitySharedPlanDto) => void>(onApplyPlan)
  onApplyRef.current = onApplyPlan

  useEffect(() => {
    const id = readPlanIdFromLocation()
    setPlanId(id)
    if (!id) {
      setIsLoading(false)
      setError(null)
      return
    }

    let active = true
    setIsLoading(true)
    setError(null)

    void loadVanitySharedPlanRemote(id).then((res) => {
      if (!active) return
      if (!res.ok) {
        setLoadedPlan(null)
        setError(res.error)
        setIsLoading(false)
        return
      }
      setLoadedPlan(res.plan)
      setError(null)
      onApplyRef.current(res.plan)
      setIsLoading(false)
    })

    return () => {
      active = false
    }
  }, [])

  const dismiss = useCallback((): void => {
    setPlanId(null)
    setLoadedPlan(null)
    setError(null)
  }, [])

  return {
    planId,
    isLoading,
    loadedPlan,
    error,
    dismiss,
  }
}

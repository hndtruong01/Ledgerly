// hooks/use-vanity-draft.ts — Client hook managing IndexedDB/localStorage draft hydration, legacy URL import + strip, and debounced persistence
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getDefaultWorkerCount } from '@/lib/vanity'
import {
  clearVanityDraftSync,
  createDebouncedDraftSaver,
  createDefaultVanityDraftState,
  DEFAULT_DRAFT_SAVE_DEBOUNCE_MS,
  estimateVanityDraftBytes,
  hasLegacyVanityUrlParams,
  importLegacyVanityUrlToDraft,
  loadVanityDraft,
  stripLegacyVanityParamsFromUrl,
  type VanityDraftAddressPlan,
  type VanityDraftOptions,
  type VanityDraftState,
} from '@/lib/vanity-draft-store'
import { loadVanityPresets } from '@/lib/vanity-presets'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'
import { VANITY_DRAFT_SCHEMA_VERSION } from '@/lib/vanity-draft-types'

export interface UseVanityDraftParams {
  patterns: VanityPatternInput[]
  targetGroups: VanityTargetGroup[]
  addressPlan: VanityDraftAddressPlan
  options: VanityDraftOptions
  onHydrateDraft: (draft: VanityDraftState) => void
}

export interface UseVanityDraftReturn {
  draftBytes: number
  isHydrated: boolean
  suppressNextSave: () => void
  clearDraftOnly: () => void
  flushNow: () => Promise<boolean>
}

export const useVanityDraft = ({
  patterns,
  targetGroups,
  addressPlan,
  options,
  onHydrateDraft,
}: UseVanityDraftParams): UseVanityDraftReturn => {
  const [isHydrated, setIsHydrated] = useState<boolean>(false)
  const hydratedRef = useRef<boolean>(false)
  const suppressRef = useRef<boolean>(false)
  const onHydrateRef = useRef(onHydrateDraft)
  onHydrateRef.current = onHydrateDraft
  const saverRef = useRef(createDebouncedDraftSaver(DEFAULT_DRAFT_SAVE_DEBOUNCE_MS))

  const draftSnapshot = useMemo<VanityDraftState>(
    () => ({
      v: VANITY_DRAFT_SCHEMA_VERSION,
      updatedAt: Date.now(),
      patterns,
      targetGroups,
      addressPlan,
      options,
    }),
    [patterns, targetGroups, addressPlan, options]
  )
  const latestDraftRef = useRef<VanityDraftState>(draftSnapshot)
  latestDraftRef.current = draftSnapshot
  const initialWorkerRef = useRef<number>(options.workerCount)

  useEffect(() => {
    let active = true
    const saver = saverRef.current
    const runHydrate = async (): Promise<void> => {
      const search = typeof window !== 'undefined' ? window.location.search : ''
      const params = new URLSearchParams(search)
      const hasPlanParam = Boolean(params.get('plan')?.trim())
      const storedDraft = await loadVanityDraft()
      if (!active) return

      if (hasPlanParam) {
        stripLegacyVanityParamsFromUrl()
        hydratedRef.current = true
        setIsHydrated(true)
        return
      }

      if (hasLegacyVanityUrlParams(params)) {
        const res = await importLegacyVanityUrlToDraft({
          search,
          savedPresets: loadVanityPresets(),
          baseDraft: storedDraft ?? createDefaultVanityDraftState(true),
        })
        if (!active) return
        suppressRef.current = true
        onHydrateRef.current(res.draft)
        hydratedRef.current = true
        setIsHydrated(true)
        return
      }

      stripLegacyVanityParamsFromUrl()
      if (storedDraft) {
        suppressRef.current = true
        onHydrateRef.current(storedDraft)
      } else {
        const defaultWorker = getDefaultWorkerCount()
        if (defaultWorker !== initialWorkerRef.current) {
          suppressRef.current = true
          const next = createDefaultVanityDraftState(true)
          next.options.workerCount = defaultWorker
          onHydrateRef.current(next)
        }
      }
      hydratedRef.current = true
      setIsHydrated(true)
    }

    void runHydrate()
    const onPageHide = (): void => {
      if (hydratedRef.current && saver.isPending()) {
        void saver.flush()
      }
    }
    window.addEventListener('pagehide', onPageHide)
    return () => {
      active = false
      window.removeEventListener('pagehide', onPageHide)
      if (hydratedRef.current && saver.isPending()) {
        void saver.flush()
      }
    }
  }, [])

  useEffect(() => {
    if (!hydratedRef.current) return
    if (suppressRef.current) {
      suppressRef.current = false
      return
    }
    saverRef.current.schedule(draftSnapshot)
  }, [draftSnapshot])

  const suppressNextSave = useCallback((): void => {
    suppressRef.current = true
    saverRef.current.cancel()
  }, [])

  const clearDraftOnly = useCallback((): void => {
    suppressRef.current = true
    saverRef.current.cancel()
    clearVanityDraftSync()
  }, [])

  const flushNow = useCallback((): Promise<boolean> => saverRef.current.flush(), [])
  const draftBytes = useMemo(() => estimateVanityDraftBytes(draftSnapshot), [draftSnapshot])

  return { draftBytes, isHydrated, suppressNextSave, clearDraftOnly, flushNow }
}

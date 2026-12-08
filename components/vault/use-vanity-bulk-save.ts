// components/vault/use-vanity-bulk-save.ts — Abortable Pause/Resume/Cancel manual bulk save hook for VanityResultsList
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { setQueuedSavesCount } from '@/lib/app-runtime-guard'
import { createBulkSaveController, type BulkSaveController, type BulkSaveControlState } from '@/lib/bulk-save-controller'
import type { BulkSaveProgress } from '@/lib/storage-backend'
import { executeSaveVanityMatches, type VanityMatchSyncStatus } from '@/lib/vanity-match-saver'
import type { VanityMatchEntry } from '@/lib/vanity-sync'

interface UseVanityBulkSaveParams {
  chain: string
  labelPrefix: string
  activeRunId?: string | null
  onUpdateMatchStatuses?: (updates: Record<string, VanityMatchSyncStatus>) => void
}

export const useVanityBulkSave = ({
  chain,
  labelPrefix,
  activeRunId,
  onUpdateMatchStatuses,
}: UseVanityBulkSaveParams) => {
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
  const [isBulkSaving, setIsBulkSaving] = useState<boolean>(false)
  const [controlState, setControlState] = useState<BulkSaveControlState>({ paused: false, cancelled: false })
  const [statusNote, setStatusNote] = useState<string | null>(null)
  const controllerRef = useRef<BulkSaveController | null>(null)
  const noteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const setTransientNote = useCallback((msg: string): void => {
    setStatusNote(msg)
    if (noteTimerRef.current !== null) clearTimeout(noteTimerRef.current)
    noteTimerRef.current = setTimeout(() => {
      noteTimerRef.current = null
      setStatusNote(null)
    }, 4500)
  }, [])

  const startBulkSave = useCallback(async (
    itemsToSave: VanityMatchEntry[],
    addToWatchlist: boolean,
    listId?: string,
  ): Promise<void> => {
    if (itemsToSave.length === 0 || controllerRef.current !== null) return
    const controller = createBulkSaveController()
    controllerRef.current = controller
    setControlState({ paused: false, cancelled: false })
    setIsBulkSaving(true)
    const unsub = controller.subscribe(setControlState)

    try {
      const res = await executeSaveVanityMatches({
        itemsToSave,
        chain,
        labelPrefix,
        activeRunId,
        addToWatchlist,
        listId,
        controller,
        setBulkProgress,
        onUpdateMatchStatuses,
      })
      if (res.statusNote) setTransientNote(res.statusNote)
    } finally {
      unsub()
      controllerRef.current = null
      setIsBulkSaving(false)
    }
  }, [activeRunId, chain, labelPrefix, onUpdateMatchStatuses, setTransientNote])

  const pauseBulkSave = useCallback((): void => {
    controllerRef.current?.pause()
  }, [])

  const resumeBulkSave = useCallback((): void => {
    controllerRef.current?.resume()
  }, [])

  const cancelBulkSave = useCallback((): void => {
    controllerRef.current?.cancel()
  }, [])

  useEffect(() => {
    setQueuedSavesCount('vanity-bulk', isBulkSaving ? 1 : 0)
  }, [isBulkSaving])

  useEffect(() => () => {
    setQueuedSavesCount('vanity-bulk', 0)
    controllerRef.current?.cancel()
    if (noteTimerRef.current !== null) clearTimeout(noteTimerRef.current)
  }, [])

  return {
    bulkProgress,
    isBulkSaving,
    controlState,
    statusNote,
    setStatusNote: setTransientNote,
    startBulkSave,
    pauseBulkSave,
    resumeBulkSave,
    cancelBulkSave,
  }
}

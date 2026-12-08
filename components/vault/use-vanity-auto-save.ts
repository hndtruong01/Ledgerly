// components/vault/use-vanity-auto-save.ts — 4Hz throttled match collector + RAM micro-batch Auto-Save hook for VanityPanel
'use client'

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { setQueuedSavesCount } from '@/lib/app-runtime-guard'
import { AutoSaveQueueManager, readStoredPref, VANITY_AUTO_SAVE_KEY } from '@/lib/autostart-manager'
import type { BulkSaveProgress } from '@/lib/storage-backend'
import { computeAddressSpecialnessScore, readStorageManagementConfig } from '@/lib/storage-management'
import { createVanityAutoSaveBatcher, type VanityAutoSaveBatcher } from '@/lib/vanity-auto-save-batcher'
import type { VanityMatchSyncStatus } from '@/lib/vanity-match-saver'
import { saveVanityHistory, type VanityRunHistoryEntry } from '@/lib/vanity-presets'
import { writeThroughRecordRun, type VanityMatchEntry } from '@/lib/vanity-sync'

const UI_COMMIT_INTERVAL_MS = 250

export interface UseVanityAutoSaveParams {
  autoSaveMatchesRef: React.MutableRefObject<boolean>
  autoSaveQueueRef: React.MutableRefObject<AutoSaveQueueManager>
  bufferCapRef: React.MutableRefObject<number>
  lowSpecCountRef: React.MutableRefObject<number>
  lowSpecConfirmedRef: React.MutableRefObject<boolean>
  setResults: React.Dispatch<React.SetStateAction<VanityMatchEntry[]>>
  setHistory: React.Dispatch<React.SetStateAction<VanityRunHistoryEntry[]>>
  setBulkProgress: React.Dispatch<React.SetStateAction<BulkSaveProgress | null>>
  setConfirmedSavesCount: React.Dispatch<React.SetStateAction<number>>
  setLowSpecialnessCount: React.Dispatch<React.SetStateAction<number>>
  setLowSpecialnessModalOpen: React.Dispatch<React.SetStateAction<boolean>>
  setAutoSaveCapped: React.Dispatch<React.SetStateAction<boolean>>
}

export const useVanityAutoSave = (params: UseVanityAutoSaveParams) => {
  const paramsRef = useRef<UseVanityAutoSaveParams>(params)
  paramsRef.current = params

  const pendingMatchesRef = useRef<VanityMatchEntry[]>([])
  const pendingStatusesRef = useRef<Record<string, VanityMatchSyncStatus>>({})
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastCommitMsRef = useRef<number>(0)

  const readLiveToggle = useCallback((): boolean => {
    return (
      paramsRef.current.autoSaveMatchesRef.current === true &&
      (typeof window === 'undefined' ? false : readStoredPref(VANITY_AUTO_SAVE_KEY, false))
    )
  }, [])

  const commitUiBuffersNow = useCallback((): void => {
    if (commitTimerRef.current !== null) {
      clearTimeout(commitTimerRef.current)
      commitTimerRef.current = null
    }
    const incoming = pendingMatchesRef.current
    const patches = pendingStatusesRef.current
    const hasPatches = Object.keys(patches).length > 0
    if (incoming.length === 0 && !hasPatches) return

    pendingMatchesRef.current = []
    pendingStatusesRef.current = {}
    lastCommitMsRef.current = performance.now()

    const cap = paramsRef.current.bufferCapRef.current
    paramsRef.current.setResults((prev) => {
      const mergedMap = new Map<string, VanityMatchEntry>()
      for (let i = incoming.length - 1; i >= 0; i -= 1) {
        const m = incoming[i]
        const patched = patches[m.id] ? { ...m, syncStatus: patches[m.id] } : m
        mergedMap.set(m.address.toLowerCase(), patched)
      }
      for (const existing of prev) {
        const k = existing.address.toLowerCase()
        if (!mergedMap.has(k)) {
          mergedMap.set(k, patches[existing.id] ? { ...existing, syncStatus: patches[existing.id] } : existing)
        }
        if (mergedMap.size >= cap) break
      }
      return Array.from(mergedMap.values()).slice(0, cap)
    })
  }, [])

  const scheduleUiCommit = useCallback((): void => {
    const now = performance.now()
    const elapsed = now - lastCommitMsRef.current
    if (elapsed >= UI_COMMIT_INTERVAL_MS && commitTimerRef.current === null) {
      commitUiBuffersNow()
      return
    }
    if (commitTimerRef.current === null) {
      commitTimerRef.current = setTimeout(commitUiBuffersNow, Math.max(0, UI_COMMIT_INTERVAL_MS - elapsed))
    }
  }, [commitUiBuffersNow])

  const batcherRef = useRef<VanityAutoSaveBatcher | null>(null)
  if (!batcherRef.current) {
    batcherRef.current = createVanityAutoSaveBatcher({
      readLiveToggle,
      labelPrefix: 'Vanity',
      onStatusesBatch: (updates) => {
        Object.assign(pendingStatusesRef.current, updates)
        setQueuedSavesCount('vanity-autosave', (batcherRef.current?.getQueuedCount() ?? 0) + (batcherRef.current?.isFlushing() ? 1 : 0))
        scheduleUiCommit()
      },
      onProgress: (prog) => {
        paramsRef.current.setBulkProgress(prog)
        setQueuedSavesCount('vanity-autosave', prog ? Math.max(1, prog.queued ?? 0) : (batcherRef.current?.getQueuedCount() ?? 0))
      },
      onConfirmedSaved: (runId, batchSavedCount) => {
        if (batchSavedCount <= 0) return
        paramsRef.current.autoSaveQueueRef.current.confirmSaved(batchSavedCount)
        const confirmedNow = paramsRef.current.autoSaveQueueRef.current.getSavedCount()
        paramsRef.current.setConfirmedSavesCount(confirmedNow)
        paramsRef.current.setHistory((prev) => {
          const cur = prev.find((r) => r.id === runId)
          if (!cur) return prev
          const upd = { ...cur, savedCount: confirmedNow }
          void writeThroughRecordRun(upd)
          return saveVanityHistory(prev.map((r) => (r.id === runId ? upd : r)))
        })
      },
    })
  }

  const enqueueDiscoveredMatch = useCallback((matchEntry: VanityMatchEntry, runId: string): void => {
    const liveOn = readLiveToggle()
    const hasSecret = matchEntry.secretType === 'seed' ? Boolean(matchEntry.seedPhrase?.trim()) : Boolean(matchEntry.privateKey?.trim())
    const isTargetBlocked = matchEntry.targetQualified === false
    let initialStatus: VanityMatchSyncStatus = liveOn && hasSecret && !isTargetBlocked ? 'Pending' : 'Not saved'

    if (liveOn && hasSecret && !isTargetBlocked) {
      const cfg = readStorageManagementConfig()
      const { score } = computeAddressSpecialnessScore(matchEntry.address, 'evm')
      if (score < cfg.cleanupSpecialnessThreshold) {
        paramsRef.current.lowSpecCountRef.current += 1
        if (paramsRef.current.lowSpecCountRef.current > cfg.autoSaveLowSpecialnessLimit && !paramsRef.current.lowSpecConfirmedRef.current) {
          paramsRef.current.setLowSpecialnessCount(paramsRef.current.lowSpecCountRef.current)
          paramsRef.current.setLowSpecialnessModalOpen(true)
          paramsRef.current.setAutoSaveCapped(true)
          initialStatus = 'Not saved'
        }
      }
    }

    const entryWithSync: VanityMatchEntry = { ...matchEntry, syncStatus: initialStatus }
    pendingMatchesRef.current.push(entryWithSync)
    scheduleUiCommit()

    if (initialStatus === 'Pending') {
      paramsRef.current.autoSaveQueueRef.current.markSeen(matchEntry.address)
      batcherRef.current?.enqueue(entryWithSync, runId)
      setQueuedSavesCount('vanity-autosave', (batcherRef.current?.getQueuedCount() ?? 0) + (batcherRef.current?.isFlushing() ? 1 : 0))
    }
  }, [readLiveToggle, scheduleUiCommit])

  const flushAll = useCallback(async (): Promise<void> => {
    commitUiBuffersNow()
    setQueuedSavesCount('vanity-autosave', (batcherRef.current?.getQueuedCount() ?? 0) + (batcherRef.current?.isFlushing() ? 1 : 0))
    await batcherRef.current?.flush()
    setQueuedSavesCount('vanity-autosave', 0)
    commitUiBuffersNow()
  }, [commitUiBuffersNow])

  const resetAutoSaveRun = useCallback((): void => {
    pendingMatchesRef.current = []
    pendingStatusesRef.current = {}
    if (commitTimerRef.current !== null) {
      clearTimeout(commitTimerRef.current)
      commitTimerRef.current = null
    }
    batcherRef.current?.resetRun()
    setQueuedSavesCount('vanity-autosave', 0)
  }, [])

  const onAutoSaveToggled = useCallback((enabled: boolean): void => {
    if (!enabled) {
      batcherRef.current?.clear('Not saved')
      setQueuedSavesCount('vanity-autosave', 0)
      commitUiBuffersNow()
    }
  }, [commitUiBuffersNow])

  useEffect(() => () => {
    setQueuedSavesCount('vanity-autosave', 0)
    if (commitTimerRef.current !== null) {
      clearTimeout(commitTimerRef.current)
      commitTimerRef.current = null
    }
  }, [])

  return useMemo(
    () => ({ enqueueDiscoveredMatch, flushAll, resetAutoSaveRun, onAutoSaveToggled }),
    [enqueueDiscoveredMatch, flushAll, resetAutoSaveRun, onAutoSaveToggled],
  )
}

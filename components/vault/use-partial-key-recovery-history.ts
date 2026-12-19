// components/vault/use-partial-key-recovery-history.ts — Hybrid localStorage + MongoDB history, opt-in template vault, and throttled checkpoints
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  clearRemoteRecoveryHistory, deleteRemoteRecoveryHistory,
  fetchRemoteRecoveryHistory, getLocalTemplate, getRecordsNeedingRemoteSync,
  isRecordResumable, loadRecoveryHistory, loadSaveTemplatesLocallyFlag,
  MAX_RECOVERY_HISTORY, mergeRecoveryHistory, PKR_HISTORY_KEY,
  pushRemoteRecoveryHistory, pushRemoteRecoveryHistoryBatch, saveLocalTemplate,
  saveRecoveryHistory, setSaveTemplatesLocallyFlag,
  type RecoveryHistoryRecord, type RecoveryHistorySyncState,
} from '@/lib/partial-key-recovery'

const LOCAL_FLUSH_INTERVAL_MS = 2_000
const REMOTE_FLUSH_INTERVAL_MS = 15_000

const sortAndCap = (items: readonly RecoveryHistoryRecord[]): RecoveryHistoryRecord[] =>
  [...items]
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
    .slice(0, MAX_RECOVERY_HISTORY)

export const usePartialKeyRecoveryHistory = () => {
  const [history, setHistory] = useState<RecoveryHistoryRecord[]>([])
  const [saveTemplatesLocally, setSaveTemplatesLocally] = useState<boolean>(false)
  const [syncState, setSyncState] = useState<RecoveryHistorySyncState>('idle')
  const [syncError, setSyncError] = useState<string | null>(null)
  const [isLoadingRemote, setIsLoadingRemote] = useState<boolean>(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set())
  const [templateRevision, setTemplateRevision] = useState<number>(0)

  const historyRef = useRef<RecoveryHistoryRecord[]>([])
  const lastLocalFlushRef = useRef<number>(0)
  const lastRemoteFlushRef = useRef<number>(0)
  const activeRunIdRef = useRef<string | null>(null)

  const applyLocalHistory = useCallback((next: RecoveryHistoryRecord[]): void => {
    const sorted = sortAndCap(next)
    historyRef.current = sorted
    setHistory(sorted)
    saveRecoveryHistory(sorted)
  }, [])

  const showNotice = useCallback((msg: string): void => {
    setNotice(msg)
  }, [])

  const syncNow = useCallback(async (isInitial = false): Promise<void> => {
    if (isInitial) setIsLoadingRemote(true)
    setSyncState('syncing')
    setSyncError(null)
    const res = await fetchRemoteRecoveryHistory('all')
    if (isInitial) setIsLoadingRemote(false)
    if (!res.ok) {
      setSyncState('offline')
      setSyncError(res.error)
      return
    }
    const localSnapshot = historyRef.current
    const pendingUpload = getRecordsNeedingRemoteSync(localSnapshot, res.runs, !isInitial)
    if (pendingUpload.length > 0) {
      const pendingIds = new Set(pendingUpload.map((r) => r.id))
      const uploaded = await pushRemoteRecoveryHistoryBatch(pendingUpload)
      const latestMerged = mergeRecoveryHistory(historyRef.current, res.runs)
      if (!uploaded) {
        applyLocalHistory(
          latestMerged.map((r) => (pendingIds.has(r.id) ? { ...r, source: 'local' as const } : r)),
        )
        setSyncState('offline')
        setSyncError('Sync offline · saved locally')
        return
      }
      const syncedMerged = latestMerged.map((r) => (pendingIds.has(r.id) ? { ...r, source: 'synced' as const } : r))
      applyLocalHistory(syncedMerged)
      lastRemoteFlushRef.current = Date.now()
      setSyncState('synced')
      setSyncError(null)
      if (!isInitial) showNotice(`Synced (${pendingUpload.length} uploaded)`)
      return
    }
    const merged = mergeRecoveryHistory(historyRef.current, res.runs)
    applyLocalHistory(merged)
    setSyncState('synced')
    setSyncError(null)
    if (!isInitial) showNotice('Checkpoint synced')
  }, [applyLocalHistory, showNotice])

  useEffect(() => {
    const local = loadRecoveryHistory()
    historyRef.current = local
    setHistory(local)
    setSaveTemplatesLocally(loadSaveTemplatesLocallyFlag())
    void syncNow(true)
  }, [syncNow])

  const toggleSaveTemplatesLocally = useCallback((enabled: boolean, activeSig?: string, activeTemplate?: string): void => {
    setSaveTemplatesLocallyFlag(enabled)
    setSaveTemplatesLocally(enabled)
    if (enabled) {
      if (activeSig && activeTemplate) saveLocalTemplate(activeSig, activeTemplate)
      showNotice('Local template saving enabled on this device')
    } else {
      showNotice('Template cleared from device')
    }
    setTemplateRevision((r) => r + 1)
  }, [showNotice])

  const pushRecordRemote = useCallback(async (record: RecoveryHistoryRecord): Promise<void> => {
    lastRemoteFlushRef.current = Date.now()
    setSyncState('syncing')
    const ok = await pushRemoteRecoveryHistory(record)
    if (ok) {
      const updated = historyRef.current.map((r) => (r.id === record.id ? { ...r, source: 'synced' as const } : r))
      applyLocalHistory(updated)
      setSyncState('synced')
      setSyncError(null)
    } else {
      setSyncState('offline')
      setSyncError('Sync offline · saved locally')
    }
  }, [applyLocalHistory])

  const commitRecord = useCallback((
    record: RecoveryHistoryRecord,
    opts?: { readonly force?: boolean; readonly rawTemplate?: string },
  ): void => {
    const now = Date.now()
    const force = Boolean(opts?.force)
    if (opts?.rawTemplate && loadSaveTemplatesLocallyFlag()) {
      saveLocalTemplate(record.templateSignature, opts.rawTemplate)
      setTemplateRevision((r) => r + 1)
    }
    if (!force && now - lastLocalFlushRef.current < LOCAL_FLUSH_INTERVAL_MS) return
    lastLocalFlushRef.current = now

    const existing = historyRef.current.filter((r) => r.id !== record.id)
    applyLocalHistory([record, ...existing])
    if (force || now - lastRemoteFlushRef.current >= REMOTE_FLUSH_INTERVAL_MS) {
      void pushRecordRemote(record)
    }
  }, [applyLocalHistory, pushRecordRemote])

  const deleteRun = useCallback(async (id: string): Promise<void> => {
    const next = historyRef.current.filter((r) => r.id !== id)
    applyLocalHistory(next)
    const ok = await deleteRemoteRecoveryHistory(id)
    if (!ok) {
      setSyncState('offline')
      setSyncError('Deleted locally · remote sync offline')
    }
  }, [applyLocalHistory])

  const clearAllHistory = useCallback(async (): Promise<void> => {
    historyRef.current = []
    setHistory([])
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(PKR_HISTORY_KEY)
    }
    const ok = await clearRemoteRecoveryHistory()
    if (!ok) {
      setSyncState('offline')
      setSyncError('Cleared locally · remote sync offline')
    }
  }, [])

  const clearCheckpointMarker = useCallback((id: string): void => {
    setDismissedIds((prev) => {
      const next = new Set(prev)
      next.add(id)
      return next
    })
  }, [])

  const unDismissCheckpoint = useCallback((id: string): void => {
    setDismissedIds((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }, [])

  const lookupLocalTemplate = useCallback((signature: string): string | null => {
    if (!saveTemplatesLocally && templateRevision < 0) return null
    return getLocalTemplate(signature)
  }, [saveTemplatesLocally, templateRevision])

  const findResumableForSignature = useCallback((signature: string): RecoveryHistoryRecord | null => {
    if (!signature) return null
    return history.find((r) => r.templateSignature === signature && isRecordResumable(r) && !dismissedIds.has(r.id)) ?? null
  }, [history, dismissedIds])

  return {
    history,
    saveTemplatesLocally,
    toggleSaveTemplatesLocally,
    syncState,
    syncError,
    isLoadingRemote,
    notice,
    showNotice,
    activeRunIdRef,
    commitRecord,
    deleteRun,
    clearAllHistory,
    syncNow,
    lookupLocalTemplate,
    findResumableForSignature,
    clearCheckpointMarker,
    unDismissCheckpoint,
    templateRevision,
  }
}

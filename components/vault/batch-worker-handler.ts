// components/vault/batch-worker-handler.ts — Event dispatcher and memory/specialness auto-save handlers for BatchGeneratorSection
import type { AutoSaveQueueManager } from '@/lib/autostart-manager'
import { retainRollingBufferWithPinned } from '@/lib/batch-export'
import type { BatchRunMode, BatchThrottle, GeneratedWalletResult } from '@/lib/batch-generator-worker'
import type { BitcoinAddressType } from '@/lib/btc'
import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
import { computeAddressSpecialnessScore, readStorageManagementConfig } from '@/lib/storage-management'
import type { WordlistUrlState } from '@/lib/url-state'
import { WORDLIST_RUNS_STORAGE_KEY, type WordlistBatchRunSummary } from '@/lib/wordlist-run-recorder'
import { saveWordlistWallets } from '@/store/wordlist-save'
import type { ChainFamily } from '@/types/wallet'

export type { WordlistBatchRunSummary }

export const appendWordlistRun = (
  prev: WordlistBatchRunSummary[],
  entry: WordlistBatchRunSummary,
): WordlistBatchRunSummary[] => {
  const next = [entry, ...prev.filter((r) => r.id !== entry.id)].slice(0, 30)
  try {
    window.localStorage.setItem(WORDLIST_RUNS_STORAGE_KEY, JSON.stringify(next))
  } catch {}
  return next
}

export const toThrottleUrl = (t: BatchThrottle): WordlistUrlState['throttle'] =>
  t === 'Low' ? 'low' : t === 'High' ? 'high' : 'medium'

export const toRunModeUrl = (m: BatchRunMode): WordlistUrlState['mode'] =>
  m === 'duration' ? 'secs' : m === 'until-stopped' ? 'until' : 'qty'

export interface ProcessBatchProgressItemsParams {
  items: GeneratedWalletResult[]
  getAutoSaveToggle: () => boolean
  targetSet: ReadonlySet<string>
  soundAlert: boolean
  playTone: () => void
  stopOnMatch: boolean
  bufferCap: number
  pinnedIndices: ReadonlySet<number>
  chainFamily: ChainFamily
  chainSlug?: string
  addressType?: BitcoinAddressType
  labelPrefix: string
  batchId: string
  runId: string
  lowSpecCountRef: { current: number }
  lowSpecConfirmedRef: { current: boolean }
  autoSaveQueue: AutoSaveQueueManager
  onNewMatches: (matches: GeneratedWalletResult[]) => void
  onUpdateResults: (updater: (prev: GeneratedWalletResult[]) => GeneratedWalletResult[]) => void
  onIncrementDropped: (count: number) => void
  onSpecialnessPause: (count: number) => void
  onSaveProgress: (prog: BulkSaveProgress | null) => void
  onItemsSaved: (indices: number[]) => void
}

export const processBatchProgressItems = (params: ProcessBatchProgressItemsParams): boolean => {
  const {
    items, getAutoSaveToggle, targetSet, soundAlert, playTone, stopOnMatch, bufferCap, pinnedIndices,
    chainFamily, chainSlug, addressType, labelPrefix, batchId, runId, lowSpecCountRef, lowSpecConfirmedRef,
    autoSaveQueue, onNewMatches, onUpdateResults, onIncrementDropped, onSpecialnessPause, onSaveProgress, onItemsSaved,
  } = params
  if (items.length === 0) return false
  const isAutoNow = getAutoSaveToggle()
  const tagged = items.map((item): GeneratedWalletResult => ({
    ...item,
    ...(item.matchedTarget || targetSet.has(item.address.toLowerCase()) ? { matchedTarget: true } : {}),
    syncStatus: isAutoNow ? 'Pending' : 'Not saved',
  }))
  const newlyMatched = tagged.filter((i) => i.matchedTarget)
  if (newlyMatched.length > 0) {
    onNewMatches(newlyMatched)
    if (soundAlert) playTone()
    if (stopOnMatch) return true
  }
  onUpdateResults((prev) => {
    const { retained, evictedCount } = retainRollingBufferWithPinned([...prev, ...tagged], pinnedIndices, bufferCap)
    if (evictedCount > 0) onIncrementDropped(evictedCount)
    return retained
  })
  if (isAutoNow) {
    const cfg = readStorageManagementConfig()
    for (const it of tagged) {
      if (computeAddressSpecialnessScore(it.address, chainFamily).score < cfg.cleanupSpecialnessThreshold) {
        lowSpecCountRef.current += 1
      }
    }
    if (lowSpecCountRef.current > cfg.autoSaveLowSpecialnessLimit && !lowSpecConfirmedRef.current) {
      onSpecialnessPause(lowSpecCountRef.current)
      return true
    }
    void saveWordlistWallets({
      items: tagged, trigger: 'auto', getAutoSaveToggle, autoSaveQueue,
      chainFamily, ...(chainSlug ? { chainSlug } : {}), addressType, labelPrefix, batchId, runId, onBulkProgress: onSaveProgress,
    }).then((res) => {
      const savedSet = new Set(res.savedIndices), failedSet = new Set(res.failedIndices)
      if (res.savedIndices.length > 0) onItemsSaved(res.savedIndices)
      onUpdateResults((prev) =>
        prev.map((r) => (savedSet.has(r.index) ? { ...r, syncStatus: 'Saved' } : failedSet.has(r.index) ? { ...r, syncStatus: 'Not saved, retry' } : r)),
      )
    })
  }
  return false
}

export interface SaveUnsavedWordlistResultsParams {
  results: GeneratedWalletResult[]
  ackedIndices: ReadonlySet<number>
  chainFamily: ChainFamily
  chainSlug?: string
  addressType: BitcoinAddressType
  labelPrefix: string
  batchId: string
  runId: string
  onBulkProgress: (prog: BulkSaveProgress | null) => void
  onUpdateResults: (updater: (prev: GeneratedWalletResult[]) => GeneratedWalletResult[]) => void
  onItemsSaved: (indices: number[]) => void
}

export const saveUnsavedWordlistResults = async (params: SaveUnsavedWordlistResultsParams): Promise<void> => {
  const unsaved = params.results.filter((r) => r.syncStatus !== 'Saved' && !params.ackedIndices.has(r.index))
  if (unsaved.length === 0) return
  const res = await saveWordlistWallets({
    items: unsaved, trigger: 'manual', getAutoSaveToggle: () => true,
    chainFamily: params.chainFamily, ...(params.chainSlug ? { chainSlug: params.chainSlug } : {}), addressType: params.addressType, labelPrefix: params.labelPrefix,
    batchId: params.batchId, runId: params.runId, onBulkProgress: params.onBulkProgress,
  })
  const savedSet = new Set(res.savedIndices), failedSet = new Set(res.failedIndices)
  params.onUpdateResults((prev) =>
    prev.map((r) => (savedSet.has(r.index) ? { ...r, syncStatus: 'Saved' } : failedSet.has(r.index) ? { ...r, syncStatus: 'Not saved, retry' } : r)),
  )
  params.onItemsSaved(res.savedIndices)
}

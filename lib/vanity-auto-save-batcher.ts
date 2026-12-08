// lib/vanity-auto-save-batcher.ts — Micro-batch RAM-only Auto-Save queue (25 items or 2s) for lag-free Vanity runs
import { yieldToBrowserFrame } from '@/lib/bulk-save-controller'
import { getStorageBackend, type BulkSaveProgress, type BulkWalletSaveItem, type StorageSaveOptions } from '@/lib/storage-backend'
import { buildVanityAutoSaveItem } from '@/lib/vanity-auto-saver'
import { writeThroughSaveVanityMatchesBulk } from '@/lib/vanity-match-meta-client'
import type { VanityMatchSyncStatus } from '@/lib/vanity-match-saver'
import type { VanityMatchEntry } from '@/lib/vanity-sync'

export const VANITY_AUTOSAVE_BATCH_SIZE = 25
export const VANITY_AUTOSAVE_FLUSH_MS = 2000

interface QueuedAutoSaveItem {
  matchEntry: VanityMatchEntry
  runId: string
  item: BulkWalletSaveItem
}

export interface VanityAutoSaveBatcherOptions {
  batchSize?: number
  flushIntervalMs?: number
  labelPrefix?: string
  readLiveToggle: () => boolean
  onStatusesBatch: (updates: Record<string, VanityMatchSyncStatus>) => void
  onProgress?: (progress: BulkSaveProgress | null) => void
  onConfirmedSaved?: (runId: string, batchSavedCount: number) => void
  saveBackend?: (
    items: readonly BulkWalletSaveItem[],
    onProgress?: (progress: BulkSaveProgress) => void,
    options?: StorageSaveOptions,
  ) => Promise<BulkSaveProgress>
  saveMetaBulk?: (matches: readonly VanityMatchEntry[]) => Promise<boolean>
}

export interface VanityAutoSaveBatcher {
  enqueue: (matchEntry: VanityMatchEntry, runId: string) => void
  flush: () => Promise<void>
  clear: (markRemainingStatus?: VanityMatchSyncStatus) => void
  getQueuedCount: () => number
  isFlushing: () => boolean
  resetRun: () => void
}

export const createVanityAutoSaveBatcher = (
  options: VanityAutoSaveBatcherOptions,
): VanityAutoSaveBatcher => {
  const batchSize = Math.max(1, Math.min(200, options.batchSize ?? VANITY_AUTOSAVE_BATCH_SIZE))
  const flushIntervalMs = Math.max(100, options.flushIntervalMs ?? VANITY_AUTOSAVE_FLUSH_MS)
  const labelPrefix = options.labelPrefix ?? 'Vanity'
  const saveBackendFn = options.saveBackend ?? ((items, onProg, opts) => getStorageBackend('vanity').save(items, onProg, opts))
  const saveMetaFn = options.saveMetaBulk ?? writeThroughSaveVanityMatchesBulk

  const seenAddresses = new Set<string>()
  const pendingQueue: QueuedAutoSaveItem[] = []
  let flushTimer: ReturnType<typeof setTimeout> | null = null
  let activeFlushPromise: Promise<void> | null = null

  const clearTimer = (): void => {
    if (flushTimer !== null) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
  }

  const runFlushLoop = async (): Promise<void> => {
    clearTimer()
    while (pendingQueue.length > 0) {
      if (!options.readLiveToggle()) {
        const cancelledUpdates: Record<string, VanityMatchSyncStatus> = {}
        while (pendingQueue.length > 0) {
          const dropped = pendingQueue.shift()
          if (dropped) cancelledUpdates[dropped.matchEntry.id] = 'Not saved'
        }
        if (Object.keys(cancelledUpdates).length > 0) {
          options.onStatusesBatch(cancelledUpdates)
        }
        options.onProgress?.(null)
        break
      }

      const batch = pendingQueue.splice(0, batchSize)
      const items = batch.map((b) => b.item)

      try {
        const prog = await saveBackendFn(
          items,
          (p) => options.onProgress?.({ ...p, queued: pendingQueue.length }),
          {
            source: 'vanity',
            actionType: 'auto-save-on-match',
            autoSaveEnabled: options.readLiveToggle(),
          },
        )
        const failedAddrs = new Set(
          prog.failures.map((f) => f.address?.toLowerCase()).filter((a): a is string => typeof a === 'string' && a.length > 0),
        )
        const allOk = prog.failed === 0 && prog.succeeded >= items.length
        const statuses: Record<string, VanityMatchSyncStatus> = {}
        const succeededByRun = new Map<string, number>()
        const succeededMatches: VanityMatchEntry[] = []
        const stillAuto = options.readLiveToggle()

        for (const entry of batch) {
          const ok = allOk || (prog.succeeded > 0 && failedAddrs.size > 0 && !failedAddrs.has(entry.item.address.toLowerCase()))
          statuses[entry.matchEntry.id] = ok ? 'Saved' : stillAuto ? 'Not saved, retry' : 'Not saved'
          if (ok) {
            succeededMatches.push({ ...entry.matchEntry, syncStatus: 'Saved' })
            succeededByRun.set(entry.runId, (succeededByRun.get(entry.runId) ?? 0) + 1)
          }
        }

        if (succeededMatches.length > 0) {
          await saveMetaFn(succeededMatches)
          for (const [rId, cnt] of succeededByRun.entries()) {
            options.onConfirmedSaved?.(rId, cnt)
          }
        }
        options.onStatusesBatch(statuses)
      } catch {
        const stillAuto = options.readLiveToggle()
        const failedStatuses: Record<string, VanityMatchSyncStatus> = {}
        for (const entry of batch) {
          failedStatuses[entry.matchEntry.id] = stillAuto ? 'Not saved, retry' : 'Not saved'
        }
        options.onStatusesBatch(failedStatuses)
      }

      if (pendingQueue.length > 0) {
        await yieldToBrowserFrame()
      }
    }
  }

  const flush = (): Promise<void> => {
    clearTimer()
    if (activeFlushPromise) return activeFlushPromise
    if (pendingQueue.length === 0) return Promise.resolve()
    activeFlushPromise = runFlushLoop().finally(() => {
      activeFlushPromise = null
    })
    return activeFlushPromise
  }

  const enqueue = (matchEntry: VanityMatchEntry, runId: string): void => {
    if (matchEntry.targetQualified === false) {
      options.onStatusesBatch({ [matchEntry.id]: 'Not saved' })
      return
    }
    const addrLower = matchEntry.address.trim().toLowerCase()
    if (!addrLower || seenAddresses.has(addrLower)) return
    seenAddresses.add(addrLower)

    const item = buildVanityAutoSaveItem(matchEntry, runId, labelPrefix)
    if (!item) {
      options.onStatusesBatch({ [matchEntry.id]: 'Not saved, retry' })
      return
    }

    pendingQueue.push({ matchEntry, runId, item })
    if (pendingQueue.length >= batchSize) {
      void flush()
      return
    }
    if (flushTimer === null) {
      flushTimer = setTimeout(() => {
        flushTimer = null
        void flush()
      }, flushIntervalMs)
    }
  }

  const clear = (markRemainingStatus?: VanityMatchSyncStatus): void => {
    clearTimer()
    if (pendingQueue.length > 0 && markRemainingStatus) {
      const updates: Record<string, VanityMatchSyncStatus> = {}
      while (pendingQueue.length > 0) {
        const entry = pendingQueue.shift()
        if (entry) updates[entry.matchEntry.id] = markRemainingStatus
      }
      options.onStatusesBatch(updates)
    } else {
      pendingQueue.length = 0
    }
    options.onProgress?.(null)
  }

  const getQueuedCount = (): number => pendingQueue.length
  const isFlushing = (): boolean => activeFlushPromise !== null

  const resetRun = (): void => {
    clear()
    seenAddresses.clear()
  }

  return { enqueue, flush, clear, getQueuedCount, isFlushing, resetRun }
}

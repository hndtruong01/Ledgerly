// lib/sheets/sheet-bulk-upsert.ts — Adaptive, pauseable, frame-yielding bulk upsert runner for Google Sheets write queue
import {
  computeAdaptiveChunkSize,
  createThrottledProgressEmitter,
  yieldToBrowserFrame,
  type BulkSaveController,
} from '@/lib/bulk-save-controller'
import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
import { markSecretsPresentInCache } from '@/lib/secret-status-client'
import { enqueueSheetWrite, updateSheetWriteQueueItemProgress } from './write-queue'

export interface SheetUpsertChunkResult {
  ok: boolean
  succeededCount: number
  failedCount: number
  failures: Array<{ address?: string; walletId?: string; error: string }>
  raw: Record<string, unknown> | null
  error?: string
}

export interface SheetBulkUpsertOptions {
  chunkSize?: number
  controller?: BulkSaveController
}

export interface SheetUpsertTargetItem {
  id: string
  walletId: string
  address: string
  type: 'watch' | 'seed' | 'key'
  secretType?: 'seed' | 'key' | 'wif'
}

export const executeSheetBulkUpsert = async <T extends SheetUpsertTargetItem>(
  items: readonly T[],
  mapPayload: (item: T) => Record<string, unknown>,
  sendSinglePost: (bodyObj: Record<string, unknown>) => Promise<SheetUpsertChunkResult>,
  readAck: (rec: Record<string, unknown> | null) => { hasAck: boolean; count: number },
  onProgress?: (progress: BulkSaveProgress) => void,
  options?: SheetBulkUpsertOptions,
): Promise<BulkSaveProgress> => {
  const total = items.length
  const chunkSize = computeAdaptiveChunkSize(items, 'sheet', options?.chunkSize)
  const state: BulkSaveProgress = { processed: 0, total, succeeded: 0, failed: 0, failures: [], chunkSize }
  const emitProgress = createThrottledProgressEmitter(onProgress, 250)

  if (total === 0) {
    emitProgress(state, true)
    return state
  }

  const controller = options?.controller

  return enqueueSheetWrite(total, async () => {
    for (let offset = 0; offset < total; offset += chunkSize) {
      if (controller) {
        const ctrlState = controller.getState()
        if (ctrlState.paused && !ctrlState.cancelled) {
          emitProgress({ ...state, paused: true, failures: [...state.failures] }, true)
        }
        const gate = await controller.waitIfPausedOrCancelled()
        if (gate === 'cancelled') {
          state.cancelled = true
          state.paused = false
          emitProgress({ ...state, failures: [...state.failures] }, true)
          break
        }
        if (ctrlState.paused) {
          emitProgress({ ...state, paused: false, failures: [...state.failures] }, true)
        }
      }

      const chunk = items.slice(offset, offset + chunkSize)
      const res = await sendSinglePost({ action: 'upsertWallets', items: chunk.map(mapPayload) })
      if (!res.ok) {
        state.failed += chunk.length
        const msg = res.error ?? 'Sheet upsertWallets failed'
        state.failures.push(
          ...(res.failures.length > 0
            ? res.failures
            : chunk.map((c) => ({ address: c.address, walletId: c.walletId || c.id, error: msg }))),
        )
      } else {
        const ack = readAck(res.raw)
        const chunkFailed = res.failedCount
        const chunkSucceeded = ack.hasAck ? ack.count : Math.max(0, chunk.length - chunkFailed)
        state.succeeded += chunkSucceeded
        state.failed += chunkFailed
        if (res.failures.length > 0) state.failures.push(...res.failures)
        const failedSet = new Set(
          res.failures
            .map((f) => (f.walletId ?? f.address)?.toLowerCase())
            .filter((a): a is string => Boolean(a)),
        )
        const savedKeys = chunk
          .filter(
            (it) =>
              it.type !== 'watch' &&
              !failedSet.has((it.walletId || it.id).toLowerCase()) &&
              !failedSet.has(it.address.toLowerCase()),
          )
          .flatMap((it) => [it.id, it.walletId, it.address])
        if (savedKeys.length > 0 && chunkSucceeded > 0) markSecretsPresentInCache(savedKeys)
      }

      updateSheetWriteQueueItemProgress(chunk.length)
      state.processed = Math.min(total, offset + chunk.length)
      emitProgress({ ...state, failures: [...state.failures] })

      if (offset + chunkSize < total) {
        if (controller?.getState().cancelled) {
          state.cancelled = true
          emitProgress({ ...state, failures: [...state.failures] }, true)
          break
        }
        await yieldToBrowserFrame()
      }
    }
    return state
  })
}

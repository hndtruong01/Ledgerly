// lib/bulk-sync-client.ts — Adaptive chunked bulk client with Pause/Resume/Cancel, frame yielding, and 4Hz progress throttling
import {
  computeAdaptiveChunkSize,
  createThrottledProgressEmitter,
  yieldToBrowserFrame,
} from '@/lib/bulk-save-controller'
import {
  buildAddressChunkPayload,
  buildSecretChunkPayload,
  type BulkResponsePayload,
  type BulkSaveOptions,
  type BulkSaveProgress,
  type BulkWalletSaveItem,
} from '@/lib/bulk-sync-payloads'
import { ensureActiveSession } from '@/lib/secret-client'
import { markSecretsPresentInCache } from '@/lib/secret-status-client'
import type { WalletSaveActionType } from '@/types/wallet'

export const BULK_CHUNK_SIZE = 200
export const WATCHLIST_BULK_CHUNK_SIZE = 500

export type { BulkSaveOptions, BulkSaveProgress, BulkWalletSaveItem }

export const saveWalletsChunkedBulk = async (
  items: readonly BulkWalletSaveItem[],
  onProgress?: (progress: BulkSaveProgress) => void,
  options?: BulkSaveOptions,
): Promise<BulkSaveProgress> => {
  const total = items.length
  const chunkSize = computeAdaptiveChunkSize(items, 'mongodb', options?.chunkSize)
  const state: BulkSaveProgress = { processed: 0, total, succeeded: 0, failed: 0, failures: [], chunkSize }
  const emitProgress = createThrottledProgressEmitter(onProgress, 250)

  if (total === 0) {
    emitProgress(state, true)
    return state
  }

  const effectiveActionType: WalletSaveActionType = options?.actionType ?? 'manual-save'
  const effectiveAutoSaveEnabled = options?.autoSaveEnabled ?? false
  if (effectiveActionType === 'auto-save-on-match' && !effectiveAutoSaveEnabled) {
    throw new Error('Runtime Guard Violation: saveWalletsChunkedBulk blocked because auto-save is OFF.')
  }

  const fetchFn = options?.customFetch ?? fetch
  if (!options?.skipSessionBootstrap && !options?.customFetch) {
    await ensureActiveSession()
  }

  const controller = options?.controller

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
    const invalidItems = chunk.filter((it) => it.type !== 'watch' && (!it.secret || !it.secret.trim()))
    if (invalidItems.length > 0) {
      throw new Error(`Refusing to save ${invalidItems.length} wallet(s): non-watch wallet missing secret. Never saving secretless wallet.`)
    }

    const secretChunk = chunk.filter((it) => it.type !== 'watch')
    const secretPayload = buildSecretChunkPayload(secretChunk)
    const failedAddresses = new Set<string>()

    if (secretPayload.length > 0) {
      try {
        const secRes = await fetchFn('/api/secrets/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ items: secretPayload }),
        })
        const secData: BulkResponsePayload = await secRes.json()
        if (!secRes.ok) {
          state.failed += secretPayload.length
          const msg = secData.error ?? `Secret bulk HTTP ${secRes.status}`
          for (const it of secretChunk) {
            failedAddresses.add(it.address.toLowerCase())
            state.failures.push({ address: it.address, error: msg })
          }
        } else {
          if (secData.failedCount && secData.failedCount > 0) {
            state.failed += secData.failedCount
            if (secData.failures?.length) {
              state.failures.push(...secData.failures)
              for (const f of secData.failures) {
                if (f.address) failedAddresses.add(f.address.toLowerCase())
              }
            }
          }
          const savedKeys: string[] = []
          for (const it of secretChunk) {
            if (!failedAddresses.has(it.address.toLowerCase())) {
              savedKeys.push(it.id, it.address)
            }
          }
          if (savedKeys.length > 0) markSecretsPresentInCache(savedKeys)
        }
      } catch (err: unknown) {
        state.failed += secretPayload.length
        const msg = err instanceof Error ? err.message : 'Network error during secret save'
        for (const it of secretChunk) {
          failedAddresses.add(it.address.toLowerCase())
          state.failures.push({ address: it.address, error: msg })
        }
      }
    }

    const eligibleItems = chunk.filter((it) => !failedAddresses.has(it.address.toLowerCase()))
    if (eligibleItems.length > 0) {
      const addressPayload = buildAddressChunkPayload(eligibleItems)
      try {
        const addrRes = await fetchFn('/api/addresses/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            items: addressPayload,
            actionType: effectiveActionType,
            autoSaveEnabled: effectiveAutoSaveEnabled,
          }),
        })
        const addrData: BulkResponsePayload = await addrRes.json()
        if (!addrRes.ok) {
          state.failed += eligibleItems.length
          const msg = addrData.error ?? `Address bulk HTTP ${addrRes.status}`
          for (const it of eligibleItems) state.failures.push({ address: it.address, error: msg })
        } else {
          state.succeeded += addrData.succeededCount ?? eligibleItems.length
          if (addrData.failedCount) state.failed += addrData.failedCount
          if (addrData.failures?.length) state.failures.push(...addrData.failures)
        }
      } catch (err: unknown) {
        state.failed += eligibleItems.length
        const msg = err instanceof Error ? err.message : 'Network error during address save'
        for (const it of eligibleItems) state.failures.push({ address: it.address, error: msg })
      }
    }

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
}

// lib/bulk-sync-client.ts — Chunked bulk client for /api/addresses/bulk and /api/secrets/bulk with progress reporting
import type { BitcoinAddressType } from '@/lib/btc'
import { ensureActiveSession } from '@/lib/secret-client'
import type { ChainFamily, SeenInEntry, WalletSaveActionType } from '@/types/wallet'

export const BULK_CHUNK_SIZE = 200
export const WATCHLIST_BULK_CHUNK_SIZE = 500

export interface BulkWalletSaveItem {
  id: string
  label: string
  chain: string
  family: ChainFamily
  address: string
  batchId?: string
  runId?: string
  tracked?: boolean
  trackedAt?: string | null
  type: 'watch' | 'seed' | 'key'
  secretType?: 'seed' | 'key' | 'wif'
  secret?: string
  addressType?: BitcoinAddressType
  derivationPath?: string
  tags?: string[]
  note?: string
  contractType?: 'EOA' | 'Contract'
  seenIn?: SeenInEntry[]
  isInternalBatch?: boolean
  isVaultRecovery?: boolean
}

export interface BulkSaveProgress {
  processed: number
  total: number
  succeeded: number
  failed: number
  failures: Array<{ address?: string; error: string }>
}

export interface BulkSaveOptions {
  actionType?: WalletSaveActionType
  autoSaveEnabled?: boolean
  chunkSize?: number
  customFetch?: typeof fetch
  skipSessionBootstrap?: boolean
}

export const saveWalletsChunkedBulk = async (
  items: readonly BulkWalletSaveItem[],
  onProgress?: (progress: BulkSaveProgress) => void,
  options?: BulkSaveOptions,
): Promise<BulkSaveProgress> => {
  const total = items.length
  const state: BulkSaveProgress = { processed: 0, total, succeeded: 0, failed: 0, failures: [] }
  if (total === 0) {
    onProgress?.(state)
    return state
  }

  const effectiveActionType: WalletSaveActionType = options?.actionType ?? 'manual-save'
  const effectiveAutoSaveEnabled = options?.autoSaveEnabled ?? false
  if (effectiveActionType === 'auto-save-on-match' && !effectiveAutoSaveEnabled) {
    throw new Error('Runtime Guard Violation: saveWalletsChunkedBulk blocked because auto-save is OFF.')
  }

  const chunkSize = Math.max(1, Math.min(500, options?.chunkSize ?? BULK_CHUNK_SIZE))
  const fetchFn = options?.customFetch ?? fetch
  if (!options?.skipSessionBootstrap && !options?.customFetch) {
    await ensureActiveSession()
  }

  for (let offset = 0; offset < total; offset += chunkSize) {
    const chunk = items.slice(offset, offset + chunkSize)
    const addressPayload = chunk.map((it) => ({
      id: it.id,
      label: it.label,
      chain: it.chain,
      chainFamily: it.family,
      address: it.address,
      ...(it.batchId ? { batchId: it.batchId } : {}),
      ...(it.runId ? { runId: it.runId } : {}),
      tracked: Boolean(it.tracked),
      ...(it.trackedAt ? { trackedAt: it.trackedAt } : {}),
      type: it.type,
      ...(it.tags ? { tags: it.tags } : {}),
      ...(it.note ? { note: it.note } : {}),
      ...(it.contractType ? { contractType: it.contractType } : {}),
      ...(it.seenIn?.length ? { seenIn: it.seenIn } : {}),
      ...(it.isInternalBatch !== undefined ? { isInternalBatch: it.isInternalBatch } : {}),
      ...(it.isVaultRecovery !== undefined ? { isVaultRecovery: it.isVaultRecovery } : {}),
    }))

    const secretChunk = chunk.filter((it) => Boolean(it.secret && it.secretType))
    const secretPayload = secretChunk.map((it) => ({
      walletId: it.id,
      address: it.address,
      expectedAddress: it.address,
      chain: it.chain,
      family: it.family,
      chainFamily: it.family,
      addressType: it.addressType,
      derivationPath: it.derivationPath,
      type: it.secretType ?? 'seed',
      secret: it.secret ?? '',
    }))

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
      const addrData = (await addrRes.json()) as {
        succeededCount?: number
        failedCount?: number
        failures?: Array<{ address?: string; error: string }>
        error?: string
      }

      if (!addrRes.ok) {
        state.failed += chunk.length
        state.failures.push({ error: addrData.error ?? `Address bulk HTTP ${addrRes.status}` })
      } else {
        let chunkSucceeded = addrData.succeededCount ?? chunk.length
        let chunkFailed = addrData.failedCount ?? 0
        if (addrData.failures?.length) state.failures.push(...addrData.failures)

        if (secretPayload.length > 0) {
          const secRes = await fetchFn('/api/secrets/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ items: secretPayload }),
          })
          const secData = (await secRes.json()) as {
            succeededCount?: number
            failedCount?: number
            failures?: Array<{ address?: string; error: string }>
            error?: string
          }
          if (!secRes.ok) {
            chunkFailed += secretPayload.length
            chunkSucceeded = Math.max(0, chunkSucceeded - secretPayload.length)
            state.failures.push({ error: secData.error ?? `Secret bulk HTTP ${secRes.status}` })
          } else if (secData.failedCount && secData.failedCount > 0) {
            chunkFailed += secData.failedCount
            chunkSucceeded = Math.max(0, chunkSucceeded - secData.failedCount)
            if (secData.failures?.length) state.failures.push(...secData.failures)
          }
        }
        state.succeeded += chunkSucceeded
        state.failed += chunkFailed
      }
    } catch (err: unknown) {
      state.failed += chunk.length
      state.failures.push({ error: err instanceof Error ? err.message : 'Network error during bulk save' })
    }

    state.processed = Math.min(total, offset + chunk.length)
    onProgress?.({ ...state, failures: [...state.failures] })
  }

  return state
}

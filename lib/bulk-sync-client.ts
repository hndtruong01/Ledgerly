// lib/bulk-sync-client.ts — Chunked bulk client for /api/addresses/bulk and /api/secrets/bulk with progress reporting
import type { BitcoinAddressType } from '@/lib/btc'
import { ensureActiveSession } from '@/lib/secret-client'
import { markSecretsPresentInCache } from '@/lib/secret-status-client'
import type { ChainFamily, SeenInEntry, StoredContractType, WalletSaveActionType } from '@/types/wallet'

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
  listIds?: string[]
  note?: string
  contractType?: StoredContractType
  chainTypes?: Record<string, StoredContractType>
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

interface BulkResponsePayload {
  succeededCount?: number
  failedCount?: number
  failures?: Array<{ address?: string; error: string }>
  error?: string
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

    const invalidItems = chunk.filter((it) => it.type !== 'watch' && (!it.secret || !it.secret.trim()))
    if (invalidItems.length > 0) {
      throw new Error(`Refusing to save ${invalidItems.length} wallet(s): non-watch wallet missing secret. Never saving secretless wallet.`)
    }

    const secretChunk = chunk.filter((it) => it.type !== 'watch')
    const secretPayload = secretChunk.map((it) => ({
      walletId: it.id,
      address: it.address,
      expectedAddress: it.address,
      chain: it.chain,
      family: it.family,
      chainFamily: it.family,
      addressType: it.addressType,
      derivationPath: it.derivationPath,
      type: it.secretType ?? (it.type === 'key' ? 'key' : 'seed'),
      secret: it.secret ? it.secret.trim() : '',
    }))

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
          state.failures.push({ error: secData.error ?? `Secret bulk HTTP ${secRes.status}` })
          for (const it of secretChunk) failedAddresses.add(it.address.toLowerCase())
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
          if (savedKeys.length > 0) {
            markSecretsPresentInCache(savedKeys)
          }
        }
      } catch (err: unknown) {
        state.failed += secretPayload.length
        state.failures.push({ error: err instanceof Error ? err.message : 'Network error during secret save' })
        for (const it of secretChunk) failedAddresses.add(it.address.toLowerCase())
      }
    }

    const eligibleItems = chunk.filter((it) => !failedAddresses.has(it.address.toLowerCase()))
    if (eligibleItems.length > 0) {
      const addressPayload = eligibleItems.map((it) => ({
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
        ...(it.listIds?.length ? { listIds: it.listIds } : {}),
        ...(it.note ? { note: it.note } : {}),
        ...(it.contractType ? { contractType: it.contractType } : {}),
        ...(it.chainTypes && Object.keys(it.chainTypes).length > 0 ? { chainTypes: it.chainTypes } : {}),
        ...(it.seenIn?.length ? { seenIn: it.seenIn } : {}),
        ...(it.isInternalBatch !== undefined ? { isInternalBatch: it.isInternalBatch } : {}),
        ...(it.isVaultRecovery !== undefined ? { isVaultRecovery: it.isVaultRecovery } : {}),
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
        const addrData: BulkResponsePayload = await addrRes.json()
        if (!addrRes.ok) {
          state.failed += eligibleItems.length
          state.failures.push({ error: addrData.error ?? `Address bulk HTTP ${addrRes.status}` })
        } else {
          state.succeeded += addrData.succeededCount ?? eligibleItems.length
          if (addrData.failedCount) state.failed += addrData.failedCount
          if (addrData.failures?.length) state.failures.push(...addrData.failures)
        }
      } catch (err: unknown) {
        state.failed += eligibleItems.length
        state.failures.push({ error: err instanceof Error ? err.message : 'Network error during address save' })
      }
    }

    state.processed = Math.min(total, offset + chunk.length)
    onProgress?.({ ...state, failures: [...state.failures] })
  }

  return state
}

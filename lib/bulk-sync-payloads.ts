// lib/bulk-sync-payloads.ts — Shared bulk wallet save types and chunk payload builders
import type { BitcoinAddressType } from '@/lib/btc'
import type { BulkSaveController } from '@/lib/bulk-save-controller'
import type { ChainFamily, SeenInEntry, StoredContractType, WalletSaveActionType } from '@/types/wallet'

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
  wordCount?: 12 | 24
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
  chunkSize?: number
  paused?: boolean
  cancelled?: boolean
  queued?: number
}

export interface BulkSaveOptions {
  actionType?: WalletSaveActionType
  autoSaveEnabled?: boolean
  chunkSize?: number
  customFetch?: typeof fetch
  skipSessionBootstrap?: boolean
  controller?: BulkSaveController
}

export interface BulkResponsePayload {
  succeededCount?: number
  failedCount?: number
  failures?: Array<{ address?: string; error: string }>
  error?: string
}

export const buildSecretChunkPayload = (secretChunk: readonly BulkWalletSaveItem[]) =>
  secretChunk.map((it) => ({
    walletId: it.id,
    address: it.address,
    expectedAddress: it.address,
    chain: it.chain,
    family: it.family,
    chainFamily: it.family,
    addressType: it.addressType,
    derivationPath: it.derivationPath,
    type: it.secretType ?? (it.type === 'key' ? 'key' : 'seed'),
    ...(it.wordCount ? { wordCount: it.wordCount } : {}),
    secret: it.secret ? it.secret.trim() : '',
  }))

export const buildAddressChunkPayload = (eligibleItems: readonly BulkWalletSaveItem[]) =>
  eligibleItems.map((it) => ({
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
    ...(it.wordCount ? { wordCount: it.wordCount } : {}),
    ...(it.tags ? { tags: it.tags } : {}),
    ...(it.listIds?.length ? { listIds: it.listIds } : {}),
    ...(it.note ? { note: it.note } : {}),
    ...(it.contractType ? { contractType: it.contractType } : {}),
    ...(it.chainTypes && Object.keys(it.chainTypes).length > 0 ? { chainTypes: it.chainTypes } : {}),
    ...(it.seenIn?.length ? { seenIn: it.seenIn } : {}),
    ...(it.isInternalBatch !== undefined ? { isInternalBatch: it.isInternalBatch } : {}),
    ...(it.isVaultRecovery !== undefined ? { isVaultRecovery: it.isVaultRecovery } : {}),
  }))

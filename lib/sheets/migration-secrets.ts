// lib/sheets/migration-secrets.ts — RAM-only secret reader for Migrate to Sheet (local store first, else batch client with "Reading keys x/y" progress) and post-migration MongoDB cleanup
import { BULK_DELETE_CHUNK_SIZE, deleteRemoteAddressesChunk } from '@/lib/bulk-delete-client'
import {
  fetchBatchSecretsPaged,
  getCachedBatchSecret,
  type BatchSecretEntry,
  type BatchWalletLookupTarget,
} from '@/lib/secret-batch-client'
import { purgeDeletedWalletsFromClientCaches } from '@/lib/sheets/delete-wallets'
import { recordWalletOrigins } from '@/lib/sheets/wallet-origin'
import {
  migrateMongoWalletsToSheet,
  selectTestBatchWallets,
  type SheetMigrationProgress,
} from '@/lib/sheets/wallets-sync'
import type { Wallet } from '@/types/wallet'

export interface LocalSecretPayload {
  type?: 'watch' | 'seed' | 'key'
  secret?: string
  privateKey?: string
  seedPhrase?: string
  wif?: string
}

export type MigrationSecretLookupFn = (id: string) => LocalSecretPayload | null

const extractNonEmptySecret = (payload: LocalSecretPayload | null | undefined): string => {
  if (!payload) return ''
  return (payload.wif ?? payload.privateKey ?? payload.seedPhrase ?? payload.secret ?? '').trim()
}

const batchEntryToPayload = (entry: BatchSecretEntry): LocalSecretPayload => {
  const trimmed = entry.secret.trim()
  if (entry.type === 'wif') return { type: 'key', secret: trimmed, wif: trimmed, privateKey: trimmed }
  if (entry.type === 'seed') return { type: 'seed', secret: trimmed, seedPhrase: trimmed }
  return { type: 'key', secret: trimmed, privateKey: trimmed }
}

const emitReadingKeysProgress = (
  loaded: number,
  total: number,
  onProgress?: (progress: SheetMigrationProgress) => void,
): void => {
  if (!onProgress) return
  onProgress({
    processed: loaded,
    total,
    succeeded: 0,
    failed: 0,
    refusedNoSecret: [],
    dateComparisons: [],
    migratedIds: [],
    verifiedSheetTotal: null,
    status: 'running',
    message: `Reading keys ${loaded}/${total}`,
  })
}

export const buildMigrationSecretLookup = async (
  wallets: readonly Wallet[],
  localRevealFn: MigrationSecretLookupFn,
  onProgress?: (progress: SheetMigrationProgress) => void,
): Promise<MigrationSecretLookupFn> => {
  const total = wallets.length
  const ramLookup = new Map<string, LocalSecretPayload>()
  const missingTargets: BatchWalletLookupTarget[] = []

  emitReadingKeysProgress(0, total, onProgress)

  let resolvedCount = 0
  for (const w of wallets) {
    const localPayload = localRevealFn(w.id)
    if (localPayload && extractNonEmptySecret(localPayload)) {
      ramLookup.set(w.id, localPayload)
      resolvedCount += 1
      continue
    }
    const cached = getCachedBatchSecret(w.id, w.address)
    if (cached && cached.secret.trim()) {
      ramLookup.set(w.id, batchEntryToPayload(cached))
      resolvedCount += 1
      continue
    }
    missingTargets.push({
      walletId: w.id,
      address: w.address,
      storageOrigin: w.storageOrigin ?? 'mongodb',
    })
  }

  if (resolvedCount > 0) {
    emitReadingKeysProgress(resolvedCount, total, onProgress)
  }

  if (missingTargets.length > 0) {
    const baseResolved = resolvedCount
    const batchMap = await fetchBatchSecretsPaged({
      targets: missingTargets,
      activeMode: 'mongodb',
      onProgress: (batchLoaded) => {
        const current = Math.min(total, baseResolved + batchLoaded)
        emitReadingKeysProgress(current, total, onProgress)
      },
    })
    for (const [walletId, entry] of batchMap.entries()) {
      if (!entry.secret.trim()) continue
      ramLookup.set(walletId, batchEntryToPayload(entry))
    }
  }

  emitReadingKeysProgress(total, total, onProgress)

  return (id: string): LocalSecretPayload | null => {
    const localPayload = localRevealFn(id)
    if (localPayload && extractNonEmptySecret(localPayload)) return localPayload
    const fromRam = ramLookup.get(id)
    if (fromRam && extractNonEmptySecret(fromRam)) return fromRam
    const fromCache = getCachedBatchSecret(id)
    if (fromCache && fromCache.secret.trim()) return batchEntryToPayload(fromCache)
    return null
  }
}

export const runMigrationWithSecretLookup = async (params: {
  wallets: readonly Wallet[]
  localRevealFn: MigrationSecretLookupFn
  testBatchLimit?: number
  onProgress?: (progress: SheetMigrationProgress) => void
}): Promise<SheetMigrationProgress> => {
  const { wallets, localRevealFn, testBatchLimit, onProgress } = params
  const lookupFn = await buildMigrationSecretLookup(wallets, localRevealFn, onProgress)
  const targetWallets =
    typeof testBatchLimit === 'number'
      ? selectTestBatchWallets(wallets, lookupFn, testBatchLimit)
      : wallets
  return migrateMongoWalletsToSheet(targetWallets, lookupFn, onProgress)
}

export const deleteMigratedWalletsFromMongo = async (
  migratedIds: readonly string[],
  onCommitLocalIds?: (ids: string[]) => void,
): Promise<{ ok: boolean; deletedCount: number; error: string | null }> => {
  const uniqueIds = Array.from(new Set(migratedIds.map((id) => id.trim()).filter(Boolean)))
  if (uniqueIds.length === 0) return { ok: true, deletedCount: 0, error: null }
  let deletedCount = 0
  for (let offset = 0; offset < uniqueIds.length; offset += BULK_DELETE_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(offset, offset + BULK_DELETE_CHUNK_SIZE)
    const res = await deleteRemoteAddressesChunk(chunk, [], 'migrated_to_sheet')
    if (!res.ok) return { ok: false, deletedCount, error: res.error ?? 'Failed to delete migrated wallets from MongoDB' }
    purgeDeletedWalletsFromClientCaches(chunk, [], { markDeleted: false })
    recordWalletOrigins(chunk, 'sheet')
    onCommitLocalIds?.(chunk)
    deletedCount += chunk.length
  }
  return { ok: true, deletedCount, error: null }
}

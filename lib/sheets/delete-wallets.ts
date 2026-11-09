// lib/sheets/delete-wallets.ts — Sheet deleteWallets action client and unified cache/origin cleanup on delete
import { isValidWif } from '@/lib/btc'
import { evictDeletedBatchSecrets } from '@/lib/secret-batch-cache'
import { evictSecretsFromStatusCache } from '@/lib/secret-status-client'
import {
  postSheetStoreAction,
  SHEET_CHUNK_SIZE,
  type SheetActionResult,
} from '@/lib/sheets/client'
import {
  isWalletMarkedDeleted,
  isWalletOwnedByStore,
  recordDeletedWalletTargets,
  resolveWalletStorageOrigin,
} from '@/lib/sheets/wallet-origin'
import { removeWalletsFromSheetCache } from '@/lib/sheets/wallets-sync'
import type { BulkWalletSaveItem } from '@/lib/storage-backend'
import type { ChainFamily, TrackedAddress, Wallet } from '@/types/wallet'

export interface SheetDeleteWalletsInput {
  ids?: readonly string[]
  addresses?: readonly string[]
}

export const sheetDeleteWallets = async (
  input: SheetDeleteWalletsInput,
): Promise<SheetActionResult> => {
  const cleanIds = Array.from(new Set((input.ids ?? []).map((id) => id.trim()).filter(Boolean)))
  const cleanAddresses = Array.from(
    new Set((input.addresses ?? []).map((a) => a.trim()).filter(Boolean)),
  )
  if (cleanIds.length === 0 && cleanAddresses.length === 0) {
    return {
      ok: true,
      status: 200,
      succeededCount: 0,
      failedCount: 0,
      failures: [],
      raw: null,
    }
  }

  const maxLen = Math.max(cleanIds.length, cleanAddresses.length)
  let succeededCount = 0
  let failedCount = 0
  let lastRaw: Record<string, unknown> | null = null
  const failures: Array<{ address?: string; walletId?: string; error: string }> = []

  for (let offset = 0; offset < maxLen; offset += SHEET_CHUNK_SIZE) {
    const chunkIds = cleanIds.slice(offset, offset + SHEET_CHUNK_SIZE)
    const chunkAddresses = cleanAddresses.slice(offset, offset + SHEET_CHUNK_SIZE)
    const items = Array.from({ length: Math.max(chunkIds.length, chunkAddresses.length) }, (_, idx) => ({
      ...(chunkIds[idx] ? { id: chunkIds[idx], walletId: chunkIds[idx] } : {}),
      ...(chunkAddresses[idx] ? { address: chunkAddresses[idx] } : {}),
    }))

    const res = await postSheetStoreAction('deleteWallets', {
      ids: chunkIds,
      walletIds: chunkIds,
      addresses: chunkAddresses,
      items,
    })
    lastRaw = res.raw
    if (!res.ok) {
      failedCount += res.failedCount > 0 ? res.failedCount : items.length
      failures.push(
        ...(res.failures.length > 0
          ? res.failures
          : [{ error: res.error ?? 'Sheet deleteWallets chunk failed' }]),
      )
    } else {
      const deletedInChunk =
        res.raw && typeof res.raw.deleted === 'number'
          ? res.raw.deleted
          : res.succeededCount > 0
            ? res.succeededCount
            : items.length
      succeededCount += deletedInChunk
      failedCount += res.failedCount
      failures.push(...res.failures)
    }
  }

  const ok = failedCount === 0
  return {
    ok,
    status: ok ? 200 : 207,
    succeededCount,
    failedCount,
    failures,
    raw: lastRaw,
    ...(ok ? {} : { error: failures[0]?.error ?? 'Sheet deleteWallets failed' }),
  }
}

export const purgeDeletedWalletsFromClientCaches = (
  ids: readonly (string | null | undefined)[],
  addresses: readonly (string | null | undefined)[] = [],
  options?: { markDeleted?: boolean },
): void => {
  if (options?.markDeleted !== false) {
    recordDeletedWalletTargets(ids, addresses)
    const cleanIds = ids.map((i) => (i ?? '').trim()).filter(Boolean)
    const cleanAddrs = addresses.map((a) => (a ?? '').trim()).filter(Boolean)
    removeWalletsFromSheetCache(cleanIds, cleanAddrs)
  }
  const combined = [...ids, ...addresses]
  evictDeletedBatchSecrets(combined)
  evictSecretsFromStatusCache(combined)
}

export const deleteWalletTargetsFromOwners = async (
  wallets: readonly Pick<Wallet, 'id' | 'address' | 'storageOrigin'>[],
  extraIds: readonly string[] = [],
  extraAddresses: readonly string[] = [],
): Promise<void> => {
  const sheetIds: string[] = []
  const sheetAddrs: string[] = []
  for (const w of wallets) {
    const owner = resolveWalletStorageOrigin({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin })
    if (owner === 'sheet') {
      sheetIds.push(w.id)
      sheetAddrs.push(w.address)
    }
  }
  const allIds = Array.from(new Set([...wallets.map((w) => w.id), ...extraIds].filter(Boolean)))
  const allAddrs = Array.from(new Set([...wallets.map((w) => w.address), ...extraAddresses].filter(Boolean)))
  purgeDeletedWalletsFromClientCaches(allIds, allAddrs)
  if (sheetIds.length > 0 || sheetAddrs.length > 0) {
    await sheetDeleteWallets({ ids: sheetIds, addresses: sheetAddrs }).catch(() => {})
  }
  const total = Math.max(allIds.length, allAddrs.length)
  for (let i = 0; i < total; i += 500) {
    const chunkIds = allIds.slice(i, i + 500)
    const chunkAddrs = allAddrs.slice(i, i + 500)
    await fetch('/api/addresses/bulk-delete', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(chunkIds.length > 0 ? { ids: chunkIds } : {}),
        ...(chunkAddrs.length > 0 ? { addresses: chunkAddrs } : {}),
        reason: 'deleted',
      }),
    })
  }
}

export const buildOwnerFilteredLocalUploadItems = async (
  wallets: readonly Wallet[],
  trackedAddresses: readonly TrackedAddress[],
  getSecretFn: (id: string) => Promise<string | null>,
  inferFamilyFn: (item: { chainFamily?: ChainFamily; chain?: string; address?: string }) => ChainFamily,
): Promise<BulkWalletSaveItem[]> => {
  const bulkItems: BulkWalletSaveItem[] = []
  for (const w of wallets) {
    if (isWalletMarkedDeleted({ walletId: w.id, address: w.address })) continue
    if (!isWalletOwnedByStore({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin }, 'mongodb')) continue
    const sec = await getSecretFn(w.id)
    if (!sec) continue
    const fam = w.chainFamily ?? inferFamilyFn(w)
    const isKey = w.type === 'key'
    bulkItems.push({
      id: w.id, label: w.label, chain: w.chain, family: fam, address: w.address,
      batchId: w.batchId, ...(w.runId ? { runId: w.runId } : {}), tracked: false,
      type: w.type, secretType: isKey ? (fam === 'bitcoin' && isValidWif(sec) ? 'wif' : 'key') : 'seed',
      secret: sec, derivationPath: w.derivationPath, ...(w.tags ? { tags: w.tags } : {}),
    })
  }
  for (const t of trackedAddresses) {
    if (isWalletMarkedDeleted({ walletId: t.id, address: t.address })) continue
    if (!isWalletOwnedByStore({ walletId: t.id, address: t.address }, 'mongodb')) continue
    bulkItems.push({
      id: t.id, label: t.label, chain: t.chain, family: t.chainFamily ?? inferFamilyFn(t),
      address: t.address, ...(t.runId ? { runId: t.runId } : {}), tracked: t.tracked,
      ...(t.trackedAt ? { trackedAt: t.trackedAt } : {}), type: 'watch',
      ...(t.tags ? { tags: t.tags } : {}),
    })
  }
  return bulkItems
}

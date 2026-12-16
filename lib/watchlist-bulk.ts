// lib/watchlist-bulk.ts — Unlimited Watchlist shared count source, O(N) single-pass chunk state merger, and 500-item chunked bulk sync
import { resolveMergedContractType } from '@/lib/addresses/contract-type-merge'
import { saveWalletsChunkedBulk, WATCHLIST_BULK_CHUNK_SIZE, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import { getAllEvmChainSlugs, getFamilyAddressKey, mergeBalancesMaps, mergeChainsList, mergeChainTypesMaps, mergeListIds, mergeNotes, mergeTags } from '@/lib/wallet-family-migration'
import { sanitizeWalletTags } from '@/lib/wallet-naming'
import { createWalletEntityId, inferBitcoinAddressType, inferChainFamily, mergeSeenInList, migrateWalletChainSlug } from '@/lib/wallet-store-helpers'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { ChainFamily, TrackedAddress, WatchlistBulkItemInput, WatchlistBulkSaveResult } from '@/types/wallet'
export { WATCHLIST_BULK_CHUNK_SIZE }

export interface WatchlistBulkSelectionSummary<T> {
  allowedItems: T[]; excessCount: number; availableSlots: number
  currentTrackedCount: number; warningMessage: null
}

/**
 * Single shared source of truth for Watchlist tracked count across buttons, dialogs, and bulk add logic.
 */
export const getSharedWatchlistTrackedCount = (
  trackedAddresses: readonly TrackedAddress[],
): number => {
  const trackedKeys = new Set<string>()
  for (const t of trackedAddresses) {
    if (!t.tracked) continue
    trackedKeys.add(getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address))
  }
  return trackedKeys.size
}

export const validateWatchlistBulkCap = <
  T extends { address: string; chain?: string; chainFamily?: ChainFamily; track?: boolean },
>(
  items: readonly T[],
  existingTrackedAddresses: readonly TrackedAddress[],
): WatchlistBulkSelectionSummary<T> => {
  const currentTrackedCount = getSharedWatchlistTrackedCount(existingTrackedAddresses)
  const seenInBatchKeys = new Set<string>()
  const allowedItems: T[] = []

  for (const item of items) {
    const cleanAddr = item.address.trim()
    if (!cleanAddr) continue
    const family = inferChainFamily({ chainFamily: item.chainFamily, chain: item.chain, address: cleanAddr })
    const familyKey = getFamilyAddressKey(family, cleanAddr)
    if (seenInBatchKeys.has(familyKey)) continue
    seenInBatchKeys.add(familyKey)
    allowedItems.push(item)
  }

  return {
    allowedItems,
    excessCount: 0,
    availableSlots: allowedItems.length,
    currentTrackedCount,
    warningMessage: null,
  }
}

export const applyWatchlistChunkToState = (
  currentTrackedAddresses: readonly TrackedAddress[],
  chunkItems: readonly WatchlistBulkItemInput[],
  nowIso: string = formatVietnamIsoTimestamp(),
): {
  nextTrackedAddresses: TrackedAddress[]; upsertedRecords: TrackedAddress[]; bulkSaveItems: BulkWalletSaveItem[]
} => {
  const existingByKey = new Map<string, { index: number; record: TrackedAddress }>()
  const updatedList: TrackedAddress[] = [...currentTrackedAddresses]
  for (let i = 0; i < updatedList.length; i += 1) {
    const t = updatedList[i]
    existingByKey.set(getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address), { index: i, record: t })
  }
  const prependedNew: TrackedAddress[] = []
  const upsertedRecords: TrackedAddress[] = []
  const bulkSaveItems: BulkWalletSaveItem[] = []

  for (const input of chunkItems) {
    const cleanAddr = input.address.trim()
    if (!cleanAddr) continue
    const chainFamily = inferChainFamily({ chainFamily: input.chainFamily, chain: input.chain, address: cleanAddr })
    const cleanChain = migrateWalletChainSlug({ chain: input.chain, chainFamily, address: cleanAddr })
    const addressType = inferBitcoinAddressType({ chainFamily, chain: cleanChain, address: cleanAddr, addressType: input.addressType })
    const familyKey = getFamilyAddressKey(chainFamily, cleanAddr)
    const cleanTags = sanitizeWalletTags(input.tags)
    const track = input.track ?? true
    const resolvedTrackedAt = track ? (input.trackedAt ?? nowIso) : null
    const incomingListIds = mergeListIds(input.listIds, track ? ['watchlist'] : [])

    const found = existingByKey.get(familyKey)
    if (found) {
      const existingT = found.record
      const mergedChains = mergeChainsList(existingT.chains, undefined, cleanChain)
      const mergedBalances = mergeBalancesMaps(existingT.balances, undefined, input.balance, cleanChain)
      const mergedTags = sanitizeWalletTags(mergeTags(existingT.tags, cleanTags))
      const mergedListIds = mergeListIds(existingT.listIds, incomingListIds)
      const mergedNote = mergeNotes(existingT.note, input.note)
      const mergedSeenIn = mergeSeenInList(existingT.seenIn, input.seenIn)
      const mergedChainTypes = mergeChainTypesMaps(
        existingT.chainTypes,
        input.chainTypes,
        existingT.contractType,
        existingT.chain,
        input.contractType,
        cleanChain,
      )
      const resolvedContractType = resolveMergedContractType(existingT.contractType, input.contractType) ?? mergedChainTypes[cleanChain]
      const updatedT: TrackedAddress = {
        ...existingT, createdAt: existingT.createdAt || nowIso, updatedAt: nowIso,
        ...(input.runId ? { runId: input.runId } : {}),
        tracked: track || existingT.tracked,
        ...(track ? { trackedAt: existingT.trackedAt ?? nowIso } : {}),
        chains: mergedChains, balances: mergedBalances,
        ...(mergedTags.length ? { tags: mergedTags } : {}),
        ...(mergedListIds.length ? { listIds: mergedListIds } : {}),
        ...(mergedNote ? { note: mergedNote } : {}),
        ...(resolvedContractType ? { contractType: resolvedContractType } : {}),
        ...(Object.keys(mergedChainTypes).length > 0 ? { chainTypes: mergedChainTypes } : {}),
        ...(mergedSeenIn.length ? { seenIn: mergedSeenIn } : {}),
        ...(input.isInternalBatch !== undefined ? { isInternalBatch: input.isInternalBatch } : {}),
        ...(input.isVaultRecovery !== undefined ? { isVaultRecovery: input.isVaultRecovery } : {}),
      }
      if (found.index >= 0) updatedList[found.index] = updatedT
      else {
        const pIdx = prependedNew.findIndex((p) => p.id === existingT.id)
        if (pIdx >= 0) prependedNew[pIdx] = updatedT
      }
      existingByKey.set(familyKey, { index: found.index, record: updatedT })
      upsertedRecords.push(updatedT)
      bulkSaveItems.push({
        id: updatedT.id, label: updatedT.label, chain: cleanChain, family: chainFamily, address: updatedT.address,
        ...(updatedT.runId ? { runId: updatedT.runId } : {}), tracked: updatedT.tracked, trackedAt: updatedT.trackedAt ?? null,
        type: 'watch',
        ...(updatedT.tags?.length ? { tags: updatedT.tags } : {}),
        ...(updatedT.listIds?.length ? { listIds: updatedT.listIds } : {}),
        ...(updatedT.note ? { note: updatedT.note } : {}),
        ...(updatedT.contractType ? { contractType: updatedT.contractType } : {}),
        ...(updatedT.chainTypes && Object.keys(updatedT.chainTypes).length > 0 ? { chainTypes: updatedT.chainTypes } : {}),
        ...(updatedT.seenIn?.length ? { seenIn: updatedT.seenIn } : {}),
        ...(updatedT.isInternalBatch !== undefined ? { isInternalBatch: updatedT.isInternalBatch } : {}),
        ...(updatedT.isVaultRecovery !== undefined ? { isVaultRecovery: updatedT.isVaultRecovery } : {}),
      })
      continue
    }

    const watchPath = `watch:${(input.batchTag ?? 'Watch').trim() || 'Watch'}`
    const initialChains = chainFamily === 'evm' ? getAllEvmChainSlugs() : [cleanChain]
    const initialChainTypes = mergeChainTypesMaps(input.chainTypes, undefined, input.contractType, cleanChain)
    const nextT: TrackedAddress = {
      id: createWalletEntityId('trk'), label: input.label.trim() || `A-Watch-${cleanAddr.slice(0, 6)}`,
      chain: cleanChain, chains: initialChains, chainFamily, ...(addressType ? { addressType } : {}),
      address: cleanAddr, type: 'watch', derivationPath: watchPath,
      ...(input.runId ? { runId: input.runId } : {}), ...(input.sourceWalletId ? { sourceWalletId: input.sourceWalletId } : {}),
      tracked: track, ...(resolvedTrackedAt ? { trackedAt: resolvedTrackedAt } : {}),
      isInternalBatch: input.isInternalBatch !== undefined ? input.isInternalBatch : !resolvedTrackedAt,
      isVaultRecovery: Boolean(input.isVaultRecovery),
      createdAt: nowIso, updatedAt: nowIso,
      ...(cleanTags.length ? { tags: cleanTags } : {}),
      ...(incomingListIds.length ? { listIds: incomingListIds } : {}),
      ...(input.note ? { note: input.note } : {}),
      ...(input.contractType ? { contractType: input.contractType } : {}),
      ...(Object.keys(initialChainTypes).length > 0 ? { chainTypes: initialChainTypes } : {}),
      ...(input.seenIn?.length ? { seenIn: mergeSeenInList([], input.seenIn) } : {}),
      ...(input.balance ? { balance: input.balance, balances: { [cleanChain]: input.balance } } : {}),
    }
    prependedNew.push(nextT)
    existingByKey.set(familyKey, { index: -1, record: nextT })
    upsertedRecords.push(nextT)
    bulkSaveItems.push({
      id: nextT.id, label: nextT.label, chain: nextT.chain, family: chainFamily, address: nextT.address,
      ...(nextT.runId ? { runId: nextT.runId } : {}), tracked: nextT.tracked, trackedAt: nextT.trackedAt ?? null,
      type: 'watch',
      ...(nextT.tags?.length ? { tags: nextT.tags } : {}),
      ...(nextT.listIds?.length ? { listIds: nextT.listIds } : {}),
      ...(nextT.note ? { note: nextT.note } : {}),
      ...(nextT.contractType ? { contractType: nextT.contractType } : {}),
      ...(nextT.chainTypes && Object.keys(nextT.chainTypes).length > 0 ? { chainTypes: nextT.chainTypes } : {}),
      ...(nextT.seenIn?.length ? { seenIn: nextT.seenIn } : {}),
      ...(nextT.isInternalBatch !== undefined ? { isInternalBatch: nextT.isInternalBatch } : {}),
      ...(nextT.isVaultRecovery !== undefined ? { isVaultRecovery: nextT.isVaultRecovery } : {}),
    })
  }
  return { nextTrackedAddresses: [...prependedNew, ...updatedList], upsertedRecords, bulkSaveItems }
}

export const executeWatchlistBulkChunked = async (params: {
  items: readonly WatchlistBulkItemInput[]
  getTrackedAddresses: () => TrackedAddress[]
  commitChunkToStore: (nextTrackedAddresses: TrackedAddress[], succeeded: boolean, errorMsg: string | null) => void
  chunkSize?: number; enforceCap?: boolean; maxCap?: number; customFetch?: typeof fetch
  onProgress?: (progress: BulkSaveProgress) => void
}): Promise<WatchlistBulkSaveResult> => {
  const { items, getTrackedAddresses, commitChunkToStore, chunkSize = WATCHLIST_BULK_CHUNK_SIZE, customFetch, onProgress } = params
  const selection = validateWatchlistBulkCap(items, getTrackedAddresses())
  const targetItems = selection.allowedItems
  const total = targetItems.length
  const effectiveChunk = Math.max(1, Math.min(500, chunkSize))
  const addedItems: TrackedAddress[] = []
  const failures: Array<{ address?: string; error: string }> = []
  let processed = 0, succeeded = 0, failed = 0

  if (total === 0) {
    onProgress?.({ processed: 0, total: 0, succeeded: 0, failed: 0, failures: [] })
    return { addedItems: [], allowedCount: 0, excessCount: 0, warningMessage: null, processed: 0, succeeded: 0, failed: 0 }
  }

  for (let offset = 0; offset < total; offset += effectiveChunk) {
    const chunk = targetItems.slice(offset, offset + effectiveChunk)
    const { nextTrackedAddresses, upsertedRecords, bulkSaveItems } = applyWatchlistChunkToState(getTrackedAddresses(), chunk)
    addedItems.push(...upsertedRecords)
    const chunkProg = await saveWalletsChunkedBulk(bulkSaveItems, undefined, { actionType: 'manual-save', chunkSize: effectiveChunk, customFetch })
    processed = Math.min(total, offset + chunk.length)
    succeeded += chunkProg.succeeded
    failed += chunkProg.failed
    if (chunkProg.failures.length > 0) failures.push(...chunkProg.failures)
    commitChunkToStore(nextTrackedAddresses, chunkProg.failed === 0, chunkProg.failures[0]?.error ?? null)
    onProgress?.({ processed, total, succeeded, failed, failures: [...failures] })
  }
  return { addedItems, allowedCount: total, excessCount: 0, warningMessage: null, processed, succeeded, failed }
}

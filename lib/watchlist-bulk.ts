// lib/watchlist-bulk.ts — Upfront 500-item Watchlist cap validation, O(N) single-pass chunk state merger, and 500-item chunked bulk sync
import { saveWalletsChunkedBulk, WATCHLIST_BULK_CHUNK_SIZE, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import { getAllEvmChainSlugs, getFamilyAddressKey, mergeBalancesMaps, mergeChainsList, mergeNotes, mergeTags } from '@/lib/wallet-family-migration'
import { sanitizeWalletTags } from '@/lib/wallet-naming'
import { createWalletEntityId, inferBitcoinAddressType, inferChainFamily, mergeSeenInList, migrateWalletChainSlug } from '@/lib/wallet-store-helpers'
import type { ChainFamily, TrackedAddress, WatchlistBulkItemInput, WatchlistBulkSaveResult } from '@/types/wallet'

export { WATCHLIST_BULK_CHUNK_SIZE }
export const MAX_WATCHLIST_WALLETS = 500

export interface WatchlistBulkCapValidation<T> {
  allowedItems: T[]; excessCount: number; availableSlots: number
  currentTrackedCount: number; warningMessage: string | null
}

export const validateWatchlistBulkCap = <
  T extends { address: string; chain?: string; chainFamily?: ChainFamily; track?: boolean },
>(
  items: readonly T[],
  existingTrackedAddresses: readonly TrackedAddress[],
  maxCap: number = MAX_WATCHLIST_WALLETS,
): WatchlistBulkCapValidation<T> => {
  const existingTrackedKeys = new Set<string>()
  for (const t of existingTrackedAddresses) {
    if (!t.tracked) continue
    existingTrackedKeys.add(getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address))
  }
  const currentTrackedCount = existingTrackedKeys.size
  const availableSlots = Math.max(0, maxCap - currentTrackedCount)
  let remainingNewSlots = availableSlots
  const seenInBatchKeys = new Set<string>()
  const allowedItems: T[] = []
  let excessCount = 0

  for (const item of items) {
    const cleanAddr = item.address.trim()
    if (!cleanAddr) continue
    const family = inferChainFamily({ chainFamily: item.chainFamily, chain: item.chain, address: cleanAddr })
    const familyKey = getFamilyAddressKey(family, cleanAddr)
    const wantsTrack = item.track ?? true

    if (!wantsTrack || existingTrackedKeys.has(familyKey) || seenInBatchKeys.has(familyKey)) {
      if (allowedItems.length < maxCap) {
        seenInBatchKeys.add(familyKey)
        allowedItems.push(item)
      } else {
        excessCount += 1
      }
      continue
    }
    if (remainingNewSlots > 0 && allowedItems.length < maxCap) {
      remainingNewSlots -= 1
      seenInBatchKeys.add(familyKey)
      allowedItems.push(item)
    } else {
      excessCount += 1
    }
  }

  const warningMessage = excessCount > 0
    ? `Only the first ${allowedItems.length} will be added; ${excessCount} exceed the limit`
    : null
  return { allowedItems, excessCount, availableSlots, currentTrackedCount, warningMessage }
}

export const applyWatchlistChunkToState = (
  currentTrackedAddresses: readonly TrackedAddress[],
  chunkItems: readonly WatchlistBulkItemInput[],
  nowIso: string = new Date().toISOString(),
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

    const found = existingByKey.get(familyKey)
    if (found) {
      const existingT = found.record
      const mergedChains = mergeChainsList(existingT.chains, undefined, cleanChain)
      const mergedBalances = mergeBalancesMaps(existingT.balances, undefined, input.balance, cleanChain)
      const mergedTags = sanitizeWalletTags(mergeTags(existingT.tags, cleanTags))
      const mergedNote = mergeNotes(existingT.note, input.note)
      const mergedSeenIn = mergeSeenInList(existingT.seenIn, input.seenIn)
      const updatedT: TrackedAddress = {
        ...existingT, createdAt: existingT.createdAt || nowIso, updatedAt: nowIso,
        ...(input.runId ? { runId: input.runId } : {}),
        tracked: track || existingT.tracked,
        ...(track ? { trackedAt: existingT.trackedAt ?? nowIso } : {}),
        chains: mergedChains, balances: mergedBalances,
        ...(mergedTags.length ? { tags: mergedTags } : {}),
        ...(mergedNote ? { note: mergedNote } : {}),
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
        type: 'watch', ...(updatedT.tags?.length ? { tags: updatedT.tags } : {}), ...(updatedT.note ? { note: updatedT.note } : {}),
        ...(updatedT.contractType ? { contractType: updatedT.contractType } : {}), ...(updatedT.seenIn?.length ? { seenIn: updatedT.seenIn } : {}),
        ...(updatedT.isInternalBatch !== undefined ? { isInternalBatch: updatedT.isInternalBatch } : {}),
        ...(updatedT.isVaultRecovery !== undefined ? { isVaultRecovery: updatedT.isVaultRecovery } : {}),
      })
      continue
    }

    const watchPath = `watch:${(input.batchTag ?? 'Watch').trim() || 'Watch'}`
    const initialChains = chainFamily === 'evm' ? getAllEvmChainSlugs() : [cleanChain]
    const nextT: TrackedAddress = {
      id: createWalletEntityId('trk'), label: input.label.trim() || `A-Watch-${cleanAddr.slice(0, 6)}`,
      chain: cleanChain, chains: initialChains, chainFamily, ...(addressType ? { addressType } : {}),
      address: cleanAddr, type: 'watch', derivationPath: watchPath,
      ...(input.runId ? { runId: input.runId } : {}), ...(input.sourceWalletId ? { sourceWalletId: input.sourceWalletId } : {}),
      tracked: track, ...(resolvedTrackedAt ? { trackedAt: resolvedTrackedAt } : {}),
      isInternalBatch: input.isInternalBatch !== undefined ? input.isInternalBatch : !resolvedTrackedAt,
      isVaultRecovery: Boolean(input.isVaultRecovery),
      createdAt: nowIso, updatedAt: nowIso,
      ...(cleanTags.length ? { tags: cleanTags } : {}), ...(input.note ? { note: input.note } : {}),
      ...(input.contractType ? { contractType: input.contractType } : {}),
      ...(input.seenIn?.length ? { seenIn: mergeSeenInList([], input.seenIn) } : {}),
      ...(input.balance ? { balance: input.balance, balances: { [cleanChain]: input.balance } } : {}),
    }
    prependedNew.push(nextT)
    existingByKey.set(familyKey, { index: -1, record: nextT })
    upsertedRecords.push(nextT)
    bulkSaveItems.push({
      id: nextT.id, label: nextT.label, chain: nextT.chain, family: chainFamily, address: nextT.address,
      ...(nextT.runId ? { runId: nextT.runId } : {}), tracked: nextT.tracked, trackedAt: nextT.trackedAt ?? null,
      type: 'watch', ...(nextT.tags?.length ? { tags: nextT.tags } : {}), ...(nextT.note ? { note: nextT.note } : {}),
      ...(nextT.contractType ? { contractType: nextT.contractType } : {}), ...(nextT.seenIn?.length ? { seenIn: nextT.seenIn } : {}),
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
  const { items, getTrackedAddresses, commitChunkToStore, chunkSize = WATCHLIST_BULK_CHUNK_SIZE, enforceCap = true, maxCap = MAX_WATCHLIST_WALLETS, customFetch, onProgress } = params
  const capResult = enforceCap
    ? validateWatchlistBulkCap(items, getTrackedAddresses(), maxCap)
    : { allowedItems: [...items], excessCount: 0, availableSlots: items.length, currentTrackedCount: getTrackedAddresses().filter((t) => t.tracked).length, warningMessage: null }

  const targetItems = capResult.allowedItems, total = targetItems.length, effectiveChunk = Math.max(1, Math.min(500, chunkSize))
  const addedItems: TrackedAddress[] = [], failures: Array<{ address?: string; error: string }> = []
  let processed = 0, succeeded = 0, failed = 0
  if (total === 0) {
    onProgress?.({ processed: 0, total: 0, succeeded: 0, failed: 0, failures: [] })
    return { addedItems: [], allowedCount: 0, excessCount: capResult.excessCount, warningMessage: capResult.warningMessage, processed: 0, succeeded: 0, failed: 0 }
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
  return { addedItems, allowedCount: total, excessCount: capResult.excessCount, warningMessage: capResult.warningMessage, processed, succeeded, failed }
}

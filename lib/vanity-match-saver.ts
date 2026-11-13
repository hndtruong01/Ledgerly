// lib/vanity-match-saver.ts — Helper to batch save discovered vanity matches into storage backend and MongoDB write-through
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { getStorageBackend, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/storage-backend'
import { writeThroughSaveVanityMatch, type VanityMatchEntry } from '@/lib/vanity-sync'
import type { MatchSyncStatus } from '@/lib/autostart-manager'

export type VanityMatchSyncStatus = MatchSyncStatus | 'Not saved, retry'

export interface SaveVanityMatchesParams {
  itemsToSave: VanityMatchEntry[]
  chain: string
  labelPrefix: string
  activeRunId?: string | null
  addToWatchlist: boolean
  listId?: string
  setBulkProgress: (prog: BulkSaveProgress | null) => void
  onUpdateMatchStatuses?: (updates: Record<string, VanityMatchSyncStatus>) => void
}

export const executeSaveVanityMatches = async (
  params: SaveVanityMatchesParams,
): Promise<{ statusNote: string }> => {
  const { itemsToSave, chain, labelPrefix, activeRunId, addToWatchlist, listId, setBulkProgress, onUpdateMatchStatuses } = params
  if (itemsToSave.length === 0) return { statusNote: '' }
  const cleanPrefix = labelPrefix.trim().replace(/[-_\s]+$/, '') || 'Vanity'
  const fallbackBatchId = createBatchId()
  const listIds = listId ? [listId] : addToWatchlist ? ['watchlist'] : []
  const shouldTrack = addToWatchlist || listId === 'watchlist'
  const pendingMap: Record<string, VanityMatchSyncStatus> = {}
  const bulkItems: BulkWalletSaveItem[] = []

  for (let i = 0; i < itemsToSave.length; i += 1) {
    const item = itemsToSave[i]
    const isSeed = item.secretType === 'seed'
    const secret = isSeed ? (item.seedPhrase?.trim() ?? '') : (item.privateKey?.trim() ?? '')
    if (!secret) { pendingMap[item.id] = 'Not saved, retry'; continue }
    pendingMap[item.id] = 'Pending'
    const srcTag = item.sourceAddress
      ? `${item.sourceAddress.slice(0, 6)}…${item.sourceAddress.slice(-4)} · ${item.patternKind ?? 'vanity'}`
      : ''
    const itemPrefix = item.matchedLabel?.trim() || (srcTag ? `${cleanPrefix} ${srcTag}` : cleanPrefix)
    const itemBatchId = item.batchTag?.trim() || fallbackBatchId
    const canonicalLabel = formatCanonicalWalletLabel(itemPrefix, itemBatchId, i + 1)
    const resolvedRunId = item.runId ?? activeRunId ?? undefined
    const derivationPath = isSeed
      ? (item.derivationPath ?? `m/44'/60'/0'/0/${item.accountIndex ?? 0}`)
      : 'vanity/secp256k1'
    bulkItems.push({
      id: item.id, label: canonicalLabel, chain, family: 'evm', address: item.address, batchId: itemBatchId,
      ...(resolvedRunId ? { runId: resolvedRunId } : {}), ...(listIds.length > 0 ? { listIds } : {}),
      tracked: shouldTrack, isInternalBatch: shouldTrack,
      type: isSeed ? 'seed' : 'key',
      secretType: isSeed ? 'seed' : 'key',
      secret,
      derivationPath,
    })
  }
  onUpdateMatchStatuses?.(pendingMap)
  if (bulkItems.length === 0) return { statusNote: 'Not saved, retry — Closing this tab loses unsaved keys.' }

  try {
    const prog = await getStorageBackend('vanity').save(bulkItems, setBulkProgress, { source: 'vanity', actionType: 'manual-save' })
    const failedAddrs = new Set(prog.failures.map((f) => f.address?.toLowerCase()).filter((a): a is string => typeof a === 'string' && a.length > 0))
    const allSucceeded = prog.failed === 0 && prog.succeeded === bulkItems.length
    const nextStatuses: Record<string, VanityMatchSyncStatus> = {}
    let savedCount = 0

    for (let i = 0; i < itemsToSave.length; i += 1) {
      const item = itemsToSave[i], bulkItem = bulkItems.find((b) => b.id === item.id)
      const itemSucceeded = Boolean(bulkItem) && (allSucceeded || (prog.succeeded > 0 && failedAddrs.size > 0 && !failedAddrs.has(item.address.toLowerCase())))
      nextStatuses[item.id] = itemSucceeded ? 'Saved' : 'Not saved, retry'
      if (itemSucceeded && bulkItem) {
        savedCount += 1
        await writeThroughSaveVanityMatch({ ...item, syncStatus: 'Saved' })
      }
    }
    onUpdateMatchStatuses?.(nextStatuses)
    const note = savedCount === itemsToSave.length
      ? (shouldTrack ? `Saved ${savedCount} & tracked in Watchlist` : listId ? `Saved ${savedCount} to list` : `Saved ${savedCount} vanity wallet(s)`)
      : 'Not saved, retry — Closing this tab loses unsaved keys.'
    return { statusNote: note }
  } catch {
    const failedMap: Record<string, VanityMatchSyncStatus> = {}
    for (const item of itemsToSave) failedMap[item.id] = 'Not saved, retry'
    onUpdateMatchStatuses?.(failedMap)
    return { statusNote: 'Not saved, retry — Closing this tab loses unsaved keys.' }
  }
}

// lib/vanity-match-saver.ts — O(N) batch saver for discovered vanity matches with Pause/Resume/Cancel and bulk metadata API
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import type { BulkSaveController } from '@/lib/bulk-save-controller'
import { getStorageBackend, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/storage-backend'
import { writeThroughSaveVanityMatchesBulk } from '@/lib/vanity-match-meta-client'
import { inferSeedWordCountFromSecret } from '@/lib/vanity-seed-words'
import type { VanityMatchEntry } from '@/lib/vanity-sync'
import type { MatchSyncStatus } from '@/lib/autostart-manager'

export type VanityMatchSyncStatus = MatchSyncStatus | 'Not saved, retry'

export interface SaveVanityMatchesParams {
  itemsToSave: VanityMatchEntry[]
  chain: string
  labelPrefix: string
  activeRunId?: string | null
  addToWatchlist: boolean
  listId?: string
  controller?: BulkSaveController
  setBulkProgress: (prog: BulkSaveProgress | null) => void
  onUpdateMatchStatuses?: (updates: Record<string, VanityMatchSyncStatus>) => void
}

export const executeSaveVanityMatches = async (
  params: SaveVanityMatchesParams,
): Promise<{ statusNote: string; cancelled: boolean; savedCount: number }> => {
  const {
    itemsToSave, chain, labelPrefix, activeRunId, addToWatchlist,
    listId, controller, setBulkProgress, onUpdateMatchStatuses,
  } = params
  if (itemsToSave.length === 0) return { statusNote: '', cancelled: false, savedCount: 0 }

  const cleanPrefix = labelPrefix.trim().replace(/[-_\s]+$/, '') || 'Vanity'
  const fallbackBatchId = createBatchId()
  const listIds = listId ? [listId] : addToWatchlist ? ['watchlist'] : []
  const shouldTrack = addToWatchlist || listId === 'watchlist'
  const pendingMap: Record<string, VanityMatchSyncStatus> = {}
  const bulkItems: BulkWalletSaveItem[] = []
  const bulkIndexById = new Map<string, number>()

  let heldCount = 0
  for (let i = 0; i < itemsToSave.length; i += 1) {
    const item = itemsToSave[i]
    if (item.targetQualified === false) {
      pendingMap[item.id] = 'Not saved'
      heldCount += 1
      continue
    }
    const isSeed = item.secretType === 'seed'
    const secret = isSeed ? (item.seedPhrase?.trim() ?? '') : (item.privateKey?.trim() ?? '')
    if (!secret) {
      pendingMap[item.id] = 'Not saved, retry'
      continue
    }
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

    const seedWordCount = isSeed ? (item.wordCount ?? inferSeedWordCountFromSecret(secret) ?? 12) : undefined
    bulkIndexById.set(item.id, bulkItems.length)
    bulkItems.push({
      id: item.id, label: canonicalLabel, chain, family: 'evm', address: item.address, batchId: itemBatchId,
      ...(resolvedRunId ? { runId: resolvedRunId } : {}), ...(listIds.length > 0 ? { listIds } : {}),
      tracked: shouldTrack, isInternalBatch: shouldTrack,
      type: isSeed ? 'seed' : 'key', secretType: isSeed ? 'seed' : 'key', secret, derivationPath,
      ...(seedWordCount ? { wordCount: seedWordCount } : {}),
    })
  }

  onUpdateMatchStatuses?.(pendingMap)
  if (bulkItems.length === 0) {
    const msg = heldCount > 0
      ? `Held ${heldCount} partial hit(s) below Target threshold — not saved to Vault or Sheet.`
      : 'Not saved, retry — Closing this tab loses unsaved keys.'
    return { statusNote: msg, cancelled: false, savedCount: 0 }
  }

  try {
    const prog = await getStorageBackend('vanity').save(bulkItems, setBulkProgress, {
      source: 'vanity', actionType: 'manual-save', controller,
    })
    const failedAddrs = new Set(
      prog.failures.map((f) => f.address?.toLowerCase()).filter((a): a is string => typeof a === 'string' && a.length > 0),
    )
    const processedLimit = Math.min(bulkItems.length, prog.processed)
    const allAttemptedSucceeded = prog.failed === 0 && prog.succeeded >= processedLimit && processedLimit > 0
    const nextStatuses: Record<string, VanityMatchSyncStatus> = {}
    const savedMatches: VanityMatchEntry[] = []

    for (let i = 0; i < itemsToSave.length; i += 1) {
      const item = itemsToSave[i]
      if (item.targetQualified === false) {
        nextStatuses[item.id] = 'Not saved'
        continue
      }
      const bulkIdx = bulkIndexById.get(item.id)
      const wasAttempted = bulkIdx !== undefined && bulkIdx < processedLimit
      const itemSucceeded = wasAttempted && (
        allAttemptedSucceeded ||
        (prog.succeeded > 0 && failedAddrs.size > 0 && !failedAddrs.has(item.address.toLowerCase()))
      )
      nextStatuses[item.id] = itemSucceeded ? 'Saved' : 'Not saved, retry'
      if (itemSucceeded) {
        savedMatches.push({ ...item, syncStatus: 'Saved' })
      }
    }

    onUpdateMatchStatuses?.(nextStatuses)
    if (savedMatches.length > 0) {
      await writeThroughSaveVanityMatchesBulk(savedMatches)
    }

    const savedCount = savedMatches.length
    const eligibleCount = itemsToSave.length - heldCount
    const heldSuffix = heldCount > 0 ? ` · Held ${heldCount} partial hit(s) below Target threshold` : ''
    const isCancelled = Boolean(prog.cancelled)
    const note = isCancelled
      ? `Cancelled after saving ${savedCount}/${eligibleCount} (${eligibleCount - savedCount} kept in RAM)${heldSuffix}`
      : savedCount === eligibleCount
        ? `${shouldTrack ? `Saved ${savedCount} & tracked in Watchlist` : listId ? `Saved ${savedCount} to list` : `Saved ${savedCount} vanity wallet(s)`}${heldSuffix}`
        : `Saved ${savedCount}/${eligibleCount} — retry failed items before closing tab.${heldSuffix}`
    return { statusNote: note, cancelled: isCancelled, savedCount }
  } catch {
    const failedMap: Record<string, VanityMatchSyncStatus> = {}
    for (const item of itemsToSave) failedMap[item.id] = 'Not saved, retry'
    onUpdateMatchStatuses?.(failedMap)
    return { statusNote: 'Not saved, retry — Closing this tab loses unsaved keys.', cancelled: false, savedCount: 0 }
  }
}

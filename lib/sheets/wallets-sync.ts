// lib/sheets/wallets-sync.ts — In-memory cached Sheet Wallets loader via sheetListIndex + sheetList per date in 500 chunks, and 200-batch migration
import {
  sheetList,
  sheetListIndex,
  sheetPing,
  sheetUpsertWallets,
  type SheetIndexItem,
  type SheetWalletItem,
} from '@/lib/sheets/client'
import type { RemoteAddressDto, Wallet } from '@/types/wallet'

export interface SheetMigrationProgress {
  processed: number; total: number; succeeded: number; failed: number
  verifiedSheetTotal: number | null; status: 'idle' | 'running' | 'verifying' | 'completed' | 'failed'
  message: string
}

export interface SheetSyncState {
  dates: string[]; indexItems: SheetIndexItem[]; totalItems: number; lastSyncedAt: string | null
  lastStatus: string | null; overviewUrl: string | null; isLoading: boolean; error: string | null
}

let inMemorySheetWalletsCache: RemoteAddressDto[] = []
let inMemorySheetSyncState: SheetSyncState = {
  dates: [], indexItems: [], totalItems: 0, lastSyncedAt: null, lastStatus: null, overviewUrl: null, isLoading: false, error: null,
}

export const getInMemorySheetWallets = (): RemoteAddressDto[] => [...inMemorySheetWalletsCache]
export const getInMemorySheetSyncState = (): SheetSyncState => ({ ...inMemorySheetSyncState, indexItems: [...inMemorySheetSyncState.indexItems] })

const extractOverviewUrl = (raw: Record<string, unknown> | null, indexItems: readonly SheetIndexItem[] = []): string | null => {
  if (raw) {
    if (typeof raw.overviewUrl === 'string' && raw.overviewUrl.trim()) return raw.overviewUrl.trim()
    if (typeof raw.sheetUrl === 'string' && raw.sheetUrl.trim()) return raw.sheetUrl.trim()
    if (typeof raw.url === 'string' && raw.url.trim()) return raw.url.trim()
  }
  const withUrl = indexItems.find((i) => i.url.length > 0)
  return withUrl ? withUrl.url : null
}

export const loadWalletsFromSheet = async (
  onProgress?: (loaded: number, totalEst: number) => void,
): Promise<{ items: RemoteAddressDto[]; state: SheetSyncState }> => {
  inMemorySheetSyncState.isLoading = true
  inMemorySheetSyncState.error = null
  try {
    const indexRes = await sheetListIndex()
    if (!indexRes.ok) {
      throw new Error(indexRes.error || `HTTP ${indexRes.status}`)
    }
    const indexItems = indexRes.items
    const dates = indexItems.map((i) => i.date)
    const totalExpected = indexItems.reduce((acc, i) => acc + Math.max(0, i.wallets), 0)
    const overviewUrl = indexRes.overviewUrl ?? extractOverviewUrl(indexRes.raw, indexItems)
    inMemorySheetSyncState.dates = dates
    inMemorySheetSyncState.indexItems = indexItems
    inMemorySheetSyncState.overviewUrl = overviewUrl
    inMemorySheetSyncState.lastStatus = `Index OK (${dates.length} date partitions, ${totalExpected} indexed)`

    const collected: RemoteAddressDto[] = [], PAGE_LIMIT = 500
    if (indexItems.length === 0) {
      let offset = 0, hasMore = true
      while (hasMore) {
        const page = await sheetList({ offset, limit: PAGE_LIMIT })
        collected.push(...page.items)
        onProgress?.(collected.length, Math.max(collected.length, page.total))
        if (offset + page.items.length >= page.total || page.items.length < PAGE_LIMIT) hasMore = false
        else offset += PAGE_LIMIT
      }
    } else {
      for (const entry of indexItems) {
        let offset = 0, hasMore = true
        while (hasMore) {
          const page = await sheetList({ date: entry.date, offset, limit: PAGE_LIMIT })
          collected.push(...page.items)
          onProgress?.(collected.length, Math.max(collected.length, totalExpected))
          const expectedForDate = page.total > 0 ? page.total : entry.wallets
          if (offset + page.items.length >= expectedForDate || page.items.length < PAGE_LIMIT) hasMore = false
          else offset += PAGE_LIMIT
        }
      }
    }
    inMemorySheetWalletsCache = collected
    inMemorySheetSyncState.totalItems = collected.length
    inMemorySheetSyncState.lastSyncedAt = new Date().toISOString()
    inMemorySheetSyncState.lastStatus = `OK · Loaded ${collected.length} wallets from Sheet`
    inMemorySheetSyncState.isLoading = false
    return { items: [...collected], state: getInMemorySheetSyncState() }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to sync wallets from Sheet'
    inMemorySheetSyncState.error = msg; inMemorySheetSyncState.lastStatus = `Error: ${msg}`; inMemorySheetSyncState.isLoading = false
    throw err
  }
}

export const migrateMongoWalletsToSheet = async (
  wallets: readonly Wallet[],
  revealSecretFn: (id: string) => { secret?: string; privateKey?: string; seedPhrase?: string; wif?: string } | null,
  onProgress?: (progress: SheetMigrationProgress) => void,
): Promise<SheetMigrationProgress> => {
  const total = wallets.length
  const progress: SheetMigrationProgress = {
    processed: 0, total, succeeded: 0, failed: 0, verifiedSheetTotal: null,
    status: total === 0 ? 'completed' : 'running', message: total === 0 ? 'No wallets to migrate' : `Starting migration of ${total} wallets to Sheet...`,
  }
  onProgress?.(progress)
  if (total === 0) return progress

  const BATCH_SIZE = 200
  for (let offset = 0; offset < total; offset += BATCH_SIZE) {
    const chunk = wallets.slice(offset, offset + BATCH_SIZE)
    const sheetItems: SheetWalletItem[] = chunk.map((w) => {
      const secretPayload = w.hasSecret ? revealSecretFn(w.id) : null
      const secretStr = secretPayload?.wif ?? secretPayload?.privateKey ?? secretPayload?.seedPhrase ?? secretPayload?.secret
      const secretType: 'seed' | 'key' | 'wif' | undefined = secretPayload?.wif ? 'wif' : w.type === 'key' ? 'key' : w.type === 'seed' ? 'seed' : undefined
      return {
        id: w.id, walletId: w.id, label: w.label, chain: w.chain, family: w.chainFamily, address: w.address, type: w.type,
        ...(secretType ? { secretType } : {}),
        ...(secretStr ? { secret: secretStr.trim() } : {}), ...(w.addressType ? { addressType: w.addressType } : {}),
        derivationPath: w.derivationPath, ...(w.batchId ? { batchId: w.batchId } : {}), ...(w.runId ? { runId: w.runId } : {}),
        tracked: false, ...(w.tags ? { tags: w.tags } : {}), ...(w.listIds ? { listIds: w.listIds } : {}), ...(w.notes ? { note: w.notes } : {}),
        balance: w.balance ?? null, source: 'migration',
      }
    })
    const bulkRes = await sheetUpsertWallets(sheetItems)
    progress.processed += chunk.length; progress.succeeded += bulkRes.succeeded; progress.failed += bulkRes.failed
    progress.message = `Uploaded ${progress.processed}/${total} wallets (${progress.succeeded} ok, ${progress.failed} errors)`
    onProgress?.({ ...progress })
  }

  progress.status = 'verifying'
  progress.message = 'Verifying Sheet counts after migration...'
  onProgress?.({ ...progress })
  try {
    const synced = await loadWalletsFromSheet()
    progress.verifiedSheetTotal = synced.items.length; progress.status = 'completed'
    progress.message = `Migration completed: ${progress.succeeded}/${total} succeeded. Sheet verified with ${synced.items.length} total wallets.`
  } catch (err: unknown) {
    progress.status = 'completed'
    progress.message = `Migration sent (${progress.succeeded} succeeded), but Sheet verification check failed: ${err instanceof Error ? err.message : 'Unknown'}`
  }
  onProgress?.({ ...progress })
  return progress
}

export const checkSheetPingStatus = async (): Promise<{ ok: boolean; status: string; overviewUrl: string | null }> => {
  const [ping, idx] = await Promise.all([sheetPing(), sheetListIndex().catch(() => null)])
  const overviewUrl = idx?.overviewUrl ?? extractOverviewUrl(ping.raw, idx?.items ?? [])
  return { ok: ping.ok, status: ping.ok ? 'Online' : ping.error ?? `HTTP ${ping.status}`, overviewUrl }
}

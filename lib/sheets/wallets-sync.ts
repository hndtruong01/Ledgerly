// lib/sheets/wallets-sync.ts — In-memory cached Sheet Wallets loader via sheetListIndex + sheetList per date in 500 chunks, and 200-batch migration
import {
  sheetList,
  sheetListIndex,
  sheetPing,
  sheetUpsertWallets,
  type SheetActionResult,
  type SheetWalletItem,
} from '@/lib/sheets/client'
import type { RemoteAddressDto, Wallet } from '@/types/wallet'

export interface SheetMigrationProgress {
  processed: number; total: number; succeeded: number; failed: number
  verifiedSheetTotal: number | null; status: 'idle' | 'running' | 'verifying' | 'completed' | 'failed'
  message: string
}

export interface SheetSyncState {
  dates: string[]; totalItems: number; lastSyncedAt: string | null
  lastStatus: string | null; overviewUrl: string | null; isLoading: boolean; error: string | null
}

let inMemorySheetWalletsCache: RemoteAddressDto[] = []
let inMemorySheetSyncState: SheetSyncState = {
  dates: [], totalItems: 0, lastSyncedAt: null, lastStatus: null, overviewUrl: null, isLoading: false, error: null,
}

export const getInMemorySheetWallets = (): RemoteAddressDto[] => [...inMemorySheetWalletsCache]
export const getInMemorySheetSyncState = (): SheetSyncState => ({ ...inMemorySheetSyncState })

const parseDatesFromRaw = (raw: Record<string, unknown> | null): string[] => {
  if (!raw) return []
  const list = Array.isArray(raw.dates) ? raw.dates : Array.isArray(raw.index) ? raw.index : Array.isArray(raw.items) ? raw.items : []
  const out: string[] = []
  for (const item of list) {
    if (typeof item === 'string' && item.trim()) out.push(item.trim())
    else if (item && typeof item === 'object' && 'date' in item && typeof item.date === 'string') out.push(item.date.trim())
  }
  return out
}

const extractOverviewUrl = (raw: Record<string, unknown> | null): string | null => {
  if (!raw) return null
  if (typeof raw.overviewUrl === 'string' && raw.overviewUrl.trim()) return raw.overviewUrl.trim()
  if (typeof raw.sheetUrl === 'string' && raw.sheetUrl.trim()) return raw.sheetUrl.trim()
  if (typeof raw.url === 'string' && raw.url.trim()) return raw.url.trim()
  return null
}

export const loadWalletsFromSheet = async (
  onProgress?: (loaded: number, totalEst: number) => void,
): Promise<{ items: RemoteAddressDto[]; state: SheetSyncState }> => {
  inMemorySheetSyncState.isLoading = true
  inMemorySheetSyncState.error = null
  try {
    const indexRes: SheetActionResult = await sheetListIndex()
    const raw = indexRes.raw, dates = parseDatesFromRaw(raw), overviewUrl = extractOverviewUrl(raw)
    const rawStatus = indexRes.ok ? `Index OK (${dates.length} date partitions)` : (indexRes.error || `HTTP ${indexRes.status}`)
    inMemorySheetSyncState.dates = dates; inMemorySheetSyncState.overviewUrl = overviewUrl; inMemorySheetSyncState.lastStatus = rawStatus

    const collected: RemoteAddressDto[] = [], PAGE_LIMIT = 500
    if (dates.length === 0) {
      const direct = await sheetList({ limit: PAGE_LIMIT })
      collected.push(...direct)
    } else {
      for (const d of dates) {
        let offset = 0, hasMore = true
        while (hasMore) {
          const chunk = await sheetList({ date: d, offset, limit: PAGE_LIMIT })
          collected.push(...chunk)
          onProgress?.(collected.length, Math.max(collected.length, dates.length * 100))
          if (chunk.length < PAGE_LIMIT) hasMore = false; else offset += PAGE_LIMIT
        }
      }
    }
    inMemorySheetWalletsCache = collected
    inMemorySheetSyncState.totalItems = collected.length
    inMemorySheetSyncState.lastSyncedAt = new Date().toISOString()
    inMemorySheetSyncState.lastStatus = `OK · Loaded ${collected.length} wallets from Sheet`
    inMemorySheetSyncState.isLoading = false
    return { items: [...collected], state: { ...inMemorySheetSyncState } }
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
      return {
        id: w.id, walletId: w.id, label: w.label, chain: w.chain, family: w.chainFamily, address: w.address, type: w.type,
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
  const ping = await sheetPing()
  return { ok: ping.ok, status: ping.ok ? 'Online' : ping.error ?? `HTTP ${ping.status}`, overviewUrl: extractOverviewUrl(ping.raw) }
}

// lib/sheets/wallets-sync.ts — In-memory single-file Sheet Wallets loader, cache helpers, and re-exported migration helpers
import { sheetList, sheetListIndex, sheetPing, type SheetIndexItem } from '@/lib/sheets/client'
import { createInFlightDeduplicator } from '@/lib/sheets/in-flight-dedup'
import { isWalletMarkedDeleted, recordWalletOrigins } from '@/lib/sheets/wallet-origin'
import { toHoChiMinhDateKey } from '@/lib/sheets/wallets-migrate'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { RemoteAddressDto } from '@/types/wallet'

export {
  migrateMongoWalletsToSheet,
  selectTestBatchWallets,
  toHoChiMinhDateKey,
  type SheetDateCountComparison,
  type SheetMigrationProgress,
  type SheetMigrationRefusedWallet,
} from '@/lib/sheets/wallets-migrate'

export interface SheetSyncState {
  dates: string[]; activeDate: string | null; indexItems: SheetIndexItem[]; totalItems: number; lastSyncedAt: string | null
  lastStatus: string | null; overviewUrl: string | null; isLoading: boolean; error: string | null
}
export interface LoadWalletsFromSheetOptions { date?: string; forceRefresh?: boolean; onProgress?: (loaded: number, totalEst: number) => void }
type SheetPingResult = { ok: boolean; status: string; overviewUrl: string | null; todayUrl?: string | null; todayDate?: string | null }

let inMemorySheetWalletsCache: RemoteAddressDto[] = []
const loadedWalletsByDate = new Map<string, RemoteAddressDto[]>()
const walletsLoadDedup = createInFlightDeduplicator<{ items: RemoteAddressDto[]; state: SheetSyncState }>()
const pingDedup = createInFlightDeduplicator<SheetPingResult>()
let inMemorySheetSyncState: SheetSyncState = {
  dates: [], activeDate: null, indexItems: [], totalItems: 0, lastSyncedAt: null, lastStatus: null, overviewUrl: null, isLoading: false, error: null,
}

export const getInMemorySheetWallets = (): RemoteAddressDto[] => inMemorySheetWalletsCache.filter((w) => !isWalletMarkedDeleted({ walletId: w.id, address: w.address }))
export const removeWalletsFromSheetCache = (ids: readonly (string | null | undefined)[], addresses: readonly (string | null | undefined)[] = []): void => {
  const idSet = new Set(ids.map((i) => (i ?? '').trim().toLowerCase()).filter(Boolean)), addrSet = new Set(addresses.map((a) => (a ?? '').trim().toLowerCase()).filter(Boolean))
  if (idSet.size === 0 && addrSet.size === 0) return
  inMemorySheetWalletsCache = inMemorySheetWalletsCache.filter((w) => !idSet.has(w.id.trim().toLowerCase()) && !addrSet.has(w.address.trim().toLowerCase()))
  inMemorySheetSyncState.totalItems = inMemorySheetWalletsCache.length
}
export const updateWalletBalanceInSheetCache = (walletId: string, address: string, balance: NonNullable<RemoteAddressDto['balance']>): void => {
  const wLower = walletId.trim().toLowerCase(), aLower = address.trim().toLowerCase()
  inMemorySheetWalletsCache = inMemorySheetWalletsCache.map((w) => (w.id.trim().toLowerCase() === wLower || w.address.trim().toLowerCase() === aLower ? { ...w, balance, updatedAt: balance.checkedAt } : w))
}
export const getInMemorySheetSyncState = (): SheetSyncState => ({ ...inMemorySheetSyncState, indexItems: [...inMemorySheetSyncState.indexItems] })

const extractOverviewUrl = (raw: Record<string, unknown> | null, indexItems: readonly SheetIndexItem[] = []): string | null => {
  if (raw) {
    for (const k of ['overviewUrl', 'masterUrl', 'indexUrl', 'sheetUrl', 'url']) { const v = raw[k]; if (typeof v === 'string' && v.trim()) return v.trim() }
    for (const k of ['overviewFileId', 'overviewId', 'masterFileId', 'spreadsheetId', 'fileId']) { const v = raw[k]; if (typeof v === 'string' && v.trim()) return `https://docs.google.com/spreadsheets/d/${v.trim()}/edit` }
  }
  const todayKey = toHoChiMinhDateKey(), sorted = [...indexItems].sort((a, b) => b.date.localeCompare(a.date))
  const todayItem = sorted.find((i) => i.date === todayKey && (i.url.length > 0 || i.fileId.length > 0)), best = todayItem ?? sorted.find((i) => i.url.length > 0 || i.fileId.length > 0)
  return best ? (best.url || `https://docs.google.com/spreadsheets/d/${best.fileId}/edit`) : null
}

const resolveTargetDateEntry = (indexItems: readonly SheetIndexItem[], requestedDate?: string): SheetIndexItem | null => {
  if (requestedDate) {
    const key = toHoChiMinhDateKey(requestedDate)
    return indexItems.find((i) => toHoChiMinhDateKey(i.date) === key) ?? { date: key, fileId: '', url: '', wallets: 0, runs: 0, checked: 0, funded: 0 }
  }
  const todayKey = toHoChiMinhDateKey(), todayItem = indexItems.find((i) => toHoChiMinhDateKey(i.date) === todayKey)
  if (todayItem && (todayItem.wallets > 0 || indexItems.length === 1)) return todayItem
  return indexItems.find((i) => i.wallets > 0) ?? todayItem ?? indexItems[0] ?? null
}

export const loadWalletsFromSheet = async (
  arg?: LoadWalletsFromSheetOptions | ((loaded: number, totalEst: number) => void),
): Promise<{ items: RemoteAddressDto[]; state: SheetSyncState }> => {
  const opts: LoadWalletsFromSheetOptions = typeof arg === 'function' ? { onProgress: arg } : (arg ?? {})
  const reqDate = opts.date ? toHoChiMinhDateKey(opts.date) : ''
  return walletsLoadDedup.run(`${reqDate || '__latest__'}:${opts.forceRefresh ? '1' : '0'}`, async () => {
    const cachedDateKey = reqDate || inMemorySheetSyncState.activeDate || ''
    if (!opts.forceRefresh && cachedDateKey && loadedWalletsByDate.has(cachedDateKey)) {
      const cached = (loadedWalletsByDate.get(cachedDateKey) ?? []).filter((w) => !isWalletMarkedDeleted({ walletId: w.id, address: w.address }))
      inMemorySheetWalletsCache = cached; inMemorySheetSyncState.activeDate = cachedDateKey; inMemorySheetSyncState.totalItems = cached.length
      return { items: [...cached], state: getInMemorySheetSyncState() }
    }
    inMemorySheetSyncState.isLoading = true; inMemorySheetSyncState.error = null
    try {
      const indexRes = await sheetListIndex()
      if (!indexRes.ok) throw new Error(indexRes.error || `HTTP ${indexRes.status}`)
      const indexItems = [...indexRes.items].sort((a, b) => b.date.localeCompare(a.date)), dates = indexItems.map((i) => i.date)
      const targetEntry = resolveTargetDateEntry(indexItems, opts.date)
      inMemorySheetSyncState.dates = dates; inMemorySheetSyncState.indexItems = indexItems
      inMemorySheetSyncState.overviewUrl = extractOverviewUrl(indexRes.raw, indexItems) ?? indexRes.overviewUrl
      const collected: RemoteAddressDto[] = [], PAGE_LIMIT = 500
      if (targetEntry) {
        const targetDate = toHoChiMinhDateKey(targetEntry.date)
        let offset = 0, hasMore = true
        while (hasMore) {
          const page = await sheetList({ date: targetDate, offset, limit: PAGE_LIMIT })
          const activePageItems = page.items.filter((it) => !isWalletMarkedDeleted({ walletId: it.id, address: it.address })).map((it): RemoteAddressDto => ({ ...it, storageOrigin: 'sheet' }))
          recordWalletOrigins(activePageItems.flatMap((it) => [it.id, it.address]), 'sheet')
          collected.push(...activePageItems)
          opts.onProgress?.(collected.length, Math.max(collected.length, targetEntry.wallets))
          const expectedForDate = page.total > 0 ? page.total : targetEntry.wallets
          if (offset + page.items.length >= expectedForDate || page.items.length < PAGE_LIMIT) hasMore = false
          else offset += PAGE_LIMIT
        }
        loadedWalletsByDate.set(targetDate, collected); inMemorySheetSyncState.activeDate = targetDate
      }
      inMemorySheetWalletsCache = collected; inMemorySheetSyncState.totalItems = collected.length; inMemorySheetSyncState.lastSyncedAt = formatVietnamIsoTimestamp()
      inMemorySheetSyncState.lastStatus = `OK · Loaded ${collected.length} wallets (${inMemorySheetSyncState.activeDate ?? 'none'})`; inMemorySheetSyncState.isLoading = false
      return { items: [...collected], state: getInMemorySheetSyncState() }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to sync wallets from Sheet'
      inMemorySheetSyncState.error = msg; inMemorySheetSyncState.lastStatus = `Error: ${msg}`; inMemorySheetSyncState.isLoading = false; throw err
    }
  })
}

export const checkSheetPingStatus = async (): Promise<SheetPingResult> =>
  pingDedup.run('status', async () => {
    const [ping, idx] = await Promise.all([sheetPing(), sheetListIndex().catch(() => null)])
    const items = idx ? [...idx.items].sort((a, b) => b.date.localeCompare(a.date)) : [], todayKey = toHoChiMinhDateKey()
    const latest = items.find((i) => i.date === todayKey && Boolean(i.url || i.fileId)) ?? items.find((i) => Boolean(i.url || i.fileId))
    const todayUrl = latest ? (latest.url || `https://docs.google.com/spreadsheets/d/${latest.fileId}/edit`) : null
    const masterUrl = extractOverviewUrl(ping.raw, []) ?? extractOverviewUrl(idx?.raw ?? null, []), overviewUrl = masterUrl ?? todayUrl ?? idx?.overviewUrl ?? null
    const status = ping.ok ? 'Online' : ping.error ?? `HTTP ${ping.status}`
    inMemorySheetSyncState.lastStatus = status
    if (overviewUrl) inMemorySheetSyncState.overviewUrl = overviewUrl
    if (idx?.items.length) { inMemorySheetSyncState.indexItems = items; inMemorySheetSyncState.dates = items.map((i) => i.date) }
    return { ok: ping.ok, status, overviewUrl, todayUrl, todayDate: latest?.date ?? null }
  })

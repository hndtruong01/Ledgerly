// lib/sheets/wallets-sync.ts — In-memory cached Sheet Wallets loader via sheetListIndex + sheetList per date in 500 chunks, and 200-batch migration
import { resolveSheetSpecialScore, sheetList, sheetListIndex, sheetPing, sheetUpsertWallets, type SheetIndexItem, type SheetWalletItem } from '@/lib/sheets/client'
import { isWalletMarkedDeleted, isWalletOwnedByStore, recordWalletOrigins } from '@/lib/sheets/wallet-origin'
import type { RemoteAddressDto, Wallet } from '@/types/wallet'

export interface SheetMigrationRefusedWallet { id: string; label: string; address: string; chain: string }
export interface SheetDateCountComparison { date: string; sentCount: number; sheetCount: number; matched: boolean }
export interface SheetMigrationProgress {
  processed: number; total: number; succeeded: number; failed: number
  refusedNoSecret: SheetMigrationRefusedWallet[]; dateComparisons: SheetDateCountComparison[]
  migratedIds?: string[]
  verifiedSheetTotal: number | null; status: 'idle' | 'running' | 'verifying' | 'completed' | 'failed'; message: string
}
export interface SheetSyncState {
  dates: string[]; indexItems: SheetIndexItem[]; totalItems: number; lastSyncedAt: string | null
  lastStatus: string | null; overviewUrl: string | null; isLoading: boolean; error: string | null
}

let inMemorySheetWalletsCache: RemoteAddressDto[] = []
let inMemorySheetSyncState: SheetSyncState = {
  dates: [], indexItems: [], totalItems: 0, lastSyncedAt: null, lastStatus: null, overviewUrl: null, isLoading: false, error: null,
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

const HCMC_PARTS_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
export const toHoChiMinhDateKey = (isoOrDate?: string): string => {
  const trimmed = (isoOrDate ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const parsed = trimmed ? new Date(trimmed) : new Date(), safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed
  const parts = HCMC_PARTS_FMT.formatToParts(safeDate)
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970', m = parts.find((p) => p.type === 'month')?.value ?? '01', d = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${y}-${m}-${d}`
}

const extractOverviewUrl = (raw: Record<string, unknown> | null, indexItems: readonly SheetIndexItem[] = []): string | null => {
  if (raw) {
    for (const k of ['overviewUrl', 'masterUrl', 'indexUrl', 'sheetUrl', 'url']) { const v = raw[k]; if (typeof v === 'string' && v.trim()) return v.trim() }
    for (const k of ['overviewFileId', 'overviewId', 'masterFileId', 'spreadsheetId', 'fileId']) { const v = raw[k]; if (typeof v === 'string' && v.trim()) return `https://docs.google.com/spreadsheets/d/${v.trim()}/edit` }
  }
  const todayKey = toHoChiMinhDateKey(), sorted = [...indexItems].sort((a, b) => b.date.localeCompare(a.date))
  const todayItem = sorted.find((i) => i.date === todayKey && (i.url.length > 0 || i.fileId.length > 0)), best = todayItem ?? sorted.find((i) => i.url.length > 0 || i.fileId.length > 0)
  return best ? (best.url || `https://docs.google.com/spreadsheets/d/${best.fileId}/edit`) : null
}

export const loadWalletsFromSheet = async (onProgress?: (loaded: number, totalEst: number) => void): Promise<{ items: RemoteAddressDto[]; state: SheetSyncState }> => {
  inMemorySheetSyncState.isLoading = true; inMemorySheetSyncState.error = null
  try {
    const indexRes = await sheetListIndex()
    if (!indexRes.ok) throw new Error(indexRes.error || `HTTP ${indexRes.status}`)
    const indexItems = [...indexRes.items].sort((a, b) => b.date.localeCompare(a.date)), dates = indexItems.map((i) => i.date)
    const totalExpected = indexItems.reduce((acc, i) => acc + Math.max(0, i.wallets), 0)
    const overviewUrl = extractOverviewUrl(indexRes.raw, indexItems) ?? indexRes.overviewUrl
    inMemorySheetSyncState.dates = dates; inMemorySheetSyncState.indexItems = indexItems; inMemorySheetSyncState.overviewUrl = overviewUrl
    inMemorySheetSyncState.lastStatus = `Index OK (${dates.length} date partitions, ${totalExpected} indexed)`

    const collected: RemoteAddressDto[] = [], PAGE_LIMIT = 500
    for (const entry of indexItems) {
      let offset = 0, hasMore = true
      while (hasMore) {
        const page = await sheetList({ date: entry.date, offset, limit: PAGE_LIMIT })
        const activePageItems = page.items.filter((it) => !isWalletMarkedDeleted({ walletId: it.id, address: it.address })).map((it): RemoteAddressDto => ({ ...it, storageOrigin: 'sheet' }))
        recordWalletOrigins(activePageItems.flatMap((it) => [it.id, it.address]), 'sheet')
        collected.push(...activePageItems)
        onProgress?.(collected.length, Math.max(collected.length, totalExpected))
        const expectedForDate = page.total > 0 ? page.total : entry.wallets
        if (offset + page.items.length >= expectedForDate || page.items.length < PAGE_LIMIT) hasMore = false
        else offset += PAGE_LIMIT
      }
    }
    inMemorySheetWalletsCache = collected; inMemorySheetSyncState.totalItems = collected.length
    inMemorySheetSyncState.lastSyncedAt = new Date().toISOString()
    inMemorySheetSyncState.lastStatus = `OK · Loaded ${collected.length} wallets from Sheet`; inMemorySheetSyncState.isLoading = false
    return { items: [...collected], state: getInMemorySheetSyncState() }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to sync wallets from Sheet'
    inMemorySheetSyncState.error = msg; inMemorySheetSyncState.lastStatus = `Error: ${msg}`; inMemorySheetSyncState.isLoading = false
    throw err
  }
}

export const selectTestBatchWallets = (
  wallets: readonly Wallet[],
  revealSecretFn: (id: string) => { secret?: string; privateKey?: string; seedPhrase?: string; wif?: string } | null,
  limit: number = 5,
): Wallet[] => {
  const withSecret: Wallet[] = [], withoutSecret: Wallet[] = []
  for (const w of wallets) {
    if (!isWalletOwnedByStore({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin }, 'mongodb')) continue
    const p = revealSecretFn(w.id), s = (p?.wif ?? p?.privateKey ?? p?.seedPhrase ?? p?.secret ?? '').trim()
    if (s) withSecret.push(w); else withoutSecret.push(w)
    if (withSecret.length >= limit) break
  }
  return [...withSecret, ...withoutSecret].slice(0, limit)
}

export const migrateMongoWalletsToSheet = async (
  wallets: readonly Wallet[],
  revealSecretFn: (id: string) => { type?: 'watch' | 'seed' | 'key'; secret?: string; privateKey?: string; seedPhrase?: string; wif?: string } | null,
  onProgress?: (progress: SheetMigrationProgress) => void,
): Promise<SheetMigrationProgress> => {
  const mongoOwnedWallets = wallets.filter((w) =>
    isWalletOwnedByStore({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin }, 'mongodb'),
  )
  const total = mongoOwnedWallets.length, refusedNoSecret: SheetMigrationRefusedWallet[] = [], eligibleItems: SheetWalletItem[] = []
  for (const w of mongoOwnedWallets) {
    const secretPayload = revealSecretFn(w.id)
    const secretStr = (secretPayload?.wif ?? secretPayload?.privateKey ?? secretPayload?.seedPhrase ?? secretPayload?.secret ?? '').trim()
    if (!secretStr) {
      refusedNoSecret.push({ id: w.id, label: w.label, address: w.address, chain: w.chain })
      continue
    }
    const secretType: 'seed' | 'key' | 'wif' = secretPayload?.wif ? 'wif' : secretPayload?.type === 'key' || w.type === 'key' ? 'key' : 'seed'
    const createdAt = w.createdAt && w.createdAt.trim() ? w.createdAt.trim() : new Date().toISOString()
    eligibleItems.push({
      id: w.id, walletId: w.id, label: w.label, chain: w.chain, family: w.chainFamily, address: w.address,
      type: secretType === 'seed' ? 'seed' : 'key', secretType, secret: secretStr,
      ...(w.addressType ? { addressType: w.addressType } : {}), derivationPath: w.derivationPath,
      ...(w.batchId ? { batchId: w.batchId } : {}), ...(w.runId ? { runId: w.runId } : {}),
      tracked: false, ...(w.tags ? { tags: w.tags } : {}), ...(w.listIds ? { listIds: w.listIds } : {}),
      ...(w.notes ? { note: w.notes } : {}), balance: w.balance ?? null,
      source: 'migration',
      specialScore: resolveSheetSpecialScore({ address: w.address, family: w.chainFamily, specialScore: w.specialScore }),
      createdAt,
    })
  }

  const migratedIds: string[] = []
  const progress: SheetMigrationProgress = {
    processed: refusedNoSecret.length, total, succeeded: 0, failed: refusedNoSecret.length,
    refusedNoSecret, dateComparisons: [], migratedIds, verifiedSheetTotal: null,
    status: eligibleItems.length === 0 ? 'completed' : 'running',
    message: total === 0 ? 'No MongoDB-owned wallets to migrate' : eligibleItems.length === 0 ? `Refused ${refusedNoSecret.length} wallet(s) with no secret; 0 sent.` : `Starting migration of ${eligibleItems.length} wallets (${refusedNoSecret.length} refused without secret)...`,
  }
  onProgress?.({ ...progress, refusedNoSecret: [...progress.refusedNoSecret], dateComparisons: [], migratedIds: [...migratedIds] })
  if (eligibleItems.length === 0) return progress

  const BATCH_SIZE = 200, sentByDate = new Map<string, number>()
  for (let offset = 0; offset < eligibleItems.length; offset += BATCH_SIZE) {
    const chunk = eligibleItems.slice(offset, offset + BATCH_SIZE), bulkRes = await sheetUpsertWallets(chunk)
    const failedKeys = new Set(bulkRes.failures.map((f) => (f.address ?? '').toLowerCase()).filter(Boolean))
    if (bulkRes.succeeded > 0) {
      for (const item of chunk) {
        if (!failedKeys.has(item.walletId.toLowerCase()) && !failedKeys.has(item.address.toLowerCase())) {
          const dateKey = toHoChiMinhDateKey(item.createdAt)
          sentByDate.set(dateKey, (sentByDate.get(dateKey) ?? 0) + 1)
          migratedIds.push(item.walletId)
          recordWalletOrigins([item.walletId, item.address], 'sheet')
        }
      }
    }
    progress.processed += chunk.length; progress.succeeded += bulkRes.succeeded; progress.failed += bulkRes.failed
    progress.migratedIds = [...migratedIds]
    progress.message = `Uploaded ${progress.processed}/${total} (${progress.succeeded} ok, ${refusedNoSecret.length} refused, ${progress.failed - refusedNoSecret.length} errors)`
    onProgress?.({ ...progress, refusedNoSecret: [...progress.refusedNoSecret], dateComparisons: [], migratedIds: [...migratedIds] })
  }

  progress.status = 'verifying'
  progress.message = 'Verifying Sheet counts per date (Asia/Ho_Chi_Minh)...'
  onProgress?.({ ...progress, refusedNoSecret: [...progress.refusedNoSecret], dateComparisons: [], migratedIds: [...migratedIds] })
  try {
    const synced = await loadWalletsFromSheet()
    const indexByDate = new Map<string, number>(synced.state.indexItems.map((i) => [toHoChiMinhDateKey(i.date), i.wallets]))
    const loadedByDate = new Map<string, number>()
    for (const item of synced.items) { const d = toHoChiMinhDateKey(item.createdAt); loadedByDate.set(d, (loadedByDate.get(d) ?? 0) + 1) }
    const allDates = Array.from(new Set([...sentByDate.keys(), ...indexByDate.keys()])).sort()
    const dateComparisons: SheetDateCountComparison[] = allDates.map((date) => {
      const sentCount = sentByDate.get(date) ?? 0, sheetCount = indexByDate.get(date) ?? loadedByDate.get(date) ?? 0
      return { date, sentCount, sheetCount, matched: sheetCount === sentCount }
    })
    const matchedDates = dateComparisons.filter((d) => d.matched).length
    progress.dateComparisons = dateComparisons; progress.migratedIds = [...migratedIds]; progress.verifiedSheetTotal = synced.items.length; progress.status = 'completed'
    progress.message = `Completed: ${progress.succeeded} sent, ${refusedNoSecret.length} refused (no secret). Verified ${matchedDates}/${dateComparisons.length} date(s) (${synced.items.length} total in Sheet).`
  } catch (err: unknown) {
    progress.status = 'completed'
    progress.message = `Sent ${progress.succeeded} (${refusedNoSecret.length} refused), but Sheet verification failed: ${err instanceof Error ? err.message : 'Unknown'}`
  }
  onProgress?.({ ...progress, refusedNoSecret: [...progress.refusedNoSecret], dateComparisons: [...progress.dateComparisons], migratedIds: [...migratedIds] })
  return progress
}

export const checkSheetPingStatus = async (): Promise<{ ok: boolean; status: string; overviewUrl: string | null; todayUrl?: string | null; todayDate?: string | null }> => {
  const [ping, idx] = await Promise.all([sheetPing(), sheetListIndex().catch(() => null)])
  const items = idx ? [...idx.items].sort((a, b) => b.date.localeCompare(a.date)) : [], todayKey = toHoChiMinhDateKey()
  const latest = items.find((i) => i.date === todayKey && Boolean(i.url || i.fileId)) ?? items.find((i) => Boolean(i.url || i.fileId))
  const todayUrl = latest ? (latest.url || `https://docs.google.com/spreadsheets/d/${latest.fileId}/edit`) : null
  const masterUrl = extractOverviewUrl(ping.raw, []) ?? extractOverviewUrl(idx?.raw ?? null, []), overviewUrl = masterUrl ?? todayUrl ?? idx?.overviewUrl ?? null
  if (overviewUrl) inMemorySheetSyncState.overviewUrl = overviewUrl
  return { ok: ping.ok, status: ping.ok ? 'Online' : ping.error ?? `HTTP ${ping.status}`, overviewUrl, todayUrl, todayDate: latest?.date ?? null }
}

// lib/sheets/runs-client.ts — Client actions for Sheet runs (single-date loadRunsFromSheetCached, listByRun) with in-memory cache and in-flight dedup
import { computeAddressSpecialnessScore } from '@/lib/storage-management'
import type { VanityRunHistoryEntry } from '@/lib/vanity-presets'
import type { PersistedBalanceSnapshot } from '@/types/wallet'
import { isRecord, postSheetStoreAction, resolveSheetSpecialScore, sheetListIndex, toRemoteAddressDto } from './client'
import { resolveTargetRunDateEntry, sortSheetIndexDesc, toHoChiMinhDateKey } from './date-selection'
import { createInFlightDeduplicator } from './in-flight-dedup'
import {
  mergeMongoAndSheetRuns as mergeMongoAndSheetRunsImpl,
  type MergedVanityRunEntry,
  type RunWalletPublicItem,
  type SheetRunPayload,
  toSheetRunRecord,
} from './runs-mappers'
import { recordWalletOrigins } from './wallet-origin'

export { resolveTargetRunDateEntry }

export { toSheetRunPayload, toSheetRunRecord, type MergedVanityRunEntry, type RunWalletPublicItem, type SheetRunPayload } from './runs-mappers'

interface CachedRunWalletsEntry { items: RunWalletPublicItem[]; total: number; complete: boolean }
const DELETED_RUNS_STORAGE_KEY = 'ledgerly.vanity.deleted_runs.v1'
let inMemorySheetRunsCache: SheetRunPayload[] = [], hasLoadedSheetRunsOnce = false, listRunsUnsupported = false, deletedRunIdsHydrated = false
let activeLoadedRunDate: string | null = null, availableRunDates: string[] = [], lastRunsError: string | null = null, lastRunsStatus: string | null = null
const loadedRunsByDate = new Map<string, SheetRunPayload[]>()
const runsLoadDedup = createInFlightDeduplicator<SheetRunPayload[]>()
const byRunDedup = createInFlightDeduplicator<{ items: RunWalletPublicItem[]; total: number; complete: boolean }>()
const deletedRunIds = new Set<string>(), inMemoryRunWalletsCache = new Map<string, CachedRunWalletsEntry>()
const emptyRunsPage = (): { items: SheetRunPayload[]; total: number } => ({ items: [], total: 0 })
export const getSheetRunsMeta = (): { activeDate: string | null; availableDates: string[]; error: string | null; status: string | null } => ({
  activeDate: activeLoadedRunDate, availableDates: [...availableRunDates], error: lastRunsError, status: lastRunsStatus,
})

const ensureDeletedRunsHydrated = (): void => {
  if (deletedRunIdsHydrated || typeof window === 'undefined') return
  deletedRunIdsHydrated = true
  try {
    const raw = window.localStorage.getItem(DELETED_RUNS_STORAGE_KEY), parsed: unknown = raw ? JSON.parse(raw) : null
    if (Array.isArray(parsed)) for (const id of parsed) if (typeof id === 'string' && id.trim()) deletedRunIds.add(id.trim())
  } catch { /* ignore */ }
}

export const isRunDeletedInCache = (runId: string): boolean => { ensureDeletedRunsHydrated(); return deletedRunIds.has(runId.trim()) }
export const markRunsDeletedInCache = (runIds: readonly string[]): void => {
  ensureDeletedRunsHydrated()
  for (const rawId of runIds) { const clean = rawId.trim(); if (clean) { deletedRunIds.add(clean); inMemoryRunWalletsCache.delete(clean) } }
  inMemorySheetRunsCache = inMemorySheetRunsCache.filter((r) => !deletedRunIds.has(r.runId))
  if (typeof window !== 'undefined') { try { window.localStorage.setItem(DELETED_RUNS_STORAGE_KEY, JSON.stringify(Array.from(deletedRunIds).slice(-500))) } catch { /* ignore */ } }
}

export const updateRunWalletBalanceInCache = (runId: string, walletId: string, address: string, balance: PersistedBalanceSnapshot): void => {
  const cached = inMemoryRunWalletsCache.get(runId.trim())
  if (!cached) return
  const idLow = walletId.trim().toLowerCase(), addrLow = address.trim().toLowerCase()
  cached.items = cached.items.map((it) => (it.walletId.toLowerCase() === idLow || it.address.toLowerCase() === addrLow ? { ...it, balance } : it))
}
export const getInMemorySheetRuns = (): SheetRunPayload[] => inMemorySheetRunsCache.filter((r) => !isRunDeletedInCache(r.runId))

export const sheetListRuns = async (params: { date?: string; offset?: number; limit?: number; source?: 'vanity' | 'wordlist' } = {}): Promise<{ items: SheetRunPayload[]; total: number }> => {
  if (listRunsUnsupported) return emptyRunsPage()
  const payload: Record<string, unknown> = {}
  if (params.date) payload.date = params.date
  if (typeof params.offset === 'number') payload.offset = params.offset
  if (typeof params.limit === 'number') payload.limit = params.limit
  if (params.source) payload.source = params.source
  const res = await postSheetStoreAction('listRuns', payload)
  if (!res.ok) { if (res.error && res.error.toLowerCase().includes('unknown_action')) listRunsUnsupported = true; return emptyRunsPage() }
  if (!res.raw) return emptyRunsPage()
  const rawList = Array.isArray(res.raw.items) ? res.raw.items : Array.isArray(res.raw.runs) ? res.raw.runs : []
  const items = rawList.filter(isRecord).map(toSheetRunRecord).filter((x): x is SheetRunPayload => x !== null && !isRunDeletedInCache(x.runId))
  return { items, total: typeof res.raw.total === 'number' ? res.raw.total : items.length }
}

export const loadRunsFromSheetCached = async (arg: boolean | { date?: string; forceRefresh?: boolean } = false): Promise<SheetRunPayload[]> => {
  const forceRefresh = typeof arg === 'boolean' ? arg : Boolean(arg.forceRefresh)
  const reqDate = typeof arg === 'object' && arg.date ? toHoChiMinhDateKey(arg.date) : ''
  if (!forceRefresh && !lastRunsError && reqDate && loadedRunsByDate.has(reqDate)) {
    activeLoadedRunDate = reqDate; inMemorySheetRunsCache = loadedRunsByDate.get(reqDate) ?? []
    lastRunsError = null
    return getInMemorySheetRuns()
  }
  if (!forceRefresh && !lastRunsError && !reqDate && hasLoadedSheetRunsOnce) return getInMemorySheetRuns()
  return runsLoadDedup.run(`${reqDate || '__latest__'}:${forceRefresh ? '1' : '0'}`, async () => {
    let indexRes: Awaited<ReturnType<typeof sheetListIndex>> | null = null
    let indexErrorMsg: string | null = null
    try {
      indexRes = await sheetListIndex()
      if (!indexRes.ok) indexErrorMsg = indexRes.error || `HTTP ${indexRes.status}`
    } catch (err: unknown) {
      indexErrorMsg = err instanceof Error ? err.message : 'Sheet listIndex request failed'
    }
    if (indexErrorMsg || !indexRes || !indexRes.ok) {
      lastRunsError = indexErrorMsg ?? 'Sheet listIndex failed'
      lastRunsStatus = `Error: ${lastRunsError}`
      return getInMemorySheetRuns()
    }
    const indexItems = sortSheetIndexDesc(indexRes.items)
    const datesWithRuns = listRunsUnsupported ? [] : indexItems.filter((d) => d.runs > 0).map((d) => toHoChiMinhDateKey(d.date))
    availableRunDates = datesWithRuns.length > 0 ? datesWithRuns : indexItems.map((d) => toHoChiMinhDateKey(d.date))
    const targetEntry = resolveTargetRunDateEntry(listRunsUnsupported ? [] : indexItems, reqDate || undefined)
    if (!targetEntry) {
      activeLoadedRunDate = null; inMemorySheetRunsCache = []; hasLoadedSheetRunsOnce = true
      lastRunsError = null; lastRunsStatus = listRunsUnsupported ? 'Unsupported (listRuns)' : 'OK · 0 runs (empty index)'
      return []
    }
    const targetDate = toHoChiMinhDateKey(targetEntry.date)
    if (listRunsUnsupported) {
      activeLoadedRunDate = targetDate; inMemorySheetRunsCache = []; hasLoadedSheetRunsOnce = true
      lastRunsError = null; lastRunsStatus = `Unsupported (listRuns · ${targetDate})`
      return []
    }
    const page = await sheetListRuns({ date: targetDate, offset: 0, limit: 200 }).catch(emptyRunsPage)
    const filtered = page.items.filter((r) => !isRunDeletedInCache(r.runId)).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
    if (!listRunsUnsupported) loadedRunsByDate.set(targetDate, filtered)
    activeLoadedRunDate = targetDate; inMemorySheetRunsCache = filtered; hasLoadedSheetRunsOnce = true
    lastRunsError = null
    lastRunsStatus = listRunsUnsupported ? `Unsupported (listRuns · ${targetDate})` : `OK · Loaded ${filtered.length} runs (${targetDate})`
    return getInMemorySheetRuns()
  })
}

const derivePattern = (label: string, rawPattern?: unknown): string =>
  typeof rawPattern === 'string' && rawPattern.trim() ? rawPattern.trim() : /^Vanity-([^-]+)(?:-\d+)?$/i.exec(label.trim())?.[1] ?? label.trim()

export const sheetListByRun = async (params: { runId: string; date?: string; offset?: number; limit?: number; forceRefresh?: boolean }): Promise<{ items: RunWalletPublicItem[]; total: number; complete: boolean }> => {
  const cleanRunId = params.runId.trim(), offset = Math.max(0, params.offset ?? 0), limit = Math.max(1, params.limit ?? 200)
  if (!cleanRunId) return { items: [], total: 0, complete: true }
  if (params.forceRefresh && offset === 0) inMemoryRunWalletsCache.delete(cleanRunId)
  const cached = !params.forceRefresh ? inMemoryRunWalletsCache.get(cleanRunId) : undefined
  if (cached && (cached.complete || cached.items.length >= offset + limit)) {
    return { items: cached.items.slice(offset, offset + limit), total: cached.total, complete: cached.complete }
  }
  const dateKey = params.date ? toHoChiMinhDateKey(params.date) : ''
  return byRunDedup.run(`${cleanRunId}:${dateKey}:${offset}:${limit}:${params.forceRefresh ? '1' : '0'}`, async () => {
    const base = { runId: cleanRunId, offset, limit }
    let res = await postSheetStoreAction('listByRun', dateKey ? { ...base, date: dateKey } : base)
    let rawItems = res.ok && res.raw && Array.isArray(res.raw.items) ? res.raw.items : []
    if (rawItems.length === 0 && dateKey && offset === 0) {
      res = await postSheetStoreAction('listByRun', base)
      rawItems = res.ok && res.raw && Array.isArray(res.raw.items) ? res.raw.items : []
    }
    const pageItems: RunWalletPublicItem[] = []
    for (const raw of rawItems) {
      if (!isRecord(raw)) continue
      const dto = toRemoteAddressDto(raw)
      if (!dto) continue
      const fam = dto.chainFamily ?? 'evm', scoreInfo = computeAddressSpecialnessScore(dto.address, fam === 'evm' ? 'evm' : fam)
      const specialScore = resolveSheetSpecialScore({ address: dto.address, family: fam, specialScore: dto.specialScore })
      pageItems.push({
        id: dto.id, walletId: dto.id, label: dto.label, address: dto.address, chain: dto.chain, chainFamily: fam, type: dto.type ?? 'key',
        ...(dto.derivationPath ? { derivationPath: dto.derivationPath } : {}), runId: cleanRunId, source: dto.source ?? 'vanity',
        pattern: derivePattern(dto.label, raw.pattern ?? raw.matchedPattern), specialScore, specialTier: scoreInfo.readout,
        ...(dto.balance ? { balance: dto.balance } : {}), storageOrigin: 'sheet', createdAt: dto.createdAt,
      })
    }
    if (pageItems.length > 0) recordWalletOrigins(pageItems.flatMap((i) => [i.id, i.address]), 'sheet')
    const mergedMap = new Map<string, RunWalletPublicItem>()
    for (const prev of inMemoryRunWalletsCache.get(cleanRunId)?.items ?? []) mergedMap.set(prev.address.toLowerCase(), prev)
    for (const next of pageItems) mergedMap.set(next.address.toLowerCase(), next)
    const mergedItems = Array.from(mergedMap.values()), rawTotal = res.raw && typeof res.raw.total === 'number' ? res.raw.total : null
    const total = rawTotal !== null ? Math.max(rawTotal, mergedItems.length) : mergedItems.length
    const complete = pageItems.length < limit || pageItems.length > limit || (rawTotal !== null && mergedItems.length >= rawTotal)
    inMemoryRunWalletsCache.set(cleanRunId, { items: mergedItems, total, complete })
    return { items: pageItems.length > limit ? pageItems.slice(offset, offset + limit) : pageItems, total, complete }
  })
}

export const mergeMongoAndSheetRuns = (
  mongoRuns: readonly VanityRunHistoryEntry[], sheetRuns: readonly SheetRunPayload[], localSavedByRunId: ReadonlyMap<string, number>,
): MergedVanityRunEntry[] => mergeMongoAndSheetRunsImpl(mongoRuns, sheetRuns, localSavedByRunId, isRunDeletedInCache)

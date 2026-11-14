// lib/sheets/runs-client.ts — Sheet Runs mapper (upsertRuns) and client actions for listRuns and listByRun with in-memory cache
import { computeAddressSpecialnessScore } from '@/lib/storage-management'
import type { VanityPatternInput, VanityStopMode, VanityStopReason } from '@/lib/vanity-rules'
import type { VanityRunHistoryEntry } from '@/lib/vanity-presets'
import type { ChainFamily, PersistedBalanceSnapshot, WalletStorageOrigin } from '@/types/wallet'
import { isRecord, postSheetStoreAction, resolveSheetSpecialScore, sheetListIndex, toRemoteAddressDto, type SheetRunItem } from './client'
import { recordWalletOrigins } from './wallet-origin'
import { toHoChiMinhDateKey } from './wallets-sync'

export interface SheetRunPayload {
  runId: string; time: string; source: 'vanity' | 'wordlist'; patterns: string; mode: string; workers: number
  attempts: number; durationSec: number; speed: number; stopReason: string; matchCount: number; savedCount: number
}
export interface MergedVanityRunEntry extends VanityRunHistoryEntry {
  source: 'vanity' | 'wordlist'; durationSec: number; savedCount: number; origin: 'mongodb' | 'sheet' | 'both'
}
export interface RunWalletPublicItem {
  id: string; walletId: string; label: string; address: string; chain: string; chainFamily: ChainFamily; type: 'watch' | 'seed' | 'key'
  derivationPath?: string; runId: string; source: string; pattern: string; specialScore: number; specialTier: string
  balance?: PersistedBalanceSnapshot | null; storageOrigin: WalletStorageOrigin; createdAt: string
}

const VALID_STOP_REASONS: readonly VanityStopReason[] = ['Target matches reached', 'Time limit reached', 'Attempts limit reached', 'User stop', 'Interrupted by reload']
const toVanityStopReason = (raw: string): VanityStopReason => {
  const found = VALID_STOP_REASONS.find((r) => r.toLowerCase() === raw.trim().toLowerCase())
  if (found) return found
  const lower = raw.toLowerCase()
  if (lower.includes('match') || lower.includes('target')) return 'Target matches reached'
  if (lower.includes('time') || lower.includes('duration')) return 'Time limit reached'
  if (lower.includes('attempt')) return 'Attempts limit reached'
  return lower.includes('interrupt') || lower.includes('reload') ? 'Interrupted by reload' : 'User stop'
}

export const toSheetRunPayload = (item: SheetRunItem): SheetRunPayload => {
  const runId = (item.runId ?? item.id).trim(), time = (item.time ?? item.timestamp).trim() || new Date().toISOString()
  const source: 'vanity' | 'wordlist' = item.source === 'wordlist' ? 'wordlist' : 'vanity'
  const patterns = (item.patterns ?? item.patternSummary ?? item.labelPrefix ?? '').trim() || (source === 'wordlist' ? 'Wordlist' : 'Vanity')
  const mode = item.mode.trim() || 'prefix', rawWorkers = typeof item.workers === 'number' && Number.isFinite(item.workers) ? item.workers : item.workerCount
  const workers = typeof rawWorkers === 'number' && Number.isFinite(rawWorkers) ? Math.max(1, Math.floor(rawWorkers)) : 1
  const attempts = Math.max(0, Math.floor(item.attempts || 0))
  const durationSec = typeof item.durationSec === 'number' && Number.isFinite(item.durationSec) ? Math.max(0, Number(item.durationSec.toFixed(2))) : Math.max(0, Number(((item.durationMs || 0) / 1000).toFixed(2)))
  const speed = typeof item.speed === 'number' && Number.isFinite(item.speed) ? Math.max(0, Math.round(item.speed)) : durationSec > 0 ? Math.max(0, Math.round(attempts / durationSec)) : 0
  const stopReason = (item.stopReason ?? 'User stop').trim() || 'User stop'
  const matchCount = Math.max(0, Math.floor(item.matchCount ?? item.valid ?? 0)), savedCount = Math.max(0, Math.floor(item.savedCount ?? 0))
  return { runId, time, source, patterns, mode, workers, attempts, durationSec, speed, stopReason, matchCount, savedCount }
}

export const toSheetRunRecord = (r: Record<string, unknown>): SheetRunPayload | null => {
  const runId = typeof r.runId === 'string' && r.runId.trim() ? r.runId.trim() : typeof r.id === 'string' && r.id.trim() ? r.id.trim() : ''
  if (!runId) return null
  const time = typeof r.time === 'string' && r.time.trim() ? r.time.trim() : typeof r.timestamp === 'string' && r.timestamp.trim() ? r.timestamp.trim() : new Date().toISOString()
  const rawSource = typeof r.source === 'string' ? r.source.trim().toLowerCase() : '', source: 'vanity' | 'wordlist' = rawSource === 'wordlist' || runId.startsWith('wl-run-') ? 'wordlist' : 'vanity'
  const patterns = typeof r.patterns === 'string' && r.patterns.trim() ? r.patterns.trim() : typeof r.patternSummary === 'string' && r.patternSummary.trim() ? r.patternSummary.trim() : source === 'wordlist' ? 'Wordlist' : 'Vanity'
  const mode = typeof r.mode === 'string' && r.mode.trim() ? r.mode.trim() : 'prefix', workers = Math.max(1, Math.floor(Number(r.workers ?? r.workerCount ?? 1) || 1))
  const attempts = Math.max(0, Math.floor(Number(r.attempts ?? 0) || 0))
  const durationSec = r.durationSec !== undefined ? Math.max(0, Number(Number(r.durationSec).toFixed(2)) || 0) : Math.max(0, Number(((Number(r.durationMs ?? 0) || 0) / 1000).toFixed(2)))
  const speed = Math.max(0, Math.round(Number(r.speed ?? (durationSec > 0 ? attempts / durationSec : 0)) || 0)), stopReason = typeof r.stopReason === 'string' && r.stopReason.trim() ? r.stopReason.trim() : 'User stop'
  const matchCount = Math.max(0, Math.floor(Number(r.matchCount ?? r.valid ?? 0) || 0)), savedCount = Math.max(0, Math.floor(Number(r.savedCount ?? 0) || 0))
  return { runId, time, source, patterns, mode, workers, attempts, durationSec, speed, stopReason, matchCount, savedCount }
}

interface CachedRunWalletsEntry { items: RunWalletPublicItem[]; total: number; complete: boolean }
const DELETED_RUNS_STORAGE_KEY = 'ledgerly.vanity.deleted_runs.v1'
let inMemorySheetRunsCache: SheetRunPayload[] = [], hasLoadedSheetRunsOnce = false, listRunsUnsupported = false, deletedRunIdsHydrated = false
const deletedRunIds = new Set<string>(), inMemoryRunWalletsCache = new Map<string, CachedRunWalletsEntry>()
const emptyRunsPage = (): { items: SheetRunPayload[]; total: number } => ({ items: [], total: 0 })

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

export const loadRunsFromSheetCached = async (forceRefresh = false): Promise<SheetRunPayload[]> => {
  if (hasLoadedSheetRunsOnce && !forceRefresh) return getInMemorySheetRuns()
  const byId = new Map<string, SheetRunPayload>()
  const [directPage, indexRes] = await Promise.all([sheetListRuns({ offset: 0, limit: 200 }).catch(emptyRunsPage), sheetListIndex().catch(() => null)])
  for (const r of directPage.items) if (!isRunDeletedInCache(r.runId)) byId.set(r.runId, r)
  const datesWithRuns = listRunsUnsupported ? [] : (indexRes?.items ?? []).filter((d) => d.runs > 0).map((d) => d.date)
  if (datesWithRuns.length > 0) {
    const pages = await Promise.all(datesWithRuns.map((date) => sheetListRuns({ date, offset: 0, limit: 200 }).catch(emptyRunsPage)))
    for (const p of pages) for (const r of p.items) if (!isRunDeletedInCache(r.runId)) byId.set(r.runId, r)
  }
  inMemorySheetRunsCache = Array.from(byId.values()).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
  hasLoadedSheetRunsOnce = true
  return getInMemorySheetRuns()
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
  const base = { runId: cleanRunId, offset, limit }
  let res = await postSheetStoreAction('listByRun', params.date ? { ...base, date: toHoChiMinhDateKey(params.date) } : base)
  let rawItems = res.ok && res.raw && Array.isArray(res.raw.items) ? res.raw.items : []
  if (rawItems.length === 0 && params.date && offset === 0) {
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
}

const buildFallbackPatterns = (summary: string, modeStr: string): VanityPatternInput[] => {
  const mode: VanityPatternInput['mode'] = modeStr === 'suffix' || modeStr === 'both' || modeStr === 'contains' ? modeStr : 'prefix'
  const hex = summary.replace(/^prefix:|^suffix:|^contains:/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, 8) || 'dead'
  return [{ id: 'pat-0', mode, prefix: mode === 'suffix' ? '' : hex, suffix: mode === 'suffix' ? hex : '' }]
}

export const mergeMongoAndSheetRuns = (
  mongoRuns: readonly VanityRunHistoryEntry[], sheetRuns: readonly SheetRunPayload[], localSavedByRunId: ReadonlyMap<string, number>,
): MergedVanityRunEntry[] => {
  const map = new Map<string, MergedVanityRunEntry>()
  for (const m of mongoRuns) {
    if (isRunDeletedInCache(m.id)) continue
    const source: 'vanity' | 'wordlist' = m.source === 'wordlist' || m.id.startsWith('wl-run-') || m.patternSummary.toLowerCase().startsWith('wordlist') ? 'wordlist' : 'vanity'
    map.set(m.id, { ...m, source, durationSec: Number((m.durationMs / 1000).toFixed(2)), savedCount: Math.max(m.savedCount ?? 0, localSavedByRunId.get(m.id) ?? 0), origin: 'mongodb' })
  }
  for (const s of sheetRuns) {
    if (isRunDeletedInCache(s.runId)) continue
    const existing = map.get(s.runId), localSaved = localSavedByRunId.get(s.runId) ?? 0
    if (existing) {
      map.set(s.runId, { ...existing, attempts: Math.max(existing.attempts, s.attempts), matchCount: Math.max(existing.matchCount, s.matchCount), savedCount: Math.max(existing.savedCount, s.savedCount, localSaved), durationSec: existing.durationSec > 0 ? existing.durationSec : s.durationSec, origin: 'both' })
    } else {
      const stopMode: VanityStopMode = 'matches'
      map.set(s.runId, { id: s.runId, timestamp: s.time, source: s.source, patterns: buildFallbackPatterns(s.patterns, s.mode), patternSummary: s.patterns, mode: s.mode, workerCount: s.workers, stopMode, targetMatches: Math.max(1, s.matchCount || 1), targetSeconds: Math.max(1, Math.round(s.durationSec || 30)), maxRunMinutes: 10, maxAttemptsCap: Math.max(50_000_000, s.attempts), attempts: s.attempts, durationMs: Math.round(s.durationSec * 1000), durationSec: s.durationSec, speed: s.speed, stopReason: toVanityStopReason(s.stopReason), interrupted: s.stopReason === 'Interrupted by reload', matchCount: s.matchCount, savedCount: Math.max(s.savedCount, localSaved), origin: 'sheet' })
    }
  }
  return Array.from(map.values())
}

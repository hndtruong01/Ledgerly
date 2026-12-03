// lib/sheets/activity-reconcile.ts — In-memory Sheet activity log (last 50 calls), unknown_action/busy toast bus, and per-date Sheet vs Ledgerly reconciliation
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { Wallet } from '@/types/wallet'
import { sheetList, sheetListIndex } from './client'
import { isVanityOrWordlistWallet } from './payload-mappers'
import { isWalletMarkedDeleted } from './wallet-origin'
import { getInMemorySheetWallets, toHoChiMinhDateKey } from './wallets-sync'

export interface SheetActivityLogEntry {
  id: string
  timestamp: string
  action: string
  itemCount: number
  ok: boolean
  statusText: string
  durationMs: number
  isUnknownAction: boolean
  isBusy: boolean
}

export interface SheetErrorToast {
  id: string
  kind: 'unknown_action' | 'busy'
  action: string
  message: string
  timestamp: string
}

export interface SheetDateReconcileRow {
  date: string
  expectedCount: number
  sheetIndexCount: number
  sheetActualCount: number
  missingInSheet: string[]
  missingInLedgerly: string[]
  matched: boolean
}

export interface SheetReconcileReport {
  ranAt: string
  rows: SheetDateReconcileRow[]
  totalExpected: number
  totalSheetIndex: number
  totalMissingInSheet: number
  totalMissingInLedgerly: number
}

const MAX_ACTIVITY_LOG = 50
let activityLog: SheetActivityLogEntry[] = []
let activeToasts: SheetErrorToast[] = []
const activityListeners = new Set<() => void>()
const toastListeners = new Set<() => void>()

const notifyActivity = (): void => { for (const fn of activityListeners) fn() }
const notifyToasts = (): void => { for (const fn of toastListeners) fn() }

export const detectUnknownActionError = (errorText: string | undefined, raw: Record<string, unknown> | null): boolean => {
  const code = raw && typeof raw.code === 'string' ? raw.code : raw && typeof raw.error === 'string' ? raw.error : ''
  const combined = `${errorText ?? ''} ${code}`.toLowerCase()
  return combined.includes('unknown_action') || combined.includes('unknown action') || combined.includes('unsupported action')
}

export const recordSheetCallActivity = (params: {
  action: string
  itemCount: number
  ok: boolean
  errorText?: string
  durationMs: number
  busy?: boolean
  raw?: Record<string, unknown> | null
}): void => {
  const nowIso = formatVietnamIsoTimestamp()
  const isUnknownAction = !params.ok && detectUnknownActionError(params.errorText, params.raw ?? null)
  const isBusy = Boolean(params.busy) || (!params.ok && Boolean(params.errorText && params.errorText.toLowerCase().includes('busy')))
  const statusText = params.ok
    ? 'OK'
    : isUnknownAction
      ? `unknown_action (${params.errorText ?? 'Unsupported action'})`
      : isBusy
        ? `busy (${params.errorText ?? 'Sheet busy'})`
        : params.errorText || 'Failed'

  const entry: SheetActivityLogEntry = {
    id: `sh-act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    action: params.action,
    itemCount: Math.max(0, params.itemCount),
    ok: params.ok,
    statusText,
    durationMs: Math.max(0, Math.round(params.durationMs)),
    isUnknownAction,
    isBusy,
  }

  activityLog = [entry, ...activityLog].slice(0, MAX_ACTIVITY_LOG)
  notifyActivity()

  if ((isUnknownAction && params.action !== 'listRuns') || isBusy) {
    const kind: 'unknown_action' | 'busy' = isUnknownAction ? 'unknown_action' : 'busy'
    const toast: SheetErrorToast = {
      id: entry.id,
      kind,
      action: params.action,
      message: isUnknownAction
        ? `Sheet error [unknown_action] on "${params.action}": ${params.errorText ?? 'Action not supported by deployed Apps Script'}`
        : `Sheet error [busy] on "${params.action}": ${params.errorText ?? 'Apps Script is busy or rate-limited'}`,
      timestamp: nowIso,
    }
    activeToasts = [toast, ...activeToasts].slice(0, 5)
    notifyToasts()
  }
}

export const getSheetActivityLog = (): SheetActivityLogEntry[] => [...activityLog]
export const getFailedSheetActivityCount = (): number => activityLog.filter((e) => !e.ok).length
export const clearSheetActivityLog = (): void => { activityLog = []; notifyActivity() }
export const subscribeSheetActivity = (listener: () => void): (() => void) => {
  activityListeners.add(listener)
  return () => activityListeners.delete(listener)
}

export const getSheetErrorToasts = (): SheetErrorToast[] => [...activeToasts]
export const dismissSheetErrorToast = (id: string): void => {
  activeToasts = activeToasts.filter((t) => t.id !== id)
  notifyToasts()
}
export const subscribeSheetErrorToasts = (listener: () => void): (() => void) => {
  toastListeners.add(listener)
  return () => toastListeners.delete(listener)
}

export const reconcileLedgerlyWithSheet = async (
  localWallets: readonly Wallet[],
  options: { date?: string } = {},
): Promise<SheetReconcileReport> => {
  const indexRes = await sheetListIndex()
  if (!indexRes.ok) throw new Error(indexRes.error || `Sheet listIndex failed (HTTP ${indexRes.status})`)

  const expectedByDate = new Map<string, Map<string, string>>()
  const addExpected = (id: string, address: string, createdAt?: string): void => {
    const cleanId = id.trim()
    if (!cleanId || isWalletMarkedDeleted({ walletId: cleanId, address })) return
    const dateKey = toHoChiMinhDateKey(createdAt)
    const mapForDate = expectedByDate.get(dateKey) ?? new Map<string, string>()
    const dedupeKey = (address.trim() || cleanId).toLowerCase()
    if (!mapForDate.has(dedupeKey)) mapForDate.set(dedupeKey, cleanId)
    expectedByDate.set(dateKey, mapForDate)
  }

  for (const w of localWallets) {
    if (w.storageOrigin === 'sheet' || isVanityOrWordlistWallet(w)) addExpected(w.id, w.address, w.createdAt)
  }
  for (const sw of getInMemorySheetWallets()) addExpected(sw.id, sw.address, sw.createdAt)

  const indexCountByDate = new Map<string, number>()
  for (const item of indexRes.items) indexCountByDate.set(item.date, Math.max(0, item.wallets))

  const indexDatesDesc = Array.from(indexCountByDate.keys()).sort((a, b) => b.localeCompare(a))
  const expectedDatesDesc = Array.from(expectedByDate.keys()).sort((a, b) => b.localeCompare(a))
  const chosenDate = options.date ? toHoChiMinhDateKey(options.date) : (indexDatesDesc[0] ?? expectedDatesDesc[0])
  const rows: SheetDateReconcileRow[] = []
  if (chosenDate) {
    const date = chosenDate
    const expectedMap = expectedByDate.get(date) ?? new Map<string, string>(), sheetIndexCount = indexCountByDate.get(date) ?? 0
    const sheetIdsByKey = new Map<string, string>(), limit = 500
    let offset = 0
    while (true) {
      const page = await sheetList({ date, offset, limit })
      for (const item of page.items) {
        const key = (item.address.trim() || item.id.trim()).toLowerCase()
        if (key && !sheetIdsByKey.has(key)) sheetIdsByKey.set(key, item.id.trim())
      }
      offset += page.items.length
      if (page.items.length < limit || offset >= page.total) break
    }
    const missingInSheet = Array.from(expectedMap.entries()).filter(([k]) => !sheetIdsByKey.has(k)).map(([, id]) => id)
    const missingInLedgerly = Array.from(sheetIdsByKey.entries()).filter(([k]) => !expectedMap.has(k)).map(([, id]) => id)
    const expectedCount = expectedMap.size, sheetActualCount = sheetIdsByKey.size
    rows.push({
      date, expectedCount, sheetIndexCount, sheetActualCount, missingInSheet, missingInLedgerly,
      matched: expectedCount === sheetIndexCount && missingInSheet.length === 0 && missingInLedgerly.length === 0,
    })
  }
  return {
    ranAt: formatVietnamIsoTimestamp(), rows,
    totalExpected: rows.reduce((s, r) => s + r.expectedCount, 0),
    totalSheetIndex: rows.reduce((s, r) => s + r.sheetIndexCount, 0),
    totalMissingInSheet: rows.reduce((s, r) => s + r.missingInSheet.length, 0),
    totalMissingInLedgerly: rows.reduce((s, r) => s + r.missingInLedgerly.length, 0),
  }
}

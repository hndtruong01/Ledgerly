// lib/sheets/date-selection.ts — Pure Ho Chi Minh date normalization and index date-selection helpers for Sheet wallets and runs
import type { SheetIndexItem } from '@/lib/sheets/client'

const HCMC_PARTS_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export const toHoChiMinhDateKey = (isoOrDate?: string): string => {
  const trimmed = (isoOrDate ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const parsed = trimmed ? new Date(trimmed) : new Date()
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed
  const parts = HCMC_PARTS_FMT.formatToParts(safeDate)
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970'
  const m = parts.find((p) => p.type === 'month')?.value ?? '01'
  const d = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${y}-${m}-${d}`
}

export const sortSheetIndexDesc = (indexItems: readonly SheetIndexItem[]): SheetIndexItem[] =>
  [...indexItems].sort((a, b) => toHoChiMinhDateKey(b.date).localeCompare(toHoChiMinhDateKey(a.date)))

export const selectSheetIndexDateEntry = (
  indexItems: readonly SheetIndexItem[],
  metric: 'wallets' | 'runs',
  requestedDate?: string,
): SheetIndexItem | null => {
  const cleanRequested = requestedDate?.trim()
  if (cleanRequested) {
    const key = toHoChiMinhDateKey(cleanRequested)
    return (
      indexItems.find((item) => toHoChiMinhDateKey(item.date) === key) ?? {
        date: key,
        fileId: '',
        url: '',
        wallets: 0,
        runs: 0,
        checked: 0,
        funded: 0,
      }
    )
  }
  const sorted = sortSheetIndexDesc(indexItems)
  if (sorted.length === 0) return null
  return sorted.find((item) => item[metric] > 0) ?? sorted[0]
}

export const resolveTargetDateEntry = (
  indexItems: readonly SheetIndexItem[],
  requestedDate?: string,
): SheetIndexItem | null => selectSheetIndexDateEntry(indexItems, 'wallets', requestedDate)

export const resolveTargetRunDateEntry = (
  indexItems: readonly SheetIndexItem[],
  requestedDate?: string,
): SheetIndexItem | null => selectSheetIndexDateEntry(indexItems, 'runs', requestedDate)

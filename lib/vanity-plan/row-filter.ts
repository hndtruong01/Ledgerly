// lib/vanity-plan/row-filter.ts — Pure search, status filtering, pagination, and 1-line row summary helpers for Address Plan
import type { FeasibilityResult } from '@/lib/vanity-positions'
import { PLAN_KIND_LABELS } from './default-kinds'
import type { AddressPlanItemConfig, VanityPlanKind } from './types'

export type AddressPlanRowStatusFilter = 'all' | 'configured' | 'unassigned'

export const ADDRESS_PLAN_ROWS_PER_PAGE = 25

export interface AddressPlanFilterCounts {
  total: number
  configured: number
  unassigned: number
}

export interface FilteredAddressPlanRows {
  filtered: string[]
  counts: AddressPlanFilterCounts
}

export interface AddressPlanRowSummary {
  enabledCount: number
  activeLabelsText: string
  etaText: string
  band: 'none' | 'green' | 'yellow' | 'red'
  hasBlockedActive: boolean
}

export const filterPlanAddresses = (
  addresses: readonly string[],
  configs: Readonly<Record<string, AddressPlanItemConfig>>,
  rawQuery: string,
  statusFilter: AddressPlanRowStatusFilter,
): FilteredAddressPlanRows => {
  const query = rawQuery.trim().toLowerCase()
  let configured = 0
  let unassigned = 0
  const filtered: string[] = []

  for (const addr of addresses) {
    const lower = addr.toLowerCase()
    const cfg = configs[lower]
    const isConfigured = (cfg?.enabledKinds.length ?? 0) > 0
    if (isConfigured) configured += 1
    else unassigned += 1

    if (statusFilter === 'configured' && !isConfigured) continue
    if (statusFilter === 'unassigned' && isConfigured) continue

    if (query) {
      const labelLower = (cfg?.addressLabel ?? '').toLowerCase()
      if (!lower.includes(query) && !labelLower.includes(query)) continue
    }
    filtered.push(addr)
  }

  return {
    filtered,
    counts: { total: addresses.length, configured, unassigned },
  }
}

export const paginatePlanAddresses = (
  filtered: readonly string[],
  page: number,
  pageSize: number = ADDRESS_PLAN_ROWS_PER_PAGE,
): { items: string[]; currentPage: number; totalPages: number; startIndex: number } => {
  const safeSize = Math.max(1, pageSize)
  const totalPages = Math.max(1, Math.ceil(filtered.length / safeSize))
  const currentPage = Math.max(1, Math.min(page, totalPages))
  const startIndex = (currentPage - 1) * safeSize
  return {
    items: filtered.slice(startIndex, startIndex + safeSize),
    currentPage,
    totalPages,
    startIndex,
  }
}

export const summarizeAddressPlanRow = (
  config: AddressPlanItemConfig,
  chipFeasibility: Record<VanityPlanKind, FeasibilityResult> | undefined,
): AddressPlanRowSummary => {
  const enabled = config.enabledKinds
  if (enabled.length === 0) {
    return {
      enabledCount: 0,
      activeLabelsText: 'No types',
      etaText: '—',
      band: 'none',
      hasBlockedActive: false,
    }
  }

  const labels = enabled.map((k) => PLAN_KIND_LABELS[k])
  const activeLabelsText = labels.length <= 3
    ? labels.join(' · ')
    : `${labels.slice(0, 2).join(' · ')} +${labels.length - 2}`

  let hardestFeas: FeasibilityResult | undefined
  let hasBlockedActive = false
  let hasYellow = false

  for (const kind of enabled) {
    const feas = chipFeasibility?.[kind]
    if (!feas) continue
    const isRed = feas.band === 'red' || feas.blocked || feas.positionCount > 9
    if (isRed) hasBlockedActive = true
    else if (feas.band === 'yellow') hasYellow = true
    if (!hardestFeas || feas.tries > hardestFeas.tries) {
      hardestFeas = feas
    }
  }

  const band: 'green' | 'yellow' | 'red' = hasBlockedActive ? 'red' : hasYellow ? 'yellow' : 'green'
  const etaText = hardestFeas
    ? `${hardestFeas.formattedTime} (${hardestFeas.positionCount} pos)`
    : hasBlockedActive
      ? 'High compute (>9 pos)'
      : '—'

  return {
    enabledCount: enabled.length,
    activeLabelsText,
    etaText,
    band,
    hasBlockedActive,
  }
}

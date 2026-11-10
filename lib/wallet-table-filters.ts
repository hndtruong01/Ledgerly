// lib/wallet-table-filters.ts — Wallets table filters (list, source, batch/run, chain, type, balance state, key location, date range) and bulk list helpers
import { assignAddressesToNamedList, getNamedLists, moveAddressesToNamedList, WATCHLIST_LIST_ID } from '@/lib/named-lists'
import { isWalletSecretInDatabase } from '@/lib/secret-status-client'
import type { UnifiedWalletRow } from '@/types/wallet'

export type WalletSourceFilter =
  | 'all'
  | 'vanity'
  | 'wordlist'
  | 'import'
  | 'recover'
  | 'migration'
  | 'manual'
  | 'derive'

export type KeyLocationFilter =
  | 'all'
  | 'sheet'
  | 'mongodb'
  | 'local'
  | 'watch-only'
  | 'missing'

export interface WalletTableExtraFiltersState {
  sourceFilter: WalletSourceFilter
  keyLocationFilter: KeyLocationFilter
  dateFrom: string
  dateTo: string
}

export const DEFAULT_WALLET_TABLE_EXTRA_FILTERS: WalletTableExtraFiltersState = {
  sourceFilter: 'all',
  keyLocationFilter: 'all',
  dateFrom: '',
  dateTo: '',
}

export const parseWalletSourceFilter = (val: string): WalletSourceFilter => {
  if (
    val === 'vanity' ||
    val === 'wordlist' ||
    val === 'import' ||
    val === 'recover' ||
    val === 'migration' ||
    val === 'manual' ||
    val === 'derive'
  ) {
    return val
  }
  return 'all'
}

export const parseKeyLocationFilter = (val: string): KeyLocationFilter => {
  if (
    val === 'sheet' ||
    val === 'mongodb' ||
    val === 'local' ||
    val === 'watch-only' ||
    val === 'missing'
  ) {
    return val
  }
  return 'all'
}

export const inferWalletRowSource = (row: UnifiedWalletRow): Exclude<WalletSourceFilter, 'all'> => {
  const explicit = (row.source ?? '').trim().toLowerCase()
  if (
    explicit === 'vanity' ||
    explicit === 'wordlist' ||
    explicit === 'import' ||
    explicit === 'recover' ||
    explicit === 'migration' ||
    explicit === 'manual' ||
    explicit === 'derive'
  ) {
    return explicit
  }
  if (row.isVaultRecovery) return 'recover'
  const path = row.derivationPath.toLowerCase()
  const label = row.label.toLowerCase()
  const tag = row.batchTag.toLowerCase()
  const runId = (row.runId ?? '').toLowerCase()
  if (path.startsWith('vanity/') || runId.startsWith('b58-run-') || tag === 'vanity' || label.startsWith('vanity') || label.startsWith('base58-')) {
    return 'vanity'
  }
  if (runId.startsWith('wl-run-') || tag === 'batch-wallet' || tag.startsWith('wordlist') || label.startsWith('batch') || label.startsWith('wordlist')) {
    return 'wordlist'
  }
  if (tag === 'recovered' || label.startsWith('recovered')) return 'recover'
  if (tag === 'derived' || label.startsWith('derived')) return 'derive'
  if (row.walletType === 'watch' || path.startsWith('watch:') || path === 'watch-only' || path.startsWith('key/') || path.startsWith('wif/')) {
    return 'import'
  }
  return 'manual'
}

export const matchesKeyLocationFilter = (
  row: UnifiedWalletRow,
  filter: KeyLocationFilter,
  secretsStatusMap?: ReadonlyMap<string, boolean>,
): boolean => {
  if (filter === 'all') return true
  if (filter === 'watch-only') return row.secretState === 'watch-only'
  if (filter === 'missing') return row.secretState === 'missing'
  if (filter === 'sheet') return row.storageOrigin === 'sheet'
  const inDb = isWalletSecretInDatabase(
    { walletId: row.walletId, trackedId: row.trackedId, address: row.address },
    secretsStatusMap,
  )
  if (filter === 'mongodb') return row.storageOrigin !== 'sheet' && inDb
  if (filter === 'local') return row.hasSecret && row.storageOrigin !== 'sheet' && !inDb
  return true
}

export const matchesDateRangeFilter = (
  createdAt: string,
  dateFrom: string,
  dateTo: string,
): boolean => {
  const fromTrim = dateFrom.trim()
  const toTrim = dateTo.trim()
  if (!fromTrim && !toTrim) return true
  const createdMs = Date.parse(createdAt)
  if (!Number.isFinite(createdMs)) return false
  if (fromTrim) {
    const fromMs = Date.parse(`${fromTrim}T00:00:00.000Z`)
    if (Number.isFinite(fromMs) && createdMs < fromMs) return false
  }
  if (toTrim) {
    const toMs = Date.parse(`${toTrim}T23:59:59.999Z`)
    if (Number.isFinite(toMs) && createdMs > toMs) return false
  }
  return true
}

export const applyExtraWalletTableFilters = (
  rows: readonly UnifiedWalletRow[],
  extra: WalletTableExtraFiltersState,
  secretsStatusMap?: ReadonlyMap<string, boolean>,
): UnifiedWalletRow[] => {
  const { sourceFilter, keyLocationFilter, dateFrom, dateTo } = extra
  if (sourceFilter === 'all' && keyLocationFilter === 'all' && !dateFrom.trim() && !dateTo.trim()) {
    return [...rows]
  }
  return rows.filter((row) => {
    if (sourceFilter !== 'all' && inferWalletRowSource(row) !== sourceFilter) return false
    if (!matchesKeyLocationFilter(row, keyLocationFilter, secretsStatusMap)) return false
    if (!matchesDateRangeFilter(row.createdAt, dateFrom, dateTo)) return false
    return true
  })
}

export const runBulkWalletListAssignment = async (params: {
  mode: 'add' | 'move'
  listId: string
  allRows: readonly UnifiedWalletRow[]
  selectedKeys: ReadonlySet<string>
  toggleTrackedAddress: (input: {
    address: string; chain: string; label: string; derivationPath?: string; sourceWalletId?: string; isInternalBatch?: boolean
  }) => void
}): Promise<{ updatedCount: number; message: string } | null> => {
  const { mode, listId, allRows, selectedKeys, toggleTrackedAddress } = params
  const selectedRows = allRows.filter((r) => selectedKeys.has(r.rowKey))
  if (selectedRows.length === 0) return null
  const items = selectedRows.map((r) => ({
    id: r.walletId ?? r.trackedId,
    address: r.address,
    chain: r.chain,
    chainFamily: r.chainFamily,
    label: r.label,
    existingListIds: r.listIds,
  }))
  const res = mode === 'move'
    ? await moveAddressesToNamedList({ listId, items })
    : await assignAddressesToNamedList({ listId, items })
  for (const r of selectedRows) {
    if (listId === WATCHLIST_LIST_ID && !r.isTracked) {
      toggleTrackedAddress({
        address: r.address, chain: r.chain, label: r.label, derivationPath: r.derivationPath,
        sourceWalletId: r.walletId ?? undefined, isInternalBatch: false,
      })
    }
  }
  const destName = getNamedLists().find((l) => l.id === listId)?.name ?? listId
  const verb = mode === 'move' ? 'Moved' : 'Added'
  return { updatedCount: res.updatedCount, message: `${verb} ${res.updatedCount} address(es) to ${destName}` }
}

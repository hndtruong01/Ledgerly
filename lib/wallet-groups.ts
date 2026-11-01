// lib/wallet-groups.ts — Group resolution, Batches Registry + All/Ungrouped summaries, and multi-group comparison metrics
import { isBatchLabelledWallet, parseCanonicalLabel } from '@/lib/batch-registry'
import { hasPositiveBalance, type ChainFamily, type PersistedBalanceSnapshot, type RowBalanceState, type UnifiedWalletRow, type WalletBatchRecord } from '@/types/wallet'

export const WALLET_GROUP_ALL = 'all'
export const WALLET_GROUP_UNGROUPED = 'ungrouped'

const UNGROUPED_BATCH_TAGS = new Set(['manual', 'watch', 'derived', ''])

export interface GroupScopedItem {
  label: string
  batchId?: string | null
  batchTag?: string
}

export interface WalletGroupSummary {
  key: string
  name: string
  batchId: string | null
  kind: 'all' | 'batch' | 'ungrouped'
  chainFamily?: ChainFamily
  walletCount: number
  fundedCount: number
  fundedRatio: number
  totalNativeValue: number
  totalUsdStableValue: number
  minCreatedAt: string | null
  maxCreatedAt: string | null
  rows: UnifiedWalletRow[]
}

export const resolveWalletGroupKey = (
  item: GroupScopedItem,
  batches: readonly WalletBatchRecord[]
): string => {
  const rawBatchId = item.batchId?.trim() ?? ''
  const rawTag = item.batchTag?.trim() ?? ''
  const parsed = parseCanonicalLabel(item.label)

  if (rawBatchId) {
    const byId = batches.find((b) => b.id === rawBatchId || b.name === rawBatchId)
    if (byId) return byId.id
  }
  if (rawTag) {
    const byTag = batches.find((b) => b.name === rawTag || b.id === rawTag)
    if (byTag) return byTag.id
  }
  if (parsed) {
    const byParsed = batches.find((b) => b.id === parsed.batchId || b.name === parsed.prefix)
    if (byParsed) return byParsed.id
    return parsed.batchId
  }
  if (rawBatchId) return rawBatchId
  if (rawTag && !UNGROUPED_BATCH_TAGS.has(rawTag.toLowerCase()) && isBatchLabelledWallet(item.label, rawTag, null)) {
    return rawTag
  }
  return WALLET_GROUP_UNGROUPED
}

export const matchesWalletGroup = (
  item: GroupScopedItem,
  groupFilter: string,
  batches: readonly WalletBatchRecord[] = []
): boolean => {
  const norm = groupFilter.trim()
  if (!norm || norm === WALLET_GROUP_ALL) return true
  const resolvedKey = resolveWalletGroupKey(item, batches)
  if (norm === WALLET_GROUP_UNGROUPED) return resolvedKey === WALLET_GROUP_UNGROUPED
  if (resolvedKey === norm || item.batchId === norm || item.batchTag === norm) return true
  const matchedBatch = batches.find((b) => b.id === norm || b.name === norm)
  if (matchedBatch) {
    return (
      resolvedKey === matchedBatch.id ||
      item.batchId === matchedBatch.id ||
      item.batchTag === matchedBatch.name ||
      item.batchTag === matchedBatch.id
    )
  }
  return false
}

const parseAmount = (val: string | null | undefined): number => {
  if (!val) return 0
  const n = Number.parseFloat(val)
  return Number.isFinite(n) && n > 0 ? n : 0
}

const extractRowAmounts = (
  row: UnifiedWalletRow,
  balances: Record<string, RowBalanceState>
): { funded: boolean; nativeVal: number; stableUsdVal: number } => {
  const live = balances[row.rowKey]
  if (live) {
    const eth = parseAmount(live.eth)
    const usdt = parseAmount(live.usdt)
    const usdc = parseAmount(live.usdc)
    return {
      funded: hasPositiveBalance(live),
      nativeVal: eth,
      stableUsdVal: usdt + usdc,
    }
  }
  const snap: PersistedBalanceSnapshot | null | undefined = row.persistedBalance
  if (snap) {
    const ethStr = typeof snap.eth === 'string' ? snap.eth : snap.eth.formatted
    const usdtStr = typeof snap.usdt === 'string' ? snap.usdt : snap.usdt.formatted
    const usdcStr = typeof snap.usdc === 'string' ? snap.usdc : snap.usdc.formatted
    const eth = parseAmount(ethStr)
    const usdt = parseAmount(usdtStr)
    const usdc = parseAmount(usdcStr)
    return {
      funded: eth > 0 || usdt > 0 || usdc > 0,
      nativeVal: eth,
      stableUsdVal: usdt + usdc,
    }
  }
  return { funded: false, nativeVal: 0, stableUsdVal: 0 }
}

const summarizeRows = (
  key: string,
  name: string,
  batchId: string | null,
  kind: 'all' | 'batch' | 'ungrouped',
  rows: UnifiedWalletRow[],
  balances: Record<string, RowBalanceState>,
  chainFamily?: ChainFamily,
  fallbackCreatedAt?: string
): WalletGroupSummary => {
  let fundedCount = 0
  let totalNativeValue = 0
  let totalUsdStableValue = 0
  let minCreatedAt: string | null = fallbackCreatedAt ?? null
  let maxCreatedAt: string | null = fallbackCreatedAt ?? null

  for (const row of rows) {
    const { funded, nativeVal, stableUsdVal } = extractRowAmounts(row, balances)
    if (funded) fundedCount += 1
    totalNativeValue += nativeVal
    totalUsdStableValue += stableUsdVal
    if (row.createdAt) {
      if (!minCreatedAt || row.createdAt < minCreatedAt) minCreatedAt = row.createdAt
      if (!maxCreatedAt || row.createdAt > maxCreatedAt) maxCreatedAt = row.createdAt
    }
  }

  const walletCount = rows.length
  return {
    key,
    name,
    batchId,
    kind,
    ...(chainFamily ? { chainFamily } : {}),
    walletCount,
    fundedCount,
    fundedRatio: walletCount > 0 ? fundedCount / walletCount : 0,
    totalNativeValue,
    totalUsdStableValue,
    minCreatedAt,
    maxCreatedAt,
    rows,
  }
}

export const buildWalletGroupSummaries = (
  rows: UnifiedWalletRow[],
  batches: readonly WalletBatchRecord[],
  balances: Record<string, RowBalanceState>
): WalletGroupSummary[] => {
  const byKey = new Map<string, { name: string; batchId: string | null; chainFamily?: ChainFamily; createdAt?: string; rows: UnifiedWalletRow[] }>()

  for (const b of batches) {
    byKey.set(b.id, {
      name: b.name || b.id,
      batchId: b.id,
      chainFamily: b.chainFamily,
      createdAt: b.createdAt,
      rows: [],
    })
  }

  const ungroupedRows: UnifiedWalletRow[] = []

  for (const row of rows) {
    const groupKey = resolveWalletGroupKey(row, batches)
    if (groupKey === WALLET_GROUP_UNGROUPED) {
      ungroupedRows.push(row)
      continue
    }
    const existing = byKey.get(groupKey)
    if (existing) {
      existing.rows.push(row)
    } else {
      byKey.set(groupKey, {
        name: row.batchTag && !UNGROUPED_BATCH_TAGS.has(row.batchTag.toLowerCase()) ? row.batchTag : groupKey,
        batchId: row.batchId ?? groupKey,
        chainFamily: row.chainFamily,
        createdAt: row.createdAt,
        rows: [row],
      })
    }
  }

  const allSummary = summarizeRows(WALLET_GROUP_ALL, 'All groups', null, 'all', rows, balances)
  const batchSummaries: WalletGroupSummary[] = Array.from(byKey.entries()).map(([key, entry]) =>
    summarizeRows(key, entry.name, entry.batchId, 'batch', entry.rows, balances, entry.chainFamily, entry.createdAt)
  )
  const ungroupedSummary = summarizeRows(
    WALLET_GROUP_UNGROUPED,
    'Ungrouped',
    null,
    'ungrouped',
    ungroupedRows,
    balances
  )

  return [allSummary, ...batchSummaries, ungroupedSummary]
}

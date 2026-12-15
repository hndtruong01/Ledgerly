// lib/tasks/balance-scope-helpers.ts — Pure helper matching Wallets balance check scopes (Not checked, Stale, Error, Funded, All, Watchlist, Selected) without Sheets calls
import { normalizeChainSlug } from '@/lib/chains/registry'
import { evaluateWalletBalanceState, getBalanceFreshnessHours, resolveRowBalanceForChain, type SheetCheckScopeMode } from '@/lib/sheets/balance-state'
import type { PublicTaskAddressItem } from '@/lib/tasks/task-manager-types'
import type { ChainConfig, RowBalanceState, UnifiedWalletRow } from '@/types/wallet'

export type BalanceScopeSelection = 'watchlist' | 'all-visible' | 'selected' | 'sheet:unchecked' | 'sheet:stale' | 'sheet:errors' | 'sheet:funded' | 'sheet:all'

export const scopeModeFromSelection = (scope: BalanceScopeSelection): SheetCheckScopeMode => {
  if (scope === 'sheet:stale') return 'stale'
  if (scope === 'sheet:errors') return 'errors'
  if (scope === 'sheet:funded') return 'funded'
  if (scope === 'sheet:all') return 'all'
  return 'unchecked'
}

export const selectBalanceScopeRows = (params: {
  scope: BalanceScopeSelection
  scopedRows: readonly UnifiedWalletRow[]
  selectedRows?: readonly UnifiedWalletRow[]
  resolvedBalances: Readonly<Record<string, RowBalanceState>>
  targetChain?: string
  freshHours?: number
  dustUsd?: number
  customChains?: readonly ChainConfig[]
}): UnifiedWalletRow[] => {
  const {
    scope,
    scopedRows,
    selectedRows = [],
    resolvedBalances,
    targetChain,
    freshHours = getBalanceFreshnessHours(),
    dustUsd,
    customChains = [],
  } = params

  if (scope === 'selected') return [...selectedRows]
  if (scope === 'watchlist') return scopedRows.filter((r) => r.isTracked)

  const normTarget = targetChain && targetChain !== 'all' ? normalizeChainSlug(targetChain) : 'all'
  const chainMatching = scopedRows.filter((row) => {
    if (normTarget === 'all') return true
    return normalizeChainSlug(row.chain, row.chainFamily, row.address) === normTarget || (row.chains ?? []).some((c) => normalizeChainSlug(c) === normTarget)
  })
  if (scope === 'all-visible' || scope === 'sheet:all') return chainMatching

  const mode = scopeModeFromSelection(scope)
  return chainMatching.filter((row) => {
    const { chainSlug, balance } = resolveRowBalanceForChain(row, resolvedBalances, normTarget !== 'all' ? normTarget : undefined, freshHours)
    const ev = evaluateWalletBalanceState(balance, chainSlug, { freshHours, dustUsd, customChains })
    if (mode === 'unchecked') return ev.checkState === 'not-checked'
    if (mode === 'stale') return ev.checkState === 'stale'
    if (mode === 'errors') return ev.checkState === 'error'
    if (mode === 'funded') return ev.valueClass === 'funded'
    return true
  })
}

export const rowsToBalanceTaskItems = (params: {
  rows: readonly UnifiedWalletRow[]
  targetChain?: string
  includeTokens?: boolean
  customRpcUrl?: string
}): PublicTaskAddressItem[] => {
  const { rows, targetChain, includeTokens = false, customRpcUrl } = params
  const normTarget = targetChain && targetChain !== 'all' ? normalizeChainSlug(targetChain) : undefined
  const cleanRpc = customRpcUrl?.trim() || undefined
  return rows.map((row) => {
    const effectiveChain = normTarget ? normalizeChainSlug(normTarget, row.chainFamily, row.address) : row.chain
    const targetId = row.walletId ?? row.trackedId ?? undefined
    return {
      address: row.address,
      chain: effectiveChain,
      ...(targetId ? { id: targetId } : {}),
      label: row.label,
      chainFamily: row.chainFamily,
      ...(row.storageOrigin ? { storageOrigin: row.storageOrigin } : {}),
      includeTokens: row.chainFamily === 'evm' && includeTokens,
      ...(cleanRpc ? { customRpcUrl: cleanRpc } : {}),
    }
  })
}

export const formatBalanceScopeLabel = (scope: BalanceScopeSelection, count: number): string => {
  switch (scope) {
    case 'sheet:unchecked': return `Not checked balances (${count})`
    case 'sheet:stale': return `Stale balances (${count})`
    case 'sheet:errors': return `Error balances (${count})`
    case 'sheet:funded': return `Funded balances (${count})`
    case 'sheet:all': return `All balances (${count})`
    case 'watchlist': return `Watchlist balances (${count})`
    case 'all-visible': return `Visible balances (${count})`
    case 'selected': return `Selected balances (${count})`
  }
}

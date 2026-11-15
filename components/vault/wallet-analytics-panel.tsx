// components/vault/wallet-analytics-panel.tsx — Wallet Address & Character Analytics panel scoped by Group View, Cohort Scope, and Chain Family
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { BarChart3, X } from 'lucide-react'
import { WalletAnalyticsBreakdownTable } from '@/components/vault/wallet-analytics-breakdown-table'
import { WalletAnalyticsFilterBar } from '@/components/vault/wallet-analytics-filter-bar'
import { WalletAnalyticsHeatmapCard } from '@/components/vault/wallet-analytics-heatmap-card'
import { WalletAnalyticsSummaryCards } from '@/components/vault/wallet-analytics-summary-cards'
import { WalletAnalyticsTraitInsights } from '@/components/vault/wallet-analytics-trait-insights'
import { WalletAnalyticsTraitsCard } from '@/components/vault/wallet-analytics-traits-card'
import { buildUnifiedRows, persistedSnapshotToRowBalance, type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { WalletDetailDrawer } from '@/components/vault/wallet-detail-drawer'
import { getCachedWalletBalance } from '@/lib/rpc'
import { readAddressBookEntries } from '@/lib/address-book'
import { subscribeNamedLists } from '@/lib/named-lists'
import {
  analyzeWalletCohort, type AnalyzableWalletInput, type AnalyticsChainFilter,
  type AnalyticsScopeMode, type TokenCohortStat, type TraitKind,
} from '@/lib/wallet-analytics'
import { buildWalletGroupSummaries, matchesWalletGroup, WALLET_GROUP_ALL } from '@/lib/wallet-groups'
import { classifyWalletOwnership } from '@/lib/wallet-ownership-tabs'
import { getSharedWatchlistTrackedCount } from '@/lib/watchlist-bulk'
import { selectBatches, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export interface WalletAnalyticsPanelProps {
  externalGroupFilter?: string
  onGroupFilterChange?: (groupKey: string) => void
}

export const WalletAnalyticsPanel = ({
  externalGroupFilter = WALLET_GROUP_ALL,
  onGroupFilterChange,
}: WalletAnalyticsPanelProps = {}): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const batches = useWalletStore(selectBatches)
  const toggleTrackedAddress = useWalletStore((s) => s.toggleTrackedAddress)

  const [scopeMode, setScopeMode] = useState<AnalyticsScopeMode>(() =>
    externalGroupFilter && externalGroupFilter !== WALLET_GROUP_ALL ? 'batch' : 'mine'
  )
  const [listsTick, setListsTick] = useState<number>(0)
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>(() => externalGroupFilter || WALLET_GROUP_ALL)
  const [chainFilter, setChainFilter] = useState<AnalyticsChainFilter>('all')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [activeTokenStat, setActiveTokenStat] = useState<TokenCohortStat | null>(null)
  const [activeTraitKind, setActiveTraitKind] = useState<TraitKind | null>(null)
  const [activePositionalSlot, setActivePositionalSlot] = useState<{ pos: number; char: string } | null>(null)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [detailRow, setDetailRow] = useState<UnifiedWalletRow | null>(null)
  const [resolvedBalances, setResolvedBalances] = useState<Record<string, RowBalanceState>>({})

  useEffect(() => subscribeNamedLists(() => setListsTick((t) => t + 1)), [])

  useEffect(() => {
    if (externalGroupFilter && externalGroupFilter !== selectedBatchFilter) {
      setSelectedBatchFilter(externalGroupFilter)
      if (externalGroupFilter !== WALLET_GROUP_ALL) setScopeMode('batch')
    }
  }, [externalGroupFilter, selectedBatchFilter])

  const allRows = useMemo(() => buildUnifiedRows(wallets, trackedAddresses), [wallets, trackedAddresses])
  const rowByIdMap = useMemo(() => new Map(allRows.map((r) => [r.walletId ?? r.trackedId ?? r.rowKey, r])), [allRows])
  const addressBookSet = useMemo(() => { void listsTick; return new Set(readAddressBookEntries().map((e) => e.address.trim().toLowerCase())) }, [listsTick])
  const ownershipById = useMemo(() => {
    void listsTick
    const map = new Map<string, 'mine' | 'run-results'>()
    for (const r of allRows) {
      const id = r.walletId ?? r.trackedId ?? r.rowKey
      map.set(id, classifyWalletOwnership(r, addressBookSet))
    }
    return map
  }, [allRows, addressBookSet, listsTick])
  const groupSummaries = useMemo(() => buildWalletGroupSummaries(allRows, batches, resolvedBalances), [allRows, batches, resolvedBalances])
  const activeGroupSummary = useMemo(() => groupSummaries.find((g) => g.key === (scopeMode === 'batch' ? selectedBatchFilter : scopeMode)) ?? null, [groupSummaries, scopeMode, selectedBatchFilter])

  useEffect(() => {
    const next: Record<string, RowBalanceState> = {}
    for (const r of allRows) {
      const cached = getCachedWalletBalance(r.chain, r.address)
      if (cached) {
        next[`${r.chain}:${r.address.toLowerCase()}`] = {
          eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK',
          errorTooltip: cached.entry.endpointUsed ?? 'Cached', updatedAt: cached.entry.updatedAt,
          isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
        }
      } else if (r.persistedBalance) {
        next[`${r.chain}:${r.address.toLowerCase()}`] = persistedSnapshotToRowBalance(r.persistedBalance, r.chain)
      }
    }
    setResolvedBalances(next)
  }, [allRows])

  const explicitlyTrackedCount = useMemo(
    () => getSharedWatchlistTrackedCount(trackedAddresses),
    [trackedAddresses],
  )

  const allInputs = useMemo<AnalyzableWalletInput[]>(() => [
    ...wallets.map((w): AnalyzableWalletInput => ({ id: w.id, label: w.label, address: w.address, chain: w.chain, chainFamily: w.chainFamily, source: 'vault', createdAt: w.createdAt, batchId: w.batchId, batchTag: w.batchTag, tags: w.tags, balance: w.balance, balances: w.balances })),
    ...trackedAddresses.map((t): AnalyzableWalletInput => ({ id: t.id, label: t.label, address: t.address, chain: t.chain, chainFamily: t.chainFamily ?? 'evm', source: 'watchlist', createdAt: t.createdAt, tags: t.tags, balance: t.balance, balances: t.balances })),
  ], [wallets, trackedAddresses])

  const mineInputsCount = useMemo(() => allInputs.filter((w) => (ownershipById.get(w.id) ?? 'mine') === 'mine').length, [allInputs, ownershipById])
  const runResultsInputsCount = useMemo(() => allInputs.filter((w) => ownershipById.get(w.id) === 'run-results').length, [allInputs, ownershipById])

  const scopedInputs = useMemo<AnalyzableWalletInput[]>(() => {
    let pool = allInputs
    if (scopeMode === 'mine') pool = pool.filter((w) => (ownershipById.get(w.id) ?? 'mine') === 'mine')
    else if (scopeMode === 'run-results') pool = pool.filter((w) => ownershipById.get(w.id) === 'run-results')
    else if (scopeMode === 'vault') pool = pool.filter((w) => w.source === 'vault')
    else if (scopeMode === 'watchlist') pool = pool.filter((w) => w.source === 'watchlist')
    else if (scopeMode === 'selected') {
      const set = new Set(selectedIds)
      pool = pool.filter((w) => set.has(w.id))
    } else if (scopeMode === 'batch' && selectedBatchFilter && selectedBatchFilter !== WALLET_GROUP_ALL) {
      pool = pool.filter((w) => matchesWalletGroup({ label: w.label, batchId: w.batchId, batchTag: w.batchTag ?? (w.source === 'watchlist' ? 'Watch' : 'Manual') }, selectedBatchFilter, batches))
    }
    if (chainFilter === 'evm') pool = pool.filter((w) => w.chainFamily === 'evm')
    else if (chainFilter === 'non-evm') pool = pool.filter((w) => w.chainFamily !== 'evm')
    return pool
  }, [allInputs, scopeMode, ownershipById, selectedBatchFilter, selectedIds, chainFilter, batches])

  const report = useMemo(() => analyzeWalletCohort(scopedInputs), [scopedInputs])

  if (allInputs.length === 0) {
    return (
      <div className="p-10 rounded-lg border border-slate-800 bg-slate-900/50 text-center space-y-2">
        <BarChart3 className="w-7 h-7 text-sky-400 mx-auto" />
        <h2 className="text-sm font-semibold text-slate-100">No Wallets or Tracked Addresses Yet</h2>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Create or import wallets, or add watch addresses to unlock cohort character intersections, 1-of-1 pattern discovery, and analytics.
        </p>
      </div>
    )
  }

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-hidden space-y-4">
      <WalletDetailDrawer
        row={detailRow} balancesMap={resolvedBalances} scopedProfiles={report.profiles}
        onSelectWalletById={(wId) => { const found = rowByIdMap.get(wId); if (found) setDetailRow(found) }}
        onClose={() => setDetailRow(null)}
        onToggleTrack={(r) => toggleTrackedAddress({ address: r.address, chain: r.chain, label: r.label, derivationPath: r.derivationPath, sourceWalletId: r.walletId ?? undefined, isInternalBatch: false, isVaultRecovery: r.isVaultRecovery })}
      />

      <WalletAnalyticsFilterBar
        scopeMode={scopeMode} onScopeModeChange={setScopeMode}
        selectedBatchFilter={selectedBatchFilter} onBatchFilterChange={setSelectedBatchFilter}
        chainFilter={chainFilter} onChainFilterChange={setChainFilter}
        mineCount={mineInputsCount} runResultsCount={runResultsInputsCount}
        allInputsCount={allInputs.length} vaultCount={wallets.length}
        watchlistCount={explicitlyTrackedCount} selectedCount={selectedIds.length}
        allRowsCount={allRows.length} groupSummaries={groupSummaries}
        externalGroupFilter={externalGroupFilter} onGroupFilterChange={onGroupFilterChange}
      />

      <WalletAnalyticsSummaryCards report={report} groupSummary={activeGroupSummary} />

      {(activeTokenStat || activeTraitKind || activePositionalSlot) && (
        <div className="px-3.5 py-2.5 rounded-lg border border-sky-500/40 bg-sky-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-sky-300">Active Highlight &amp; Filter:</span>
            {activeTokenStat && <span className="px-2 py-0.5 rounded font-mono bg-sky-500/20 text-sky-200 border border-sky-500/40">Token &apos;{activeTokenStat.displayLabel}&apos;</span>}
            {activeTraitKind && <span className="px-2 py-0.5 rounded font-mono bg-amber-500/20 text-amber-200 border border-amber-500/40">Trait: {activeTraitKind}</span>}
            {activePositionalSlot && <span className="px-2 py-0.5 rounded font-mono bg-emerald-500/20 text-emerald-200 border border-emerald-500/40">Slot pos[{activePositionalSlot.pos}] = &apos;{activePositionalSlot.char.toUpperCase()}&apos;</span>}
          </div>
          <button type="button" onClick={() => { setActiveTokenStat(null); setActiveTraitKind(null); setActivePositionalSlot(null); setSearchQuery('') }} className="inline-flex items-center gap-1 text-slate-300 hover:text-white font-mono cursor-pointer">
            <X className="w-3.5 h-3.5" /><span>Reset Filter</span>
          </button>
        </div>
      )}

      <WalletAnalyticsTraitInsights scopedInputs={scopedInputs} selectedTraitKind={activeTraitKind} onSelectTraitKind={setActiveTraitKind} />
      <WalletAnalyticsTraitsCard report={report} selectedTraitKind={activeTraitKind} onSelectTraitKind={setActiveTraitKind} />
      <WalletAnalyticsHeatmapCard report={report} selectedPositionalSlot={activePositionalSlot} onSelectPositionalSlot={setActivePositionalSlot} onSelectSingleChar={(ch) => setSearchQuery(ch)} />
      <WalletAnalyticsBreakdownTable
        profiles={report.profiles} selectedIds={selectedIds} resolvedBalances={resolvedBalances}
        onToggleSelectId={(id) => setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))}
        onSelectManyIds={setSelectedIds} onScopeToSelected={() => setScopeMode('selected')}
        activeTokenStat={activeTokenStat} activeTraitKind={activeTraitKind}
        activePositionalSlot={activePositionalSlot} searchQuery={searchQuery} onSearchQueryChange={setSearchQuery}
        onSelectWallet={(p) => { const found = rowByIdMap.get(p.id); if (found) setDetailRow(found) }}
      />
    </div>
  )
}

export default WalletAnalyticsPanel

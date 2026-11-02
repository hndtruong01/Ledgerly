// components/vault/wallet-analytics-panel.tsx — Wallet Address & Character Analytics panel scoped by Group View, Cohort Scope, and Chain Family
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { BarChart3, Filter, X } from 'lucide-react'
import { WalletAnalyticsBreakdownTable } from '@/components/vault/wallet-analytics-breakdown-table'
import { WalletAnalyticsHeatmapCard } from '@/components/vault/wallet-analytics-heatmap-card'
import { WalletAnalyticsIntersectionCard } from '@/components/vault/wallet-analytics-intersection-card'
import { WalletAnalyticsSummaryCards } from '@/components/vault/wallet-analytics-summary-cards'
import { WalletAnalyticsTraitsCard } from '@/components/vault/wallet-analytics-traits-card'
import { buildUnifiedRows, persistedSnapshotToRowBalance, type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { WalletDetailDrawer } from '@/components/vault/wallet-detail-drawer'
import { getCachedWalletBalance } from '@/lib/rpc'
import {
  analyzeWalletCohort, type AnalyzableWalletInput, type AnalyticsChainFilter,
  type AnalyticsScopeMode, type TokenCohortStat, type TraitKind,
} from '@/lib/wallet-analytics'
import { buildWalletGroupSummaries, matchesWalletGroup, WALLET_GROUP_ALL, WALLET_GROUP_UNGROUPED } from '@/lib/wallet-groups'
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
    externalGroupFilter && externalGroupFilter !== WALLET_GROUP_ALL ? 'batch' : 'all'
  )
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>(() => externalGroupFilter || WALLET_GROUP_ALL)
  const [chainFilter, setChainFilter] = useState<AnalyticsChainFilter>('all')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [activeTokenStat, setActiveTokenStat] = useState<TokenCohortStat | null>(null)
  const [activeTraitKind, setActiveTraitKind] = useState<TraitKind | null>(null)
  const [activePositionalSlot, setActivePositionalSlot] = useState<{ pos: number; char: string } | null>(null)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [detailRow, setDetailRow] = useState<UnifiedWalletRow | null>(null)

  useEffect(() => {
    setSelectedBatchFilter(externalGroupFilter || WALLET_GROUP_ALL)
    if (externalGroupFilter && externalGroupFilter !== WALLET_GROUP_ALL) setScopeMode('batch')
    else if (scopeMode === 'batch') setScopeMode('all')
  }, [externalGroupFilter, scopeMode])

  const allRows = useMemo(() => buildUnifiedRows(wallets, trackedAddresses), [wallets, trackedAddresses])
  const rowByIdMap = useMemo(() => {
    const map = new Map<string, UnifiedWalletRow>()
    for (const r of allRows) {
      if (r.walletId) map.set(r.walletId, r)
      if (r.trackedId) map.set(r.trackedId, r)
    }
    return map
  }, [allRows])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = {}
    for (const r of allRows) {
      const cached = getCachedWalletBalance(r.chain, r.address)
      if (cached) {
        next[r.rowKey] = {
          eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc,
          status: 'OK', errorTooltip: cached.entry.endpointUsed ?? null,
          updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh,
          endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
        }
      } else if (r.persistedBalance) {
        next[r.rowKey] = persistedSnapshotToRowBalance(r.persistedBalance, r.chain)
      }
    }
    return next
  }, [allRows])

  const groupSummaries = useMemo(() => buildWalletGroupSummaries(allRows, batches, resolvedBalances), [allRows, batches, resolvedBalances])
  const activeGroupKey = scopeMode === 'batch' ? selectedBatchFilter : externalGroupFilter
  const activeGroupSummary = useMemo(
    () => groupSummaries.find((g) => g.key === activeGroupKey || g.name === activeGroupKey) ?? groupSummaries[0] ?? null,
    [groupSummaries, activeGroupKey]
  )

  const explicitlyTrackedCount = useMemo(() => trackedAddresses.filter((t) => t.tracked).length, [trackedAddresses])

  const allInputs = useMemo<AnalyzableWalletInput[]>(() => [
    ...wallets.map((w): AnalyzableWalletInput => ({
      id: w.id, label: w.label, address: w.address, chain: w.chain, chainFamily: w.chainFamily,
      source: 'vault', batchId: w.batchId, batchTag: w.batchTag, tags: w.tags,
    })),
    ...trackedAddresses.map((t): AnalyzableWalletInput => ({
      id: t.id, label: t.label, address: t.address, chain: t.chain,
      chainFamily: t.chainFamily ?? 'evm', source: 'watchlist', tags: t.tags,
    })),
  ], [wallets, trackedAddresses])

  const trackedIdSet = useMemo(() => new Set(trackedAddresses.filter((t) => t.tracked).map((t) => t.id)), [trackedAddresses])

  const scopedInputs = useMemo<AnalyzableWalletInput[]>(() => {
    const selectedSet = new Set(selectedIds)
    const effectiveGroup = scopeMode === 'batch' ? selectedBatchFilter : externalGroupFilter
    return allInputs.filter((item) => {
      if (effectiveGroup && effectiveGroup !== WALLET_GROUP_ALL && !matchesWalletGroup(item, effectiveGroup, batches)) return false
      if (scopeMode === 'vault' && item.source !== 'vault') return false
      if (scopeMode === 'watchlist' && (item.source !== 'watchlist' || !trackedIdSet.has(item.id))) return false
      if (scopeMode === 'selected' && selectedSet.size > 0 && !selectedSet.has(item.id)) return false
      if (chainFilter === 'evm' && item.chainFamily !== 'evm') return false
      if (chainFilter === 'non-evm' && item.chainFamily === 'evm') return false
      return true
    })
  }, [allInputs, scopeMode, selectedBatchFilter, externalGroupFilter, batches, chainFilter, selectedIds, trackedIdSet])

  const report = useMemo(() => analyzeWalletCohort(scopedInputs), [scopedInputs])

  if (allInputs.length === 0) {
    return (
      <div className="p-10 rounded-lg border border-slate-800 bg-slate-900/50 text-center space-y-2">
        <BarChart3 className="w-7 h-7 text-sky-400 mx-auto" />
        <h2 className="text-sm font-semibold text-slate-100">No Wallets or Tracked Addresses Yet</h2>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Create or import wallets, or add watch addresses to unlock cohort character intersections, 1-of-1 pattern discovery, special numbers, and 40-slot hex heatmaps.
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
        onToggleTrack={(r) => toggleTrackedAddress({ address: r.address, chain: r.chain, label: r.label, derivationPath: r.derivationPath })}
      />
      <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5 mr-1">
            <Filter className="w-3.5 h-3.5 text-sky-400" /><span>Cohort Scope:</span>
          </span>
          {([
            { id: 'all', label: `All (${allInputs.length})` },
            { id: 'vault', label: `My Vault (${wallets.length})` },
            { id: 'watchlist', label: `Watchlist (${explicitlyTrackedCount})` },
            { id: 'batch', label: 'By Group / Batch' },
            { id: 'selected', label: `Selected (${selectedIds.length})` },
          ] as const).map((tab) => (
            <button
              key={tab.id} type="button"
              onClick={() => {
                setScopeMode(tab.id)
                if (tab.id === 'all' && externalGroupFilter !== WALLET_GROUP_ALL) {
                  setSelectedBatchFilter(WALLET_GROUP_ALL)
                  onGroupFilterChange?.(WALLET_GROUP_ALL)
                }
              }}
              className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                scopeMode === tab.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'bg-slate-950/70 text-slate-300 border border-slate-800 hover:border-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
          {scopeMode === 'batch' && (
            <select
              value={selectedBatchFilter} onChange={(e) => { setSelectedBatchFilter(e.target.value); onGroupFilterChange?.(e.target.value) }}
              aria-label="Select group or batch for analytics"
              className="px-2.5 py-1 rounded text-xs font-mono bg-slate-950 border border-slate-700 text-slate-100"
            >
              <option value={WALLET_GROUP_ALL}>All groups ({allRows.length})</option>
              {groupSummaries.filter((g) => g.kind === 'batch').map((g) => (
                <option key={g.key} value={g.key}>{g.name} ({g.walletCount} · {g.fundedCount} funded)</option>
              ))}
              <option value={WALLET_GROUP_UNGROUPED}>
                Ungrouped ({groupSummaries.find((g) => g.key === WALLET_GROUP_UNGROUPED)?.walletCount ?? 0})
              </option>
            </select>
          )}
        </div>
        <div className="inline-flex rounded-md border border-slate-800 bg-slate-950/80 p-0.5">
          {([
            { id: 'all', label: 'All Chains' },
            { id: 'evm', label: 'EVM 40-Hex' },
            { id: 'non-evm', label: 'Non-EVM' },
          ] as const).map((cf) => (
            <button
              key={cf.id} type="button" onClick={() => setChainFilter(cf.id)}
              className={`px-2.5 py-1 text-[11px] font-mono rounded cursor-pointer ${
                chainFilter === cf.id ? 'bg-slate-800 text-sky-300 font-semibold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {cf.label}
            </button>
          ))}
        </div>
      </div>

      <WalletAnalyticsSummaryCards report={report} groupSummary={activeGroupSummary} />

      {(activeTokenStat || activeTraitKind || activePositionalSlot) && (
        <div className="px-3.5 py-2.5 rounded-lg border border-sky-500/40 bg-sky-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-sky-300">Active Highlight &amp; Filter:</span>
            {activeTokenStat && <span className="px-2 py-0.5 rounded font-mono bg-sky-500/20 text-sky-200 border border-sky-500/40">Token &apos;{activeTokenStat.displayLabel}&apos; ({activeTokenStat.walletCount} wallets)</span>}
            {activeTraitKind && <span className="px-2 py-0.5 rounded font-mono bg-amber-500/20 text-amber-200 border border-amber-500/40">Trait: {activeTraitKind}</span>}
            {activePositionalSlot && <span className="px-2 py-0.5 rounded font-mono bg-emerald-500/20 text-emerald-200 border border-emerald-500/40">Slot pos[{activePositionalSlot.pos}] = &apos;{activePositionalSlot.char.toUpperCase()}&apos;</span>}
          </div>
          <button type="button" onClick={() => { setActiveTokenStat(null); setActiveTraitKind(null); setActivePositionalSlot(null); setSearchQuery('') }} className="inline-flex items-center gap-1 text-slate-300 hover:text-white font-mono cursor-pointer">
            <X className="w-3.5 h-3.5" /><span>Reset Filter</span>
          </button>
        </div>
      )}

      <WalletAnalyticsIntersectionCard report={report} selectedTokenKey={activeTokenStat?.token ?? null} onSelectToken={setActiveTokenStat} />
      <WalletAnalyticsTraitsCard report={report} selectedTraitKind={activeTraitKind} onSelectTraitKind={setActiveTraitKind} />
      <WalletAnalyticsHeatmapCard report={report} selectedPositionalSlot={activePositionalSlot} onSelectPositionalSlot={setActivePositionalSlot} onSelectSingleChar={(ch) => setSearchQuery(ch)} />
      <WalletAnalyticsBreakdownTable
        profiles={report.profiles} selectedIds={selectedIds}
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

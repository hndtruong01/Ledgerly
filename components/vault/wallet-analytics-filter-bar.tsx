// components/vault/wallet-analytics-filter-bar.tsx — Filter and scope bar for wallet analytics defaulting to Mine
'use client'

import React from 'react'
import { Filter } from 'lucide-react'
import type { AnalyticsChainFilter, AnalyticsScopeMode } from '@/lib/wallet-analytics'
import { WALLET_GROUP_ALL, WALLET_GROUP_UNGROUPED, type WalletGroupSummary } from '@/lib/wallet-groups'

export interface WalletAnalyticsFilterBarProps {
  scopeMode: AnalyticsScopeMode
  onScopeModeChange: (mode: AnalyticsScopeMode) => void
  selectedBatchFilter: string
  onBatchFilterChange: (filter: string) => void
  chainFilter: AnalyticsChainFilter
  onChainFilterChange: (filter: AnalyticsChainFilter) => void
  mineCount: number
  runResultsCount: number
  allInputsCount: number
  vaultCount: number
  watchlistCount: number
  selectedCount: number
  allRowsCount: number
  groupSummaries: WalletGroupSummary[]
  externalGroupFilter?: string
  onGroupFilterChange?: (groupKey: string) => void
}

const CHAIN_FILTERS: ReadonlyArray<{ id: AnalyticsChainFilter; label: string }> = [
  { id: 'all', label: 'All Chains' },
  { id: 'evm', label: 'EVM 40-Hex' },
  { id: 'non-evm', label: 'Non-EVM' },
]

export const WalletAnalyticsFilterBar = ({
  scopeMode,
  onScopeModeChange,
  selectedBatchFilter,
  onBatchFilterChange,
  chainFilter,
  onChainFilterChange,
  mineCount,
  runResultsCount,
  allInputsCount,
  vaultCount,
  watchlistCount,
  selectedCount,
  allRowsCount,
  groupSummaries,
  externalGroupFilter = WALLET_GROUP_ALL,
  onGroupFilterChange,
}: WalletAnalyticsFilterBarProps): React.ReactElement => {
  const scopeTabs: ReadonlyArray<{ id: AnalyticsScopeMode; label: string }> = [
    { id: 'mine', label: `Mine (${mineCount})` },
    { id: 'run-results', label: `Run results (${runResultsCount})` },
    { id: 'all', label: `All (${allInputsCount})` },
    { id: 'vault', label: `My Vault (${vaultCount})` },
    { id: 'watchlist', label: `Watchlist (${watchlistCount})` },
    { id: 'batch', label: 'By Group / Batch' },
    { id: 'selected', label: `Selected (${selectedCount})` },
  ]

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-800 bg-slate-900/60">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5 mr-1">
          <Filter className="w-3.5 h-3.5 text-sky-400" />
          <span>Cohort Scope:</span>
        </span>
        {scopeTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              onScopeModeChange(tab.id)
              if ((tab.id === 'mine' || tab.id === 'all') && externalGroupFilter !== WALLET_GROUP_ALL) {
                onBatchFilterChange(WALLET_GROUP_ALL)
                onGroupFilterChange?.(WALLET_GROUP_ALL)
              }
            }}
            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              scopeMode === tab.id
                ? 'bg-sky-400 text-slate-950 font-semibold'
                : 'bg-slate-950/70 text-slate-300 border border-slate-800 hover:border-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
        {scopeMode === 'batch' && (
          <select
            value={selectedBatchFilter}
            onChange={(e) => {
              onBatchFilterChange(e.target.value)
              onGroupFilterChange?.(e.target.value)
            }}
            aria-label="Select group or batch for analytics"
            className="px-2.5 py-1 rounded text-base sm:text-xs font-mono bg-slate-950 border border-slate-700 text-slate-100"
          >
            <option value={WALLET_GROUP_ALL}>All groups ({allRowsCount})</option>
            {groupSummaries
              .filter((g) => g.kind === 'batch')
              .map((g) => (
                <option key={g.key} value={g.key}>
                  {g.name} ({g.walletCount} · {g.fundedCount} funded)
                </option>
              ))}
            <option value={WALLET_GROUP_UNGROUPED}>
              Ungrouped ({groupSummaries.find((g) => g.key === WALLET_GROUP_UNGROUPED)?.walletCount ?? 0})
            </option>
          </select>
        )}
      </div>

      <div className="inline-flex rounded-md border border-slate-800 bg-slate-950/80 p-0.5">
        {CHAIN_FILTERS.map((cf) => (
          <button
            key={cf.id}
            type="button"
            onClick={() => onChainFilterChange(cf.id)}
            className={`px-2.5 py-1 text-[11px] font-mono rounded cursor-pointer ${
              chainFilter === cf.id
                ? 'bg-slate-800 text-sky-300 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {cf.label}
          </button>
        ))}
      </div>
    </div>
  )
}

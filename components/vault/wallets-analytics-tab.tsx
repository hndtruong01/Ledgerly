// components/vault/wallets-analytics-tab.tsx — Main Wallet Address & Character Analytics tab with cohort scoping, KPI strip, and interactive drilldown
'use client'

import React, { useMemo, useState } from 'react'
import { BarChart3, CheckCircle2, Filter, Layers, Sparkles, X } from 'lucide-react'
import { WalletAnalyticsBreakdownTable } from '@/components/vault/wallet-analytics-breakdown-table'
import { WalletAnalyticsHeatmapCard } from '@/components/vault/wallet-analytics-heatmap-card'
import { WalletAnalyticsIntersectionCard } from '@/components/vault/wallet-analytics-intersection-card'
import { WalletAnalyticsTraitsCard } from '@/components/vault/wallet-analytics-traits-card'
import {
  analyzeWalletCohort,
  type AnalyzableWalletInput,
  type AnalyticsChainFilter,
  type AnalyticsScopeMode,
  type TokenCohortStat,
  type TraitKind,
} from '@/lib/wallet-analytics'
import { selectBatches, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export const WalletsAnalyticsTab = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const batches = useWalletStore(selectBatches)

  const [scopeMode, setScopeMode] = useState<AnalyticsScopeMode>('all')
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('all')
  const [chainFilter, setChainFilter] = useState<AnalyticsChainFilter>('all')
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const [activeTokenStat, setActiveTokenStat] = useState<TokenCohortStat | null>(null)
  const [activeTraitKind, setActiveTraitKind] = useState<TraitKind | null>(null)
  const [activePositionalSlot, setActivePositionalSlot] = useState<{ pos: number; char: string } | null>(null)
  const [searchQuery, setSearchQuery] = useState<string>('')

  const allInputs = useMemo<AnalyzableWalletInput[]>(() => {
    const vaultItems: AnalyzableWalletInput[] = wallets.map((w) => ({
      id: w.id,
      label: w.label,
      address: w.address,
      chain: w.chain,
      chainFamily: w.chainFamily,
      source: 'vault',
      batchId: w.batchId,
      batchTag: w.batchTag,
      tags: w.tags,
    }))
    const watchItems: AnalyzableWalletInput[] = trackedAddresses.map((t) => ({
      id: t.id,
      label: t.label,
      address: t.address,
      chain: t.chain,
      chainFamily: t.chainFamily ?? 'evm',
      source: 'watchlist',
      tags: t.tags,
    }))
    return [...vaultItems, ...watchItems]
  }, [wallets, trackedAddresses])

  const scopedInputs = useMemo<AnalyzableWalletInput[]>(() => {
    const selectedSet = new Set(selectedIds)
    return allInputs.filter((item) => {
      if (scopeMode === 'vault' && item.source !== 'vault') return false
      if (scopeMode === 'watchlist' && item.source !== 'watchlist') return false
      if (scopeMode === 'batch') {
        if (selectedBatchFilter !== 'all' && item.batchId !== selectedBatchFilter && item.batchTag !== selectedBatchFilter) {
          return false
        }
      }
      if (scopeMode === 'selected' && selectedSet.size > 0 && !selectedSet.has(item.id)) return false
      if (chainFilter === 'evm' && item.chainFamily !== 'evm') return false
      if (chainFilter === 'non-evm' && item.chainFamily === 'evm') return false
      return true
    })
  }, [allInputs, scopeMode, selectedBatchFilter, chainFilter, selectedIds])

  const report = useMemo(() => analyzeWalletCohort(scopedInputs), [scopedInputs])

  const totalSharedCount =
    report.sharedByAllByLength[1].length +
    report.sharedByAllByLength[2].length +
    report.sharedByAllByLength[3].length +
    report.sharedByAllByLength[4].length
  const totalUniqueOneOfOneCount =
    report.onlyOneHasByLength[1].length +
    report.onlyOneHasByLength[2].length +
    report.onlyOneHasByLength[3].length

  const clearDrilldownFilters = (): void => {
    setActiveTokenStat(null)
    setActiveTraitKind(null)
    setActivePositionalSlot(null)
    setSearchQuery('')
  }

  const handleToggleSelectId = (id: string): void => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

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
    <div className="space-y-4">
      {/* Scope & Cohort Filter Bar */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5 mr-1">
            <Filter className="w-3.5 h-3.5 text-sky-400" />
            <span>Cohort Scope:</span>
          </span>
          {(
            [
              { id: 'all', label: `All (${allInputs.length})` },
              { id: 'vault', label: `My Vault (${wallets.length})` },
              { id: 'watchlist', label: `Watchlist (${trackedAddresses.length})` },
              { id: 'batch', label: 'By Batch' },
              { id: 'selected', label: `Selected (${selectedIds.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScopeMode(tab.id)}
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
              onChange={(e) => setSelectedBatchFilter(e.target.value)}
              aria-label="Select batch for analytics"
              className="px-2.5 py-1 rounded text-xs font-mono bg-slate-950 border border-slate-700 text-slate-100"
            >
              <option value="all">All Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.name}>
                  {b.name} ({b.count})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="inline-flex rounded-md border border-slate-800 bg-slate-950/80 p-0.5">
          {(
            [
              { id: 'all', label: 'All Chains' },
              { id: 'evm', label: 'EVM 40-Hex' },
              { id: 'non-evm', label: 'Non-EVM' },
            ] as const
          ).map((cf) => (
            <button
              key={cf.id}
              type="button"
              onClick={() => setChainFilter(cf.id)}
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

      {/* 4-Metric KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
          <div className="text-[11px] font-medium text-slate-400">Scoped Cohort Size</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-xl font-bold font-mono tabular-nums text-slate-100">
              {report.scopedCount}
            </span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {report.evmCount} EVM · {report.nonEvmCount} Other
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono">
            Avg {Math.round(report.meanDigitRatio * 100)}% digits · {Math.round((1 - report.meanDigitRatio) * 100)}% letters
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
          <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Shared by ALL (100% Have)</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-xl font-bold font-mono tabular-nums text-emerald-300">
              {totalSharedCount}
            </span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {report.sharedByAllByLength[1].length} 1-ch · {report.sharedByAllByLength[2].length} 2-ch
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono truncate">
            {report.positionalSharedByAll.length > 0
              ? `${report.positionalSharedByAll.length} exact positional locks`
              : `${report.missingFromAllHexChars.length} hex chars absent from all`}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
          <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Only 1 Wallet Has (1-of-1)</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-xl font-bold font-mono tabular-nums text-amber-300">
              {totalUniqueOneOfOneCount}
            </span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {report.onlyOneHasByLength[2].length} 2-ch · {report.onlyOneHasByLength[3].length} 3-ch
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono">
            {report.positionalOnlyOneHas.length} unique 1-of-1 slot positions
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
          <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-sky-400" />
            <span>Entropy &amp; Top Special Wallet</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-xl font-bold font-mono tabular-nums text-sky-300">
              {report.meanEntropy.toFixed(2)} <span className="text-xs font-normal text-slate-400">bits</span>
            </span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {report.totalCalldataZeroBytes} zero-bytes
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-300 truncate">
            {report.topSpecialWallet
              ? `Top: ${report.topSpecialWallet.label} (${report.topSpecialWallet.specialnessScore}/100)`
              : 'No wallets in scope'}
          </div>
        </div>
      </div>

      {/* Active Drilldown Filter Banner */}
      {(activeTokenStat || activeTraitKind || activePositionalSlot) && (
        <div className="px-3.5 py-2.5 rounded-lg border border-sky-500/40 bg-sky-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-sky-300">Active Highlight &amp; Filter:</span>
            {activeTokenStat && (
              <span className="px-2 py-0.5 rounded font-mono bg-sky-500/20 text-sky-200 border border-sky-500/40">
                Token &apos;{activeTokenStat.displayLabel}&apos; ({activeTokenStat.walletCount} wallets)
              </span>
            )}
            {activeTraitKind && (
              <span className="px-2 py-0.5 rounded font-mono bg-amber-500/20 text-amber-200 border border-amber-500/40">
                Trait: {activeTraitKind}
              </span>
            )}
            {activePositionalSlot && (
              <span className="px-2 py-0.5 rounded font-mono bg-emerald-500/20 text-emerald-200 border border-emerald-500/40">
                Slot pos[{activePositionalSlot.pos}] = &apos;{activePositionalSlot.char.toUpperCase()}&apos;
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={clearDrilldownFilters}
            className="inline-flex items-center gap-1 text-slate-300 hover:text-white font-mono cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Reset Filter</span>
          </button>
        </div>
      )}

      {/* Module 1: Shared by ALL vs Only 1 Wallet Has (1-of-1) */}
      <WalletAnalyticsIntersectionCard
        report={report}
        selectedTokenKey={activeTokenStat?.token ?? null}
        onSelectToken={setActiveTokenStat}
      />

      {/* Module 2: Special Numbers, Sequences, Palindromes & Hex Words */}
      <WalletAnalyticsTraitsCard
        report={report}
        selectedTraitKind={activeTraitKind}
        onSelectTraitKind={setActiveTraitKind}
      />

      {/* Module 3: 40-Slot Positional Heatmap & Hex Character Frequency */}
      <WalletAnalyticsHeatmapCard
        report={report}
        selectedPositionalSlot={activePositionalSlot}
        onSelectPositionalSlot={setActivePositionalSlot}
        onSelectSingleChar={(ch) => setSearchQuery(ch)}
      />

      {/* Module 4: Per-Wallet Address & Character Breakdown Table */}
      <WalletAnalyticsBreakdownTable
        profiles={report.profiles}
        selectedIds={selectedIds}
        onToggleSelectId={handleToggleSelectId}
        onSelectManyIds={setSelectedIds}
        onScopeToSelected={() => setScopeMode('selected')}
        activeTokenStat={activeTokenStat}
        activeTraitKind={activeTraitKind}
        activePositionalSlot={activePositionalSlot}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
      />
    </div>
  )
}

export default WalletsAnalyticsTab

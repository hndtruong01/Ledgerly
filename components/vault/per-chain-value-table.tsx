// components/vault/per-chain-value-table.tsx — Per-chain Total Value table with native, USDT, USDC, price, USD, and "checked X of Y" (never summing across chains)
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Coins } from 'lucide-react'
import type { BalanceFilterStatus } from '@/components/vault/wallet-balance-types'
import { fetchMarketDataClient, formatUsdPrice, getLatestMarketSnapshot, subscribeMarketSnapshot } from '@/lib/market-client'
import {
  computePerChainValueRows,
  computeSheetCheckScopeCounts,
  getBalanceDustThresholdUsd,
  getBalanceFreshnessHours,
  type PerChainValueRow,
  subscribeBalanceThresholds,
} from '@/lib/sheets/balance-state'
import type { ChainConfig, RowBalanceState, UnifiedWalletRow } from '@/types/wallet'

export interface PerChainValueTableProps {
  rows?: readonly UnifiedWalletRow[]
  resolvedBalances?: Readonly<Record<string, RowBalanceState>>
  customChains?: readonly ChainConfig[]
  precomputedChains?: readonly PerChainValueRow[]
  statusFilter?: BalanceFilterStatus
  onStatusFilterChange?: (next: BalanceFilterStatus) => void
  compact?: boolean
}

const formatTokenAmt = (val: number, symbol: string): string => {
  if (val <= 0) return '0.0000'
  if (symbol.toUpperCase() === 'BTC') return val.toFixed(8)
  return val >= 1000 ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : val.toFixed(4)
}

export const PerChainValueTable = ({
  rows = [],
  resolvedBalances = {},
  customChains = [],
  precomputedChains,
  statusFilter,
  onStatusFilterChange,
  compact = false,
}: PerChainValueTableProps): React.ReactElement => {
  const [tick, setTick] = useState<number>(0)

  useEffect(() => {
    if (!getLatestMarketSnapshot()) {
      void fetchMarketDataClient(false).catch(() => {})
    }
    const unsubMarket = subscribeMarketSnapshot(() => setTick((t) => t + 1))
    const unsubThresh = subscribeBalanceThresholds(() => setTick((t) => t + 1))
    return () => {
      unsubMarket()
      unsubThresh()
    }
  }, [])

  const freshHours = useMemo(() => { void tick; return getBalanceFreshnessHours() }, [tick])
  const dustUsd = useMemo(() => { void tick; return getBalanceDustThresholdUsd() }, [tick])

  const chainRows = useMemo<readonly PerChainValueRow[]>(() => {
    void tick
    if (rows.length > 0) {
      return computePerChainValueRows({ rows, resolvedBalances, customChains, freshHours, dustUsd })
    }
    return precomputedChains ?? []
  }, [rows, resolvedBalances, customChains, precomputedChains, freshHours, dustUsd, tick])

  const stateCounts = useMemo(() => {
    void tick
    if (rows.length === 0) return null
    return computeSheetCheckScopeCounts({ rows, resolvedBalances, customChains, freshHours, dustUsd })
  }, [rows, resolvedBalances, customChains, freshHours, dustUsd, tick])

  const toggleFilter = (target: BalanceFilterStatus): void => {
    if (!onStatusFilterChange) return
    onStatusFilterChange(statusFilter === target ? 'all' : target)
  }

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 sm:p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5">
          <Coins className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="font-semibold text-slate-100">Total Value by Chain</span>
          <span className="text-slate-500 font-mono">· per-chain only (never summed across chains)</span>
        </div>
        {stateCounts && onStatusFilterChange && (
          <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono tabular-nums">
            <button type="button" onClick={() => toggleFilter('not-checked')} className={`px-1.5 py-0.5 rounded border cursor-pointer ${statusFilter === 'not-checked' || statusFilter === 'unchecked' ? 'bg-slate-700 text-white border-slate-400' : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'}`}>Not checked: {stateCounts.notChecked}</button>
            <button type="button" onClick={() => toggleFilter('fresh')} className={`px-1.5 py-0.5 rounded border cursor-pointer ${statusFilter === 'fresh' ? 'bg-sky-900/80 text-sky-100 border-sky-400' : 'bg-sky-950/50 text-sky-300 border-sky-800/60 hover:border-sky-600'}`}>Fresh ({freshHours}h): {stateCounts.fresh}</button>
            <button type="button" onClick={() => toggleFilter('stale')} className={`px-1.5 py-0.5 rounded border cursor-pointer ${statusFilter === 'stale' ? 'bg-amber-900/80 text-amber-100 border-amber-400' : 'bg-amber-950/50 text-amber-300 border-amber-800/60 hover:border-amber-600'}`}>Stale: {stateCounts.stale}</button>
            <button type="button" onClick={() => toggleFilter('errors')} className={`px-1.5 py-0.5 rounded border cursor-pointer ${statusFilter === 'errors' ? 'bg-rose-900/80 text-rose-100 border-rose-400' : 'bg-rose-950/50 text-rose-300 border-rose-800/60 hover:border-rose-600'}`}>Error: {stateCounts.errors}</button>
            <span className="text-slate-600 px-0.5">|</span>
            <button type="button" onClick={() => toggleFilter('empty')} className={`px-1.5 py-0.5 rounded border cursor-pointer ${statusFilter === 'empty' || statusFilter === 'zero' ? 'bg-slate-700 text-white border-slate-400' : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'}`}>Empty: {stateCounts.empty}</button>
            <button type="button" onClick={() => toggleFilter('dust')} className={`px-1.5 py-0.5 rounded border cursor-pointer ${statusFilter === 'dust' ? 'bg-amber-900/80 text-amber-100 border-amber-400' : 'bg-amber-950/40 text-amber-200 border-amber-800/50 hover:border-amber-600'}`}>Dust (&lt;${dustUsd}): {stateCounts.dust}</button>
            <button type="button" onClick={() => toggleFilter('funded')} className={`px-1.5 py-0.5 rounded border cursor-pointer ${statusFilter === 'funded' ? 'bg-emerald-900/80 text-emerald-100 border-emerald-400' : 'bg-emerald-950/50 text-emerald-300 border-emerald-800/60 hover:border-emerald-600'}`}>Funded: {stateCounts.funded}</button>
          </div>
        )}
      </div>

      {chainRows.length === 0 ? (
        <div className="text-xs font-mono text-slate-500 py-1">No chain balances in current scope.</div>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono text-[11px] tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-1 pr-3 font-medium">Chain</th>
                <th className="py-1 px-2 text-right font-medium">Native</th>
                <th className="py-1 px-2 text-right font-medium">USDT</th>
                <th className="py-1 px-2 text-right font-medium">USDC</th>
                <th className="py-1 px-2 text-right font-medium">Price</th>
                <th className="py-1 px-2 text-right font-medium">USD</th>
                <th className="py-1 pl-2 text-right font-medium">Checked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {chainRows.map((c) => (
                <tr key={c.chain} className="hover:bg-slate-950/50">
                  <td className="py-1.5 pr-3 text-slate-100 font-semibold whitespace-nowrap">
                    {c.chainName} <span className="text-slate-400 font-normal">({c.symbol})</span>
                  </td>
                  <td className="py-1.5 px-2 text-right text-emerald-300 whitespace-nowrap">
                    {formatTokenAmt(c.nativeAmount, c.symbol)} {c.symbol}
                  </td>
                  <td className="py-1.5 px-2 text-right text-slate-200 whitespace-nowrap">
                    {c.usdtAmount.toFixed(2)}
                  </td>
                  <td className="py-1.5 px-2 text-right text-slate-200 whitespace-nowrap">
                    {c.usdcAmount.toFixed(2)}
                  </td>
                  <td className="py-1.5 px-2 text-right text-slate-300 whitespace-nowrap">
                    {c.priceUsd > 0 ? formatUsdPrice(c.priceUsd) : '—'}
                  </td>
                  <td className="py-1.5 px-2 text-right font-semibold text-emerald-300 whitespace-nowrap">
                    {formatUsdPrice(c.usdValue)}
                  </td>
                  <td className={`py-1.5 pl-2 text-right whitespace-nowrap ${compact ? 'text-[10px]' : ''} text-sky-300`}>
                    {c.checkedLabel}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

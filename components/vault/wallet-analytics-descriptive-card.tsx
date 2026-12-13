// components/vault/wallet-analytics-descriptive-card.tsx — Descriptive cohort analytics: createdAt distribution, chain-family pie/bar, Funded/Watch/Not-checked ratio, and prefix clustering with RNG-guard notes
'use client'

import React, { useMemo, useState } from 'react'
import { Calendar, GitBranch, Info, PieChart, WalletCards } from 'lucide-react'
import {
  buildCreatedAtDistribution,
  buildPrefixClusterReport,
  type AnalyzableWalletInput,
  type CohortAnalyticsReport,
  type CreatedAtGranularity,
} from '@/lib/wallet-analytics'
import type { WalletBatchRecord } from '@/types/wallet'

interface WalletAnalyticsDescriptiveCardProps {
  scopedInputs: AnalyzableWalletInput[]
  report: CohortAnalyticsReport
  batches: WalletBatchRecord[]
  activeBatchFilter: string
  onSelectPrefixFilter: (prefixHex: string) => void
}

export const WalletAnalyticsDescriptiveCard = ({
  scopedInputs,
  report,
  batches,
  activeBatchFilter,
  onSelectPrefixFilter,
}: WalletAnalyticsDescriptiveCardProps): React.ReactElement => {
  const [granularity, setGranularity] = useState<CreatedAtGranularity>('daily')
  const [chartBatch, setChartBatch] = useState<string>('all')
  const [prefixLen, setPrefixLen] = useState<number>(3)

  const effectiveChartBatch = chartBatch !== 'all' ? chartBatch : activeBatchFilter
  const createdBuckets = useMemo(
    () => buildCreatedAtDistribution(scopedInputs, granularity, effectiveChartBatch),
    [scopedInputs, granularity, effectiveChartBatch]
  )
  const maxBucketCount = Math.max(1, ...createdBuckets.map((b) => b.totalCount))

  const prefixReport = useMemo(
    () => (prefixLen === 3 ? report.defaultPrefixClusterReport : buildPrefixClusterReport(report.profiles, prefixLen)),
    [report.defaultPrefixClusterReport, report.profiles, prefixLen]
  )

  const { fundingBreakdown, chainFamilyBreakdown } = report
  const fundedPct = Math.round(fundingBreakdown.fundedRatio * 100)
  const watchPct = Math.round(fundingBreakdown.watchRatio * 100)
  const notCheckedPct = Math.max(0, 100 - fundedPct - watchPct)

  // Compute conic-gradient stops for the Chain-Family Pie/Donut chart
  const conicStops = useMemo(() => {
    let acc = 0
    const parts: string[] = []
    for (const item of chainFamilyBreakdown) {
      if (item.count <= 0) continue
      const start = acc
      const end = acc + item.ratio * 360
      parts.push(`${item.colorHex} ${start.toFixed(1)}deg ${end.toFixed(1)}deg`)
      acc = end
    }
    return parts.length > 0 ? `conic-gradient(${parts.join(', ')})` : 'conic-gradient(#1e293b 0deg 360deg)'
  }, [chainFamilyBreakdown])

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* (1) createdAt Distribution Chart (Daily / Weekly, filterable by batch) */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-sky-400 shrink-0" />
              <h3 className="text-xs font-semibold text-slate-100">createdAt Distribution</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={chartBatch}
                onChange={(e) => setChartBatch(e.target.value)}
                aria-label="Filter createdAt chart by batch"
                className="px-2 py-0.5 rounded text-base sm:text-[11px] font-mono bg-slate-950 border border-slate-800 text-slate-200"
              >
                <option value="all">All Batches</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </select>
              <div className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5 text-[10px] font-mono">
                {(['daily', 'weekly'] as const).map((g) => (
                  <button
                    key={g} type="button" onClick={() => setGranularity(g)}
                    className={`px-2 py-0.5 rounded capitalize cursor-pointer ${
                      granularity === g ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {createdBuckets.length === 0 ? (
            <p className="text-xs text-slate-500 font-mono py-6 text-center">No timestamps in selected batch/scope.</p>
          ) : (
            <div className="space-y-2">
              <div className="h-28 flex items-end gap-1.5 pt-2 px-1 border-b border-slate-800/80">
                {createdBuckets.map((b) => {
                  const heightPct = Math.max(8, Math.round((b.totalCount / maxBucketCount) * 100))
                  return (
                    <div key={b.periodKey} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full group">
                      <span className="text-[9px] font-mono text-slate-400 tabular-nums mb-0.5">{b.totalCount}</span>
                      <div
                        title={`${b.periodKey}: ${b.totalCount} total (${b.vaultCount} Vault, ${b.watchlistCount} Watch)`}
                        className="w-full max-w-6 rounded-t bg-sky-400/85 group-hover:bg-sky-300 transition-colors"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                  )
                })}
              </div>
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>{createdBuckets[0]?.label}</span>
                <span>{createdBuckets.length} {granularity} bucket(s)</span>
                <span>{createdBuckets[createdBuckets.length - 1]?.label}</span>
              </div>
            </div>
          )}
        </div>

        {/* (2) Chain-Family Breakdown (Pie + Bar of EVM vs Bitcoin vs Solana vs Tron) */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <div className="flex items-center gap-1.5">
              <PieChart className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-xs font-semibold text-slate-100">Chain-Family Breakdown</h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">EVM · BTC · SOL · TRON</span>
          </div>

          <div className="flex items-center gap-4 pt-1">
            <div
              className="w-20 h-20 rounded-full shrink-0 relative flex items-center justify-center"
              style={{ background: conicStops }}
              aria-label="Chain family distribution donut chart"
            >
              <div className="w-11 h-11 rounded-full bg-slate-950 flex items-center justify-center font-mono text-[11px] font-bold text-slate-200">
                {report.scopedCount}
              </div>
            </div>
            <div className="flex-1 space-y-1.5">
              {chainFamilyBreakdown.map((item) => {
                const pct = Math.round(item.ratio * 100)
                return (
                  <div key={item.family} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.colorHex }} />
                        <span>{item.label}</span>
                      </span>
                      <span className="text-slate-400 tabular-nums">{item.count} ({pct}%)</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: item.colorHex }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* (3) Funded vs Watch vs Not-Checked Ratio */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <div className="flex items-center gap-1.5">
              <WalletCards className="w-4 h-4 text-emerald-400 shrink-0" />
              <h3 className="text-xs font-semibold text-slate-100">Funded vs Watch vs Not-Checked Ratio</h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">{fundingBreakdown.totalCount} total</span>
          </div>

          <div className="h-3 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden flex">
            <div className="bg-emerald-400 h-full" style={{ width: `${fundedPct}%` }} title={`Funded: ${fundingBreakdown.fundedCount}`} />
            <div className="bg-amber-400 h-full" style={{ width: `${watchPct}%` }} title={`Watch: ${fundingBreakdown.watchCount}`} />
            <div className="bg-slate-600 h-full" style={{ width: `${notCheckedPct}%` }} title={`Not-checked: ${fundingBreakdown.notCheckedCount}`} />
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono">
            <div className="p-2 rounded border border-emerald-500/30 bg-emerald-950/20">
              <div className="text-[10px] text-emerald-300">Funded</div>
              <div className="text-sm font-bold text-slate-100 tabular-nums">{fundingBreakdown.fundedCount}</div>
              <div className="text-[10px] text-slate-400">{fundedPct}%</div>
            </div>
            <div className="p-2 rounded border border-amber-500/30 bg-amber-950/20">
              <div className="text-[10px] text-amber-300">Watch</div>
              <div className="text-sm font-bold text-slate-100 tabular-nums">{fundingBreakdown.watchCount}</div>
              <div className="text-[10px] text-slate-400">{watchPct}%</div>
            </div>
            <div className="p-2 rounded border border-slate-700 bg-slate-950/60">
              <div className="text-[10px] text-slate-300">Not-checked</div>
              <div className="text-sm font-bold text-slate-100 tabular-nums">{fundingBreakdown.notCheckedCount}</div>
              <div className="text-[10px] text-slate-400">{notCheckedPct}%</div>
            </div>
          </div>
          <div className="text-[11px] font-mono text-slate-400 flex justify-between">
            <span>Checked Vault Zero-Balance:</span>
            <span className="text-slate-300 tabular-nums">{fundingBreakdown.checkedZeroCount}</span>
          </div>
        </div>
      </div>

      {/* (4) Prefix-Clustering (Configurable N hex chars, default 3, with RNG-fault guard descriptive note) */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
          <div>
            <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
              <GitBranch className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Hex Prefix Clustering (First N={prefixReport.prefixLength} Hex Characters)</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Groups addresses sharing their first {prefixReport.prefixLength} hex nibbles (1/{prefixReport.bucketSpace.toLocaleString('en-US')} bucket space · expected {prefixReport.expectedPerBucket} per prefix across {prefixReport.totalEvaluated} hex wallets).
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-mono text-slate-400">Prefix N:</span>
            {([1, 2, 3, 4, 5, 6] as const).map((n) => (
              <button
                key={n} type="button" onClick={() => setPrefixLen(n)}
                className={`px-2 py-0.5 rounded text-xs font-mono cursor-pointer ${
                  prefixLen === n ? 'bg-sky-400 text-slate-950 font-bold' : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {prefixReport.clusters.length === 0 ? (
          <p className="text-xs text-slate-400 font-mono py-2">
            No multi-wallet prefix clusters found at N={prefixReport.prefixLength} (all {prefixReport.totalEvaluated} addresses have distinct {prefixReport.prefixLength}-hex prefixes).
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {prefixReport.clusters.map((cl) => (
              <button
                key={cl.prefix} type="button"
                onClick={() => onSelectPrefixFilter(cl.prefix.replace(/^0x/i, '').toLowerCase())}
                title={cl.guardNote ?? `Shared by: ${cl.walletLabels.join(', ')}`}
                className={`px-2.5 py-1.5 rounded border text-left font-mono text-xs cursor-pointer transition-colors ${
                  cl.isStatisticallyElevated
                    ? 'border-sky-500/40 bg-sky-950/30 text-sky-200 hover:border-sky-400'
                    : 'border-slate-800 bg-slate-950/60 text-slate-200 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold">{cl.prefix}…</span>
                  <span className="px-1.5 py-0.2 rounded bg-slate-900 text-[11px] text-slate-300 tabular-nums">{cl.count} wallets</span>
                  {cl.isStatisticallyElevated && (
                    <span className="text-[10px] text-sky-300">Note (z={cl.zScore})</span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="px-3 py-2 rounded border border-slate-800 bg-slate-950/60 flex items-start gap-2 text-[11px] text-slate-400">
          <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
          <div>
            <span className="text-slate-300 font-medium">
              {prefixReport.elevatedClusterCount > 0
                ? `${prefixReport.elevatedClusterCount} prefix cluster(s) exceed uniform expectation (≥${prefixReport.thresholdCount} wallets): `
                : 'Uniform prefix dispersion note: '}
            </span>
            <span>{prefixReport.guardReferenceNote}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// components/vault/wallet-analytics-summary-cards.tsx — Shared Analytics summary cards (Cohort Size, Shared by ALL, 1-of-1, Entropy, Total Value, Funded Ratio, Created Date Range)
'use client'

import React from 'react'
import { CalendarRange, CheckCircle2, Coins, Layers, Percent, Sparkles } from 'lucide-react'
import type { CohortAnalyticsReport } from '@/lib/wallet-analytics'
import type { WalletGroupSummary } from '@/lib/wallet-groups'

export interface WalletAnalyticsSummaryCardsProps {
  report: CohortAnalyticsReport
  groupSummary?: WalletGroupSummary | null
  compact?: boolean
}

const formatShortDate = (iso: string | null): string => {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return iso.slice(0, 10)
  }
}

const computeDateSpanLabel = (minIso: string | null, maxIso: string | null): string => {
  if (!minIso || !maxIso) return 'No creation timestamps'
  const minMs = Date.parse(minIso)
  const maxMs = Date.parse(maxIso)
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) return 'Single timestamp'
  const diffDays = Math.max(0, Math.round((maxMs - minMs) / 86_400_000))
  return diffDays === 0 ? 'Created on the same day' : `${diffDays} day(s) span`
}

export const WalletAnalyticsSummaryCards = ({
  report,
  groupSummary,
  compact = false,
}: WalletAnalyticsSummaryCardsProps): React.ReactElement => {
  const totalSharedCount =
    report.sharedByAllByLength[1].length +
    report.sharedByAllByLength[2].length +
    report.sharedByAllByLength[3].length +
    report.sharedByAllByLength[4].length
  const totalUniqueOneOfOneCount =
    report.onlyOneHasByLength[1].length +
    report.onlyOneHasByLength[2].length +
    report.onlyOneHasByLength[3].length

  return (
    <div className="space-y-3">
      {groupSummary && (
        <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'}`}>
          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
            <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
              <Coins className="w-3.5 h-3.5 text-emerald-400" />
              <span>Total Value</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-xl font-bold font-mono tabular-nums text-emerald-300">
                {groupSummary.totalNativeValue.toFixed(4)}
                <span className="text-xs font-normal text-slate-400 ml-1">native</span>
              </span>
              <span className="text-xs font-mono text-slate-300 tabular-nums">
                ${groupSummary.totalUsdStableValue.toFixed(2)} USD
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-400 font-mono truncate">
              Combined native + USDT/USDC across {groupSummary.walletCount} wallet(s)
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
            <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
              <Percent className="w-3.5 h-3.5 text-sky-400" />
              <span>Funded Ratio</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-xl font-bold font-mono tabular-nums text-sky-300">
                {(groupSummary.fundedRatio * 100).toFixed(1)}%
              </span>
              <span className="text-xs font-mono text-slate-300 tabular-nums">
                {groupSummary.fundedCount} / {groupSummary.walletCount} funded
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-400 font-mono">
              {groupSummary.walletCount - groupSummary.fundedCount} zero or unchecked
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
            <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
              <CalendarRange className="w-3.5 h-3.5 text-amber-400" />
              <span>Created Date Range</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold font-mono tabular-nums text-slate-100 truncate">
                {formatShortDate(groupSummary.minCreatedAt)} → {formatShortDate(groupSummary.maxCreatedAt)}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-400 font-mono">
              {computeDateSpanLabel(groupSummary.minCreatedAt, groupSummary.maxCreatedAt)}
            </div>
          </div>
        </div>
      )}

      <div className={`grid gap-3 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'}`}>
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
          <div className="text-[11px] font-medium text-slate-400">Scoped Cohort Size</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-xl font-bold font-mono tabular-nums text-slate-100">{report.scopedCount}</span>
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
            <span className="text-xl font-bold font-mono tabular-nums text-emerald-300">{totalSharedCount}</span>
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
            <span className="text-xl font-bold font-mono tabular-nums text-amber-300">{totalUniqueOneOfOneCount}</span>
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
    </div>
  )
}

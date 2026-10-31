// components/markets/market-overview-tab.tsx — Markets Overview tab showing all 20 USDT allowlist pairs with sparklines and links to detail pages
'use client'

import Link from 'next/link'
import { ExternalLink, RefreshCw } from 'lucide-react'
import { MarketMacroPanel } from '@/components/markets/market-macro-panel'
import {
  buildSparklineSvgPoints,
  formatCompactVolume,
  formatUsdPrice,
  type MarketApiResponse,
} from '@/lib/market-client'

interface MarketOverviewTabProps {
  snapshot: MarketApiResponse | null
  isLoading: boolean
  onRefresh: () => void
  onOpenChartForSymbol: (symbol: string) => void
}

export const MarketOverviewTab = ({
  snapshot,
  isLoading,
  onRefresh,
  onOpenChartForSymbol,
}: MarketOverviewTabProps): React.ReactElement => {
  const coins = snapshot?.coins ?? []
  const sourceLabel =
    snapshot?.source === 'coingecko'
      ? 'CoinGecko Fallback'
      : snapshot?.source === 'stale-cache'
        ? 'Stale Cache'
        : 'Binance'

  return (
    <div className="space-y-4">
      <MarketMacroPanel />

      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 rounded-xl px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-200">Top 20 Allowlisted USDT Spot Pairs</span>
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 font-mono text-[10px] text-slate-300">
            Source: {sourceLabel}
          </span>
          {snapshot?.stale && (
            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-mono text-[10px] uppercase">
              Stale
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Snapshot</span>
        </button>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/80 font-sans">
              <th className="py-2.5 px-3">Pair</th>
              <th className="py-2.5 px-3 text-right">Last Price</th>
              <th className="py-2.5 px-3 text-right">24h Change</th>
              <th className="py-2.5 px-3 text-right">24h Volume</th>
              <th className="py-2.5 px-3 text-center">Sparkline</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {coins.map((c) => {
              const isUp = c.change24h >= 0
              const pts = buildSparklineSvgPoints(c.sparkline ?? [c.price, c.price], 96, 24)
              return (
                <tr key={c.symbol} className="hover:bg-slate-900/50 transition-colors">
                  <td className="py-2.5 px-3">
                    <Link href={`/markets/${c.symbol}`} className="font-bold text-sky-400 hover:underline">
                      {c.symbol}/USDT
                    </Link>
                    <span className="ml-2 text-[11px] font-sans text-slate-400">{c.name}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-100 font-semibold">
                    {formatUsdPrice(c.price)}
                  </td>
                  <td className={`py-2.5 px-3 text-right font-semibold ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {isUp ? '+' : ''}{c.change24h.toFixed(2)}%
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-300">
                    {formatCompactVolume(c.quoteVolume)}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <svg width="96" height="24" className="inline-block overflow-visible">
                      <polyline
                        fill="none"
                        stroke={isUp ? '#10b981' : '#f43f5e'}
                        strokeWidth="1.5"
                        points={pts}
                      />
                    </svg>
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1.5 font-sans">
                    <button
                      type="button"
                      onClick={() => onOpenChartForSymbol(c.symbol)}
                      className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:text-sky-300 cursor-pointer text-[11px]"
                    >
                      Chart Tab
                    </button>
                    <Link
                      href={`/markets/${c.symbol}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 hover:bg-sky-500/25 text-[11px]"
                    >
                      <span>Detail</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

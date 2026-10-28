// components/vault/home-market-card.tsx — Basic Top 10 market price card with sparklines, Open Markets link, and pair detail links
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ArrowRight, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react'
import {
  buildSparklineSvgPoints,
  fetchMarketDataClient,
  formatUsdPrice,
  subscribeMarketSnapshot,
  type MarketApiResponse,
  type MarketCoinItem,
} from '@/lib/market-client'

export interface HomeMarketCardProps {
  myNativeSymbols?: string[]
}

export const HomeMarketCard = ({ myNativeSymbols = [] }: HomeMarketCardProps = {}): React.ReactElement => {
  const router = useRouter()
  const [snapshot, setSnapshot] = useState<MarketApiResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  const loadSnapshot = useCallback(async (force: boolean): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchMarketDataClient(force)
      setSnapshot(data)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Market feed unavailable')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const unsub = subscribeMarketSnapshot((snap) => {
      if (snap) setSnapshot(snap)
    })
    void loadSnapshot(false)

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadSnapshot(false)
      }
    }, 60_000)

    return () => {
      unsub()
      window.clearInterval(intervalId)
    }
  }, [loadSnapshot])

  const top10: MarketCoinItem[] = (snapshot?.coins ?? []).slice(0, 10)

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
            Market Prices (Top 10)
          </h2>
          {snapshot?.stale && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-[11px] font-semibold text-amber-300">
              <AlertTriangle className="w-3 h-3" />
              <span>Stale</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {snapshot && (
            <span className="text-slate-400 font-mono text-[11px]">
              Source: {snapshot.source} · Updated {new Date(snapshot.updatedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSnapshot(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <Link
            href="/markets"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold transition-colors"
          >
            <span>Open Markets</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {error && !snapshot && (
        <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-2 pr-3">Pair</th>
              <th className="py-2 px-3 text-right">Price (USD)</th>
              <th className="py-2 px-3 text-right">24h Change</th>
              <th className="py-2 pl-3 text-right">24h Sparkline</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 font-mono">
            {top10.map((coin) => {
              const positive = coin.change24h >= 0
              const points = buildSparklineSvgPoints(coin.sparkline ?? [coin.price, coin.price], 88, 24)
              return (
                <tr
                  key={coin.symbol}
                  onClick={() => router.push(`/markets/${coin.symbol}`)}
                  className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <td className="py-2.5 pr-3 font-sans">
                    <Link href={`/markets/${coin.symbol}`} className="flex items-center gap-2">
                      <span className="font-bold text-slate-100">{coin.symbol}</span>
                      <span className="text-slate-400 text-[11px]">{coin.name}</span>
                    </Link>
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-100 font-semibold tabular-nums">
                    {formatUsdPrice(coin.price)}
                  </td>
                  <td className={`py-2.5 px-3 text-right font-semibold tabular-nums ${positive ? 'text-emerald-400' : 'text-rose-400'}`}>
                    <span className="inline-flex items-center justify-end gap-1">
                      {positive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                      {positive ? '+' : ''}{coin.change24h.toFixed(2)}%
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    <svg width="88" height="24" className="inline-block overflow-visible">
                      {points && (
                        <polyline
                          fill="none"
                          stroke={positive ? '#34d399' : '#fb7185'}
                          strokeWidth="1.6"
                          points={points}
                        />
                      )}
                    </svg>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

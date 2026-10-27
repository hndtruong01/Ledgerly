// components/vault/home-portfolio-tab.tsx — Portfolio tab on Home with total USD, chain/coin breakdown, Stale badge, and daily Mongo SVG chart
'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Layers, PieChart, RefreshCw, TrendingUp } from 'lucide-react'
import { fetchMarketDataClient, formatUsdPrice, getLatestMarketSnapshot, type MarketApiResponse, subscribeMarketSnapshot } from '@/lib/market-client'
import { computePortfolioValuation, type DailyPortfolioPoint } from '@/lib/portfolio'
import { selectCustomChains, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

const buildDailySvgPolyline = (points: DailyPortfolioPoint[], width = 560, height = 130): { line: string; dots: Array<{ x: number; y: number; day: string; totalUsd: number }> } => {
  if (points.length === 0) return { line: '', dots: [] }
  if (points.length === 1) {
    const cx = width / 2
    const cy = height / 2
    return { line: `0,${cy} ${width},${cy}`, dots: [{ x: cx, y: cy, day: points[0].day, totalUsd: points[0].totalUsd }] }
  }
  const vals = points.map((p) => p.totalUsd)
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const range = max - min || 1
  const padX = 16
  const padY = 16
  const usableW = width - padX * 2
  const usableH = height - padY * 2
  const dots = points.map((p, i) => {
    const x = Number((padX + (i / (points.length - 1)) * usableW).toFixed(1))
    const y = Number((padY + usableH - ((p.totalUsd - min) / range) * usableH).toFixed(1))
    return { x, y, day: p.day, totalUsd: p.totalUsd }
  })
  return { line: dots.map((d) => `${d.x},${d.y}`).join(' '), dots }
}

export const HomePortfolioTab = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains)

  const [market, setMarket] = useState<MarketApiResponse | null>(() => getLatestMarketSnapshot())
  const [snapshots, setSnapshots] = useState<DailyPortfolioPoint[]>([])
  const [savingSnapshot, setSavingSnapshot] = useState<boolean>(false)

  useEffect(() => {
    const unsub = subscribeMarketSnapshot((snap) => setMarket(snap))
    if (!getLatestMarketSnapshot()) {
      void fetchMarketDataClient(false).catch(() => {})
    }
    return unsub
  }, [])

  const valuation = useMemo(
    () => computePortfolioValuation({ wallets, trackedAddresses, customChains, market }),
    [wallets, trackedAddresses, customChains, market]
  )

  useEffect(() => {
    let active = true
    const syncDailySnapshot = async (): Promise<void> => {
      try {
        await fetch('/api/auth/session', { method: 'GET', credentials: 'include' }).catch(() => null)
        const res = await fetch('/api/portfolio/snapshots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ totalUsd: valuation.totalUsd }),
        })
        if (!res.ok) return
        const data = (await res.json()) as { snapshots?: DailyPortfolioPoint[] }
        if (active && Array.isArray(data.snapshots)) setSnapshots(data.snapshots)
      } catch {}
    }
    void syncDailySnapshot()
    return () => {
      active = false
    }
  }, [valuation.totalUsd])

  const handleManualSnapshotSave = async (): Promise<void> => {
    setSavingSnapshot(true)
    try {
      const res = await fetch('/api/portfolio/snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ totalUsd: valuation.totalUsd }),
      })
      if (res.ok) {
        const data = (await res.json()) as { snapshots?: DailyPortfolioPoint[] }
        if (Array.isArray(data.snapshots)) setSnapshots(data.snapshots)
      }
    } finally {
      setSavingSnapshot(false)
    }
  }

  const chart = useMemo(() => buildDailySvgPolyline(snapshots), [snapshots])

  return (
    <section className="space-y-6">
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <PieChart className="w-4 h-4 text-sky-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Saved Portfolio Valuation</span>
            {valuation.isStale && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                <AlertTriangle className="w-3 h-3" />
                <span>Stale</span>
              </span>
            )}
          </div>
          <div className="text-3xl font-bold font-mono tabular-nums text-emerald-300">
            {formatUsdPrice(valuation.totalUsd)}
          </div>
          <p className="text-xs text-slate-400">
            Saved balance snapshots × shared Binance <span className="font-mono text-slate-300">/api/market</span> prices (never fetched per wallet)
          </p>
        </div>

        <div className="flex flex-col items-end gap-2 text-xs font-mono text-slate-400">
          <div>Last balance check: {valuation.latestBalanceCheckIso ? new Date(valuation.latestBalanceCheckIso).toLocaleTimeString() : 'Never'}</div>
          <div>Market feed: {valuation.marketUpdatedAt ? new Date(valuation.marketUpdatedAt).toLocaleTimeString() : 'Waiting'}</div>
          <button
            type="button"
            disabled={savingSnapshot}
            onClick={() => void handleManualSnapshotSave()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 text-sky-400 ${savingSnapshot ? 'animate-spin' : ''}`} />
            <span>Record Daily Snapshot</span>
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-100">Daily Portfolio Total (MongoDB History)</h3>
          </div>
          <span className="text-xs font-mono text-slate-400">{snapshots.length} daily point(s)</span>
        </div>
        {snapshots.length === 0 ? (
          <div className="h-32 flex items-center justify-center text-xs text-slate-500 font-mono">No daily snapshots stored yet.</div>
        ) : (
          <div className="space-y-2">
            <svg viewBox="0 0 560 130" className="w-full h-36 bg-slate-950/70 rounded border border-slate-800/80 overflow-visible">
              <polyline fill="none" stroke="#38bdf8" strokeWidth="2.2" points={chart.line} />
              {chart.dots.map((d) => (
                <g key={d.day}>
                  <circle cx={d.x} cy={d.y} r="3.5" className="fill-emerald-400 stroke-slate-950" strokeWidth="1.5">
                    <title>{`${d.day}: ${formatUsdPrice(d.totalUsd)}`}</title>
                  </circle>
                </g>
              ))}
            </svg>
            <div className="flex justify-between text-[11px] font-mono text-slate-400">
              <span>{snapshots[0]?.day} ({formatUsdPrice(snapshots[0]?.totalUsd ?? 0)})</span>
              <span>{snapshots[snapshots.length - 1]?.day} ({formatUsdPrice(snapshots[snapshots.length - 1]?.totalUsd ?? 0)})</span>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-100">Breakdown by Chain</h3>
          </div>
          <div className="divide-y divide-slate-800 text-xs font-mono">
            {valuation.byChain.map((c) => (
              <div key={c.chainId} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-slate-100 font-semibold">{c.chainName}</span>
                  <span className="text-slate-500 ml-2">({c.walletCount} addr)</span>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-emerald-300 font-semibold">{formatUsdPrice(c.totalUsd)}</div>
                  <div className="text-[11px] text-slate-400">{c.nativeAmount.toFixed(4)} {c.nativeSymbol} + ${c.stableUsd.toFixed(2)} stable</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <PieChart className="w-4 h-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-slate-100">Breakdown by Coin</h3>
          </div>
          <div className="divide-y divide-slate-800 text-xs font-mono">
            {valuation.byCoin.map((coin) => (
              <div key={coin.symbol} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-slate-100 font-semibold">{coin.symbol}</span>
                  <span className="text-slate-400 ml-2">@ {formatUsdPrice(coin.priceUsd)}</span>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-emerald-300 font-semibold">{formatUsdPrice(coin.totalUsd)}</div>
                  <div className="text-[11px] text-slate-400">{coin.amount.toFixed(4)} {coin.symbol}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

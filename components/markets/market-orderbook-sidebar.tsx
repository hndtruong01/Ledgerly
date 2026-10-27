// components/markets/market-orderbook-sidebar.tsx — Side column with 24h market statistics and top of the order book (bids and asks)
'use client'

import { useMemo } from 'react'
import { formatCompactVolume, formatUsdPrice } from '@/lib/market-client'
import { buildOrderBookSnapshot } from '@/lib/markets-data'

interface MarketOrderbookSidebarProps {
  symbol: string
  price: number
  change24h: number
  high24h: number
  low24h: number
  volume24h: number
}

export const MarketOrderbookSidebar = ({
  symbol,
  price,
  change24h,
  high24h,
  low24h,
  volume24h,
}: MarketOrderbookSidebarProps): React.ReactElement => {
  const { bids, asks } = useMemo(
    () => buildOrderBookSnapshot(symbol, price),
    [symbol, price]
  )

  const maxDepth = useMemo(() => {
    const allTotals = [...bids, ...asks].map((l) => l.totalUsd)
    return Math.max(1, ...allTotals)
  }, [bids, asks])

  return (
    <aside className="space-y-4 w-full">
      {/* 24h Stats Card */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          {symbol}/USDT 24h Statistics
        </h3>
        <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
          <div className="bg-slate-950/80 border border-slate-800/80 rounded-lg p-2.5">
            <span className="text-slate-400 block text-[10px] font-sans">Last Price</span>
            <span className="text-slate-100 font-bold text-sm">{formatUsdPrice(price)}</span>
          </div>
          <div className="bg-slate-950/80 border border-slate-800/80 rounded-lg p-2.5">
            <span className="text-slate-400 block text-[10px] font-sans">24h Change</span>
            <span className={`font-bold text-sm ${change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {change24h >= 0 ? '+' : ''}{change24h.toFixed(2)}%
            </span>
          </div>
          <div className="bg-slate-950/80 border border-slate-800/80 rounded-lg p-2.5">
            <span className="text-slate-400 block text-[10px] font-sans">24h High</span>
            <span className="text-slate-200 font-semibold">{formatUsdPrice(high24h)}</span>
          </div>
          <div className="bg-slate-950/80 border border-slate-800/80 rounded-lg p-2.5">
            <span className="text-slate-400 block text-[10px] font-sans">24h Low</span>
            <span className="text-slate-200 font-semibold">{formatUsdPrice(low24h)}</span>
          </div>
          <div className="col-span-2 bg-slate-950/80 border border-slate-800/80 rounded-lg p-2.5 flex items-center justify-between">
            <span className="text-slate-400 text-[10px] font-sans">24h Volume (USDT)</span>
            <span className="text-sky-300 font-bold">{formatCompactVolume(volume24h)}</span>
          </div>
        </div>
      </div>

      {/* Top of Order Book */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Top of Order Book
          </h3>
          <span className="text-[10px] font-mono text-slate-500">{symbol}/USDT</span>
        </div>

        <div className="grid grid-cols-3 text-[10px] font-semibold text-slate-500 pb-1 border-b border-slate-800">
          <span>Price (USDT)</span>
          <span className="text-right">Size ({symbol})</span>
          <span className="text-right">Total ($)</span>
        </div>

        {/* Asks (Reversed so lowest ask is near spread) */}
        <div className="space-y-1 font-mono text-[11px]">
          {[...asks].reverse().map((ask, idx) => {
            const pct = Math.min(100, (ask.totalUsd / maxDepth) * 100)
            return (
              <div key={`ask-${idx}`} className="relative grid grid-cols-3 py-0.5 px-1 rounded overflow-hidden">
                <div
                  className="absolute inset-y-0 right-0 bg-rose-500/10 pointer-events-none"
                  style={{ width: `${pct}%` }}
                />
                <span className="text-rose-400 relative z-10">{formatUsdPrice(ask.price)}</span>
                <span className="text-right text-slate-300 relative z-10">{ask.amount}</span>
                <span className="text-right text-slate-400 relative z-10">{Math.round(ask.totalUsd).toLocaleString()}</span>
              </div>
            )
          })}
        </div>

        {/* Mid Spread */}
        <div className="py-1.5 text-center border-y border-slate-800/80 font-mono text-xs font-bold text-slate-100">
          {formatUsdPrice(price)} <span className="text-[10px] font-normal text-slate-400">Spread ~0.08%</span>
        </div>

        {/* Bids */}
        <div className="space-y-1 font-mono text-[11px]">
          {bids.map((bid, idx) => {
            const pct = Math.min(100, (bid.totalUsd / maxDepth) * 100)
            return (
              <div key={`bid-${idx}`} className="relative grid grid-cols-3 py-0.5 px-1 rounded overflow-hidden">
                <div
                  className="absolute inset-y-0 right-0 bg-emerald-500/10 pointer-events-none"
                  style={{ width: `${pct}%` }}
                />
                <span className="text-emerald-400 relative z-10">{formatUsdPrice(bid.price)}</span>
                <span className="text-right text-slate-300 relative z-10">{bid.amount}</span>
                <span className="text-right text-slate-400 relative z-10">{Math.round(bid.totalUsd).toLocaleString()}</span>
              </div>
            )
          })}
        </div>
      </div>
    </aside>
  )
}

// components/markets/market-analysis-tab.tsx — Markets Analysis tab with Macro Context, gainers/losers, volume leaders, SVG heatmap, 30d correlations, and AI Explain
'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpDown, Search, Star } from 'lucide-react'
import { MarketAiExplainBox } from '@/components/markets/market-ai-explain-box'
import { MarketMacroPanel } from '@/components/markets/market-macro-panel'
import { formatCompactVolume, formatUsdPrice, type MarketCoinItem } from '@/lib/market-client'
import { computeMarketAnalysisRows, type MultiTimeframeItem } from '@/lib/markets-data'
import { loadMarketWatchlist } from '@/lib/markets-storage'

interface MarketAnalysisTabProps {
  coins: MarketCoinItem[]
  source: string
  stale: boolean
}

type SortKey = 'symbol' | 'price' | 'quoteVolume' | 'change1h' | 'change24h' | 'change7d' | 'change30d' | 'corrBtc30d' | 'corrEth30d'

const SORT_COLUMNS: Array<{ key: SortKey; label: string }> = [
  { key: 'symbol', label: 'Pair' },
  { key: 'price', label: 'Price' },
  { key: 'change1h', label: '1h %' },
  { key: 'change24h', label: '24h %' },
  { key: 'change7d', label: '7d %' },
  { key: 'change30d', label: '30d %' },
  { key: 'quoteVolume', label: '24h Vol' },
  { key: 'corrBtc30d', label: '30d Corr BTC' },
  { key: 'corrEth30d', label: '30d Corr ETH' },
]

export const MarketAnalysisTab = ({ coins, source, stale }: MarketAnalysisTabProps): React.ReactElement => {
  const [search, setSearch] = useState<string>('')
  const [mineOnly, setMineOnly] = useState<boolean>(false)
  const [sortKey, setSortKey] = useState<SortKey>('quoteVolume')
  const [sortAsc, setSortAsc] = useState<boolean>(false)

  const rows = useMemo(() => computeMarketAnalysisRows(coins), [coins])
  const watchlistSet = useMemo(() => new Set(loadMarketWatchlist().map((w) => w.symbol.toUpperCase())), [])

  const gainers = useMemo(() => [...rows].sort((a, b) => b.change24h - a.change24h).slice(0, 3), [rows])
  const losers = useMemo(() => [...rows].sort((a, b) => a.change24h - b.change24h).slice(0, 3), [rows])
  const volLeaders = useMemo(() => [...rows].sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, 3), [rows])

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase()
    return rows
      .filter((r) => (!q || r.symbol.includes(q) || r.name.toUpperCase().includes(q)) && (!mineOnly || watchlistSet.has(r.symbol)))
      .sort((a, b) => {
        const va = a[sortKey]
        const vb = b[sortKey]
        if (typeof va === 'string' && typeof vb === 'string') return sortAsc ? va.localeCompare(vb) : vb.localeCompare(va)
        return sortAsc ? Number(va) - Number(vb) : Number(vb) - Number(va)
      })
  }, [rows, search, mineOnly, watchlistSet, sortKey, sortAsc])

  const toggleSort = (k: SortKey): void => {
    if (sortKey === k) setSortAsc((v) => !v)
    else { setSortKey(k); setSortAsc(false) }
  }

  const totalVol = useMemo(() => rows.reduce((s, r) => s + Math.max(1, r.quoteVolume), 0) || 1, [rows])

  return (
    <div className="space-y-5">
      <MarketMacroPanel />

      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 rounded-xl p-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-200">Market Breadth &amp; Multi-Timeframe Analysis</span>
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 font-mono text-[10px] text-slate-400">Source: {source}</span>
          {stale && <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-mono text-[10px]">Stale</span>}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5 sm:top-2" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search symbol..." className="pl-8 pr-2.5 py-1 bg-slate-950 border border-slate-800 rounded-md text-base sm:text-xs text-slate-200 w-40" />
          </div>
          <button
            type="button"
            onClick={() => setMineOnly((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border cursor-pointer ${mineOnly ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 font-semibold' : 'bg-slate-950 border-slate-800 text-slate-400'}`}
          >
            <Star className="w-3.5 h-3.5" />
            <span>Mine (Watchlist)</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono">
        {[
          { title: 'Top Gainers (24h)', list: gainers, accent: 'text-emerald-400' },
          { title: 'Top Losers (24h)', list: losers, accent: 'text-rose-400' },
          { title: 'Volume Leaders (24h)', list: volLeaders, accent: 'text-sky-400' },
        ].map((card) => (
          <div key={card.title} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
            <h3 className="text-[11px] font-sans font-bold uppercase tracking-wider text-slate-400">{card.title}</h3>
            {card.list.map((item: MultiTimeframeItem) => (
              <div key={item.symbol} className="flex items-center justify-between py-1 border-b border-slate-800/50 last:border-0">
                <Link href={`/markets/${item.symbol}`} className="font-bold text-slate-100 hover:text-sky-400">{item.symbol}/USDT</Link>
                <span className={card.accent}>
                  {card.title.includes('Volume') ? formatCompactVolume(item.quoteVolume) : `${item.change24h >= 0 ? '+' : ''}${item.change24h.toFixed(2)}%`}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-200">Allowlist Volume &amp; 24h Change Heatmap (SVG)</span>
          <span className="text-[11px] text-slate-400 font-mono">Tile width proportional to 24h Volume · Color by 24h %</span>
        </div>
        <svg viewBox="0 0 800 110" className="w-full h-28 rounded-lg overflow-hidden bg-slate-950 border border-slate-800">
          {(() => {
            let xCursor = 0
            return rows.slice(0, 12).map((r) => {
              const weight = Math.max(0.04, r.quoteVolume / totalVol)
              const w = Math.max(44, Math.min(200, weight * 800))
              const x = xCursor
              xCursor += w
              const fill = r.change24h >= 2 ? '#065f46' : r.change24h >= 0 ? '#064e3b' : r.change24h <= -2 ? '#881337' : '#4c0519'
              return (
                <g key={r.symbol}>
                  <rect x={x} y={0} width={w - 2} height={110} fill={fill} rx="4" />
                  <text x={x + 8} y={32} fill="#f8fafc" fontSize="12" fontWeight="bold" fontFamily="monospace">{r.symbol}</text>
                  <text x={x + 8} y={54} fill={r.change24h >= 0 ? '#6ee7b7' : '#fda4af'} fontSize="11" fontFamily="monospace">
                    {r.change24h >= 0 ? '+' : ''}{r.change24h.toFixed(2)}%
                  </text>
                  <text x={x + 8} y={76} fill="#cbd5e1" fontSize="9" fontFamily="monospace">{formatCompactVolume(r.quoteVolume)}</text>
                </g>
              )
            })
          })()}
        </svg>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/80 font-sans">
              {SORT_COLUMNS.map((col) => (
                <th key={col.key} className="py-2.5 px-2.5 cursor-pointer hover:text-slate-200" onClick={() => toggleSort(col.key)}>
                  <span className="inline-flex items-center gap-1">{col.label}<ArrowUpDown className="w-3 h-3" /></span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {filtered.map((r) => (
              <tr key={r.symbol} className="hover:bg-slate-900/50">
                <td className="py-2 px-2.5 font-bold"><Link href={`/markets/${r.symbol}`} className="text-sky-400 hover:underline">{r.symbol}</Link></td>
                <td className="py-2 px-2.5 text-slate-100">{formatUsdPrice(r.price)}</td>
                <td className={`py-2 px-2.5 ${r.change1h >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{r.change1h >= 0 ? '+' : ''}{r.change1h}%</td>
                <td className={`py-2 px-2.5 font-semibold ${r.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{r.change24h >= 0 ? '+' : ''}{r.change24h}%</td>
                <td className={`py-2 px-2.5 ${r.change7d >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{r.change7d >= 0 ? '+' : ''}{r.change7d}%</td>
                <td className={`py-2 px-2.5 ${r.change30d >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{r.change30d >= 0 ? '+' : ''}{r.change30d}%</td>
                <td className="py-2 px-2.5 text-slate-300">{formatCompactVolume(r.quoteVolume)}</td>
                <td className="py-2 px-2.5 text-sky-300">{r.corrBtc30d.toFixed(2)}</td>
                <td className="py-2 px-2.5 text-indigo-300">{r.corrEth30d.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <MarketAiExplainBox
        contextTitle="Market Analysis Breadth & Correlation"
        publicMetrics={{
          topGainer: gainers[0]?.symbol ?? 'BTC',
          topGainer24hPct: gainers[0]?.change24h ?? 0,
          topLoser: losers[0]?.symbol ?? 'ETH',
          topLoser24hPct: losers[0]?.change24h ?? 0,
          total24hVolumeUsd: Math.round(totalVol),
        }}
      />
    </div>
  )
}

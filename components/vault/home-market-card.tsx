// components/vault/home-market-card.tsx — Home Market card with 20 USDT pairs, inline SVG sparklines, sortable headers, search, Mine filter, 15s visible/on-screen poll, 5s Refresh, and CSS price-change flash
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Pin, RefreshCw, Search, TrendingUp } from 'lucide-react'
import {
  buildSparklineSvgPoints,
  fetchMarketDataClient,
  formatCompactVolume,
  formatUsdPrice,
  getLatestMarketSnapshot,
  getManualRefreshCooldownSec,
  MARKET_POLL_INTERVAL_MS,
  type MarketApiResponse,
} from '@/lib/market-client'

type SortField = 'symbol' | 'price' | 'change24h' | 'quoteVolume'
type SortDir = 'asc' | 'desc'

interface HomeMarketCardProps {
  myNativeSymbols: string[]
}

export const HomeMarketCard = ({ myNativeSymbols }: HomeMarketCardProps): React.ReactElement => {
  const cardRef = useRef<HTMLDivElement | null>(null)
  const prevPricesRef = useRef<Map<string, number>>(new Map())

  const [snapshot, setSnapshot] = useState<MarketApiResponse | null>(() => getLatestMarketSnapshot())
  const [flashMap, setFlashMap] = useState<Record<string, 'up' | 'down'>>({})
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [isCardOnScreen, setIsCardOnScreen] = useState<boolean>(true)
  const [isTabVisible, setIsTabVisible] = useState<boolean>(true)
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const [cooldownSec, setCooldownSec] = useState<number>(0)

  const [searchQuery, setSearchQuery] = useState<string>('')
  const [mineFilter, setMineFilter] = useState<boolean>(false)
  const [sortField, setSortField] = useState<SortField>('quoteVolume')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  const mySymbolsSet = useMemo(() => {
    const s = new Set<string>(['ETH'])
    for (const sym of myNativeSymbols) {
      if (sym) s.add(sym.trim().toUpperCase())
    }
    return s
  }, [myNativeSymbols])

  const loadMarket = useCallback(async (isManual = false): Promise<void> => {
    setIsLoading(true)
    try {
      const data = await fetchMarketDataClient(isManual)
      const nextFlashes: Record<string, 'up' | 'down'> = {}
      for (const c of data.coins) {
        const prev = prevPricesRef.current.get(c.symbol)
        if (prev !== undefined && prev !== c.price) {
          nextFlashes[c.symbol] = c.price > prev ? 'up' : 'down'
        }
        prevPricesRef.current.set(c.symbol, c.price)
      }
      setSnapshot(data)
      setFetchError(null)
      if (Object.keys(nextFlashes).length > 0) {
        setFlashMap(nextFlashes)
        setTimeout(() => setFlashMap({}), 900)
      }
      if (isManual) setCooldownSec(getManualRefreshCooldownSec())
    } catch (err: unknown) {
      setFetchError(err instanceof Error ? err.message : 'Market update failed')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const el = cardRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry) setIsCardOnScreen(entry.isIntersecting)
      },
      { threshold: 0.05 }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    const onVis = (): void => setIsTabVisible(document.visibilityState === 'visible')
    onVis()
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    if (!isTabVisible || !isCardOnScreen) return
    void loadMarket(false)
    const pollId = setInterval(() => {
      if (document.visibilityState === 'visible') void loadMarket(false)
    }, MARKET_POLL_INTERVAL_MS)
    return () => clearInterval(pollId)
  }, [isTabVisible, isCardOnScreen, loadMarket])

  useEffect(() => {
    const tick = setInterval(() => {
      setNowMs(Date.now())
      setCooldownSec(getManualRefreshCooldownSec())
    }, 1000)
    return () => clearInterval(tick)
  }, [])

  const toggleSort = (field: SortField): void => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortField(field)
      setSortDir('desc')
    }
  }

  const displayedCoins = useMemo(() => {
    const list = snapshot?.coins ?? []
    const q = searchQuery.trim().toLowerCase()
    const filtered = list.filter((c) => {
      if (q && !c.symbol.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) return false
      return true
    })

    return [...filtered].sort((a, b) => {
      if (mineFilter) {
        const aMine = mySymbolsSet.has(a.symbol) ? 1 : 0
        const bMine = mySymbolsSet.has(b.symbol) ? 1 : 0
        if (aMine !== bMine) return bMine - aMine
      }
      const mult = sortDir === 'desc' ? -1 : 1
      if (sortField === 'symbol') return a.symbol.localeCompare(b.symbol) * mult
      if (sortField === 'price') return (a.price - b.price) * mult
      if (sortField === 'change24h') return (a.change24h - b.change24h) * mult
      return (a.quoteVolume - b.quoteVolume) * mult
    })
  }, [snapshot, searchQuery, mineFilter, mySymbolsSet, sortField, sortDir])

  const updatedSecondsAgo = snapshot?.updatedAt
    ? Math.max(0, Math.floor((nowMs - new Date(snapshot.updatedAt).getTime()) / 1000))
    : null
  const isStale = Boolean(snapshot?.stale || fetchError)
  const sourceLabel =
    snapshot?.source === 'coingecko'
      ? 'CoinGecko fallback'
      : snapshot?.source === 'stale-cache'
        ? 'Stale cache'
        : 'Binance'

  return (
    <section ref={cardRef} className="rounded-lg border border-slate-800 bg-slate-900/60 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-slate-950/70">
        <div className="flex flex-wrap items-center gap-2">
          <TrendingUp className="w-4 h-4 text-sky-400 shrink-0" />
          <h2 className="text-sm font-semibold text-slate-100">Market Overview (Top 20 USDT Pairs)</h2>
          <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-slate-900 border border-slate-700 text-slate-300">
            Source: {sourceLabel}
          </span>
          {updatedSecondsAgo !== null && (
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              Updated {updatedSecondsAgo} s ago
            </span>
          )}
          {isStale && (
            <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
              Stale
            </span>
          )}
          {(!isTabVisible || !isCardOnScreen) && (
            <span className="text-[10px] font-mono text-slate-500">(Poll paused while off-screen/hidden)</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search coin or symbol..."
              className="pl-8 pr-2.5 py-1 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setMineFilter((p) => !p)}
            title={`Pin ETH and native coins of your chains (${Array.from(mySymbolsSet).join(', ')})`}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
              mineFilter
                ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-200'
                : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Pin className="w-3 h-3 text-emerald-400" />
            <span>Mine ({Array.from(mySymbolsSet).join(', ')})</span>
          </button>

          <button
            type="button"
            disabled={isLoading || cooldownSec > 0}
            onClick={() => void loadMarket(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-45 rounded-md cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 text-sky-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{cooldownSec > 0 ? `Refresh (${cooldownSec}s)` : 'Refresh'}</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto max-h-96">
        <table className="w-full text-left text-xs font-mono border-collapse">
          <thead className="sticky top-0 z-10 bg-slate-950 text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2 px-3">
                <button type="button" onClick={() => toggleSort('symbol')} className="inline-flex items-center gap-1 hover:text-slate-100 cursor-pointer">
                  <span>Coin</span>
                  {sortField === 'symbol' && (sortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
                </button>
              </th>
              <th className="py-2 px-3 text-right">
                <button type="button" onClick={() => toggleSort('price')} className="inline-flex items-center gap-1 hover:text-slate-100 cursor-pointer">
                  <span>USDT Price</span>
                  {sortField === 'price' && (sortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
                </button>
              </th>
              <th className="py-2 px-3 text-right">
                <button type="button" onClick={() => toggleSort('change24h')} className="inline-flex items-center gap-1 hover:text-slate-100 cursor-pointer">
                  <span>24h Change</span>
                  {sortField === 'change24h' && (sortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
                </button>
              </th>
              <th className="py-2 px-3 text-right">
                <button type="button" onClick={() => toggleSort('quoteVolume')} className="inline-flex items-center gap-1 hover:text-slate-100 cursor-pointer">
                  <span>24h Volume</span>
                  {sortField === 'quoteVolume' && (sortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
                </button>
              </th>
              <th className="py-2 px-3 text-right">24h Sparkline</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {displayedCoins.map((coin) => {
              const isPositive = coin.change24h >= 0
              const isMine = mySymbolsSet.has(coin.symbol)
              const flash = flashMap[coin.symbol]
              const flashClass =
                flash === 'up'
                  ? 'bg-emerald-500/25 transition-colors duration-700'
                  : flash === 'down'
                    ? 'bg-rose-500/25 transition-colors duration-700'
                    : isMine && mineFilter
                      ? 'bg-sky-950/25 hover:bg-slate-900/60 transition-colors duration-500'
                      : 'hover:bg-slate-900/60 transition-colors duration-500'

              return (
                <tr key={coin.symbol} className={flashClass}>
                  <td className="py-2 px-3">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-100">{coin.symbol}</span>
                      <span className="text-slate-400 font-sans text-[11px]">{coin.name}</span>
                      {isMine && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-sans font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          Mine
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2 px-3 text-right font-semibold text-slate-100 tabular-nums">
                    {formatUsdPrice(coin.price)}
                  </td>
                  <td className={`py-2 px-3 text-right font-semibold tabular-nums ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {isPositive ? '+' : ''}{coin.change24h.toFixed(2)}%
                  </td>
                  <td className="py-2 px-3 text-right text-slate-300 tabular-nums">
                    {formatCompactVolume(coin.quoteVolume)}
                  </td>
                  <td className="py-1.5 px-3 text-right">
                    <svg width="104" height="28" viewBox="0 0 104 28" className="inline-block overflow-visible" aria-label={`${coin.symbol} 24h sparkline`}>
                      <polyline
                        fill="none"
                        stroke={isPositive ? '#34d399' : '#fb7185'}
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={buildSparklineSvgPoints(coin.sparkline, 104, 28)}
                      />
                    </svg>
                  </td>
                </tr>
              )
            })}
            {displayedCoins.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500">
                  {isLoading ? 'Loading market data from /api/market…' : 'No coins match your search filter.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

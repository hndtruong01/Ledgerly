// components/markets/market-pair-detail.tsx — Pair detail & Chart view with symbol picker, intervals, visible-only WebSocket, order book, and AI Explain
'use client'

import { useEffect, useMemo, useState } from 'react'
import { Radio, Search } from 'lucide-react'
import { MarketAiExplainBox } from '@/components/markets/market-ai-explain-box'
import { MarketCandlestickChart } from '@/components/markets/market-candlestick-chart'
import { MarketOrderbookSidebar } from '@/components/markets/market-orderbook-sidebar'
import { calculateRSI, type KlineCandle } from '@/lib/indicators'
import { fetchMarketDataClient, getLatestMarketSnapshot, type MarketApiResponse } from '@/lib/market-client'
import { fetchPairKlines, MARKET_SYMBOL_ALLOWLIST, normalizeMarketSymbol } from '@/lib/markets-data'
import { MARKET_INTERVALS, type MarketInterval } from '@/lib/url-state/markets-url'

interface MarketPairDetailProps {
  symbol: string
  interval?: MarketInterval
  onSelectSymbol?: (sym: string) => void
  onSelectInterval?: (interval: MarketInterval) => void
}

export const MarketPairDetail = ({
  symbol,
  interval = '1h',
  onSelectSymbol,
  onSelectInterval,
}: MarketPairDetailProps): React.ReactElement => {
  const validSymbol = normalizeMarketSymbol(symbol)
  const [activeInterval, setActiveInterval] = useState<MarketInterval>(interval)
  const [symbolSearch, setSymbolSearch] = useState<string>('')
  const [snapshot, setSnapshot] = useState<MarketApiResponse | null>(() => getLatestMarketSnapshot())
  const [candles, setCandles] = useState<KlineCandle[]>([])
  const [wsConnected, setWsConnected] = useState<boolean>(false)
  const [isVisible, setIsVisible] = useState<boolean>(true)

  const coinInfo = useMemo(
    () => snapshot?.coins.find((c) => c.symbol === validSymbol) ?? null,
    [snapshot, validSymbol]
  )

  const currentPrice = candles[candles.length - 1]?.close ?? coinInfo?.price ?? 2500
  const change24h = coinInfo?.change24h ?? 1.25
  const volume24h = coinInfo?.quoteVolume ?? 450_000_000
  const high24h = useMemo(() => (candles.length ? Math.max(...candles.map((c) => c.high)) : currentPrice * 1.03), [candles, currentPrice])
  const low24h = useMemo(() => (candles.length ? Math.min(...candles.map((c) => c.low)) : currentPrice * 0.97), [candles, currentPrice])

  useEffect(() => {
    const onVis = (): void => setIsVisible(document.visibilityState === 'visible')
    onVis()
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    if (!isVisible) return
    void fetchMarketDataClient(false).then(setSnapshot).catch(() => {})
  }, [isVisible])

  useEffect(() => {
    let cancelled = false
    void fetchPairKlines(validSymbol, activeInterval, coinInfo?.price ?? 2500, coinInfo?.change24h ?? 1.2).then((k) => {
      if (!cancelled) setCandles(k)
    })
    return () => { cancelled = true }
  }, [validSymbol, activeInterval, coinInfo?.price, coinInfo?.change24h])

  // Single WebSocket connection ONLY while page is visible
  useEffect(() => {
    if (!isVisible || typeof WebSocket === 'undefined') {
      setWsConnected(false)
      return
    }
    const streamSymbol = `${validSymbol.toLowerCase()}usdt`
    let ws: WebSocket | null = null
    try {
      ws = new WebSocket(`wss://stream.binance.com:9443/ws/${streamSymbol}@kline_${activeInterval}`)
      ws.onopen = () => setWsConnected(true)
      ws.onclose = () => setWsConnected(false)
      ws.onerror = () => setWsConnected(false)
      ws.onmessage = (evt) => {
        try {
          const k = JSON.parse(evt.data)?.k
          if (!k) return
          const liveCandle: KlineCandle = {
            time: Math.floor(k.t / 1000),
            open: parseFloat(k.o),
            high: parseFloat(k.h),
            low: parseFloat(k.l),
            close: parseFloat(k.c),
            volume: parseFloat(k.v),
          }
          setCandles((prev) => {
            if (prev.length === 0) return [liveCandle]
            const last = prev[prev.length - 1]
            return last.time === liveCandle.time ? [...prev.slice(0, -1), liveCandle] : [...prev.slice(1), liveCandle]
          })
        } catch {}
      }
    } catch {
      setWsConnected(false)
    }
    return () => {
      if (ws) ws.close()
      setWsConnected(false)
    }
  }, [validSymbol, activeInterval, isVisible])

  const filteredSymbols = useMemo(() => {
    const q = symbolSearch.trim().toUpperCase()
    return q ? MARKET_SYMBOL_ALLOWLIST.filter((s) => s.includes(q)) : MARKET_SYMBOL_ALLOWLIST
  }, [symbolSearch])

  const latestRsi = useMemo(() => {
    const r = calculateRSI(candles.map((c) => c.close), 14)
    return r[r.length - 1] ? Number(r[r.length - 1]!.toFixed(1)) : 50
  }, [candles])

  const handleIntervalClick = (iv: MarketInterval): void => {
    setActiveInterval(iv)
    onSelectInterval?.(iv)
  }

  return (
    <div className="space-y-4 w-full max-w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
            <input
              type="search"
              value={symbolSearch}
              onChange={(e) => setSymbolSearch(e.target.value)}
              placeholder="Filter symbol..."
              className="pl-8 pr-2.5 py-1 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 w-36 focus:outline-none focus:border-sky-500"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-0.5">
            {filteredSymbols.slice(0, 10).map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => onSelectSymbol?.(sym)}
                className={`px-2.5 py-1 rounded text-xs font-mono font-semibold cursor-pointer ${
                  sym === validSymbol ? 'bg-sky-400 text-slate-950' : 'bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {sym}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5">
            {MARKET_INTERVALS.map((iv) => (
              <button
                key={iv}
                type="button"
                onClick={() => handleIntervalClick(iv)}
                className={`px-2 py-1 text-[11px] font-mono rounded cursor-pointer ${
                  activeInterval === iv ? 'bg-sky-500/20 text-sky-300 font-bold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {iv}
              </button>
            ))}
          </div>
          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono border ${wsConnected ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-slate-950 text-slate-400 border-slate-800'}`}>
            <Radio className="w-3 h-3" />
            <span>{wsConnected ? 'WS Live' : isVisible ? 'Snapshot' : 'WS Paused'}</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2 space-y-4">
          <MarketCandlestickChart candles={candles} symbol={validSymbol} />
          <MarketAiExplainBox
            contextTitle={`${validSymbol}/USDT (${activeInterval})`}
            publicMetrics={{
              price: Number(currentPrice.toFixed(4)),
              change24hPct: Number(change24h.toFixed(2)),
              high24h: Number(high24h.toFixed(4)),
              low24h: Number(low24h.toFixed(4)),
              rsi14: latestRsi,
              volumeUsd: Math.round(volume24h),
            }}
          />
        </div>
        <MarketOrderbookSidebar symbol={validSymbol} price={currentPrice} change24h={change24h} high24h={high24h} low24h={low24h} volume24h={volume24h} />
      </div>
    </div>
  )
}

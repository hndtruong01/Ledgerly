// components/markets/market-pair-detail.tsx — Pair detail view with symbol picker, intervals, Lightweight Charts, 1h/4h/1d Confluence, Historical Log, Backtest tab, and AI Explain
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { History, LineChart, Radio, Search } from 'lucide-react'
import { MarketAiExplainBox } from '@/components/markets/market-ai-explain-box'
import { MarketBacktestTab } from '@/components/markets/market-backtest-tab'
import { MarketCandlestickChart } from '@/components/markets/market-candlestick-chart'
import { MarketConfluencePanel } from '@/components/markets/market-confluence-panel'
import { MarketOrderbookSidebar } from '@/components/markets/market-orderbook-sidebar'
import { calculateRSI, type KlineCandle } from '@/lib/indicators'
import { fetchMarketDataClient, getLatestMarketSnapshot, type MarketApiResponse } from '@/lib/market-client'
import { buildMultiTimeframeConfluence } from '@/lib/market-confluence'
import { fetchPairKlines, MARKET_SYMBOL_ALLOWLIST, normalizeMarketSymbol } from '@/lib/markets-data'
import { MARKET_INTERVALS, type MarketInterval } from '@/lib/url-state/markets-url'

interface MarketPairDetailProps {
  symbol: string
  interval?: MarketInterval
  initialDetailTab?: 'chart' | 'backtest'
  onSelectSymbol?: (sym: string) => void
  onSelectInterval?: (interval: MarketInterval) => void
}

export const MarketPairDetail = ({
  symbol,
  interval = '1h',
  initialDetailTab = 'chart',
  onSelectSymbol,
  onSelectInterval,
}: MarketPairDetailProps): React.ReactElement => {
  const validSymbol = normalizeMarketSymbol(symbol)
  const [detailTab, setDetailTab] = useState<'chart' | 'backtest'>(initialDetailTab)
  const [activeInterval, setActiveInterval] = useState<MarketInterval>(interval)
  const [symbolSearch, setSymbolSearch] = useState<string>('')
  const [snapshot, setSnapshot] = useState<MarketApiResponse | null>(() => getLatestMarketSnapshot())
  const [candles, setCandles] = useState<KlineCandle[]>([])
  const [candles1h, setCandles1h] = useState<KlineCandle[]>([])
  const [candles4h, setCandles4h] = useState<KlineCandle[]>([])
  const [candles1d, setCandles1d] = useState<KlineCandle[]>([])
  const [selectedCandleTimes, setSelectedCandleTimes] = useState<number[]>([])
  const [wsConnected, setWsConnected] = useState<boolean>(false)
  const [isVisible, setIsVisible] = useState<boolean>(true)

  const coinInfo = useMemo(() => snapshot?.coins.find((c) => c.symbol === validSymbol) ?? null, [snapshot, validSymbol])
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
    const fbPrice = coinInfo?.price ?? 2500, fbChange = coinInfo?.change24h ?? 1.2
    void Promise.all([
      fetchPairKlines(validSymbol, activeInterval, fbPrice, fbChange),
      fetchPairKlines(validSymbol, '1h', fbPrice, fbChange),
      fetchPairKlines(validSymbol, '4h', fbPrice, fbChange),
      fetchPairKlines(validSymbol, '1d', fbPrice, fbChange),
    ]).then(([kActive, k1h, k4h, k1d]) => {
      if (cancelled) return
      setCandles(kActive); setCandles1h(k1h); setCandles4h(k4h); setCandles1d(k1d); setSelectedCandleTimes([])
    })
    return () => { cancelled = true }
  }, [validSymbol, activeInterval, coinInfo?.price, coinInfo?.change24h])

  useEffect(() => {
    if (!isVisible || typeof WebSocket === 'undefined') { setWsConnected(false); return }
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
          const live: KlineCandle = {
            time: Math.floor(k.t / 1000), open: parseFloat(k.o), high: parseFloat(k.h),
            low: parseFloat(k.l), close: parseFloat(k.c), volume: parseFloat(k.v),
          }
          setCandles((prev) => {
            if (prev.length === 0) return [live]
            return prev[prev.length - 1].time === live.time ? [...prev.slice(0, -1), live] : [...prev.slice(1), live]
          })
        } catch {}
      }
    } catch { setWsConnected(false) }
    return () => { if (ws) ws.close(); setWsConnected(false) }
  }, [validSymbol, activeInterval, isVisible])

  const filteredSymbols = useMemo(() => {
    const q = symbolSearch.trim().toUpperCase()
    return q ? MARKET_SYMBOL_ALLOWLIST.filter((s) => s.includes(q)) : MARKET_SYMBOL_ALLOWLIST
  }, [symbolSearch])

  const confluenceAiMetrics = useMemo(() => {
    const r = calculateRSI(candles.map((c) => c.close), 14)
    const latestRsi = r[r.length - 1] ? Number(r[r.length - 1]!.toFixed(1)) : 50
    const rows = buildMultiTimeframeConfluence(candles1h, candles4h, candles1d)
    return {
      price: Number(currentPrice.toFixed(4)),
      change24hPct: Number(change24h.toFixed(2)),
      rsi14: latestRsi,
      volumeUsd: Math.round(volume24h),
      confluence1h: rows.map((x) => x.state1h).join('; ') || 'loading',
      confluence4h: rows.map((x) => x.state4h).join('; ') || 'loading',
      confluence1d: rows.map((x) => x.state1d).join('; ') || 'loading',
    }
  }, [candles, candles1h, candles4h, candles1d, currentPrice, change24h, volume24h])

  const handleSelectCandleTime = useCallback((unixSec: number): void => {
    setSelectedCandleTimes((prev) => [unixSec, ...prev.filter((t) => t !== unixSec)].slice(0, 8))
  }, [])

  return (
    <div className="space-y-4 w-full max-w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5 sm:top-2" />
            <input
              type="search"
              value={symbolSearch}
              onChange={(e) => setSymbolSearch(e.target.value)}
              placeholder="Filter symbol..."
              className="pl-8 pr-2.5 py-1 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 w-36 focus:outline-none focus:border-sky-500"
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
            <button
              type="button"
              onClick={() => setDetailTab('chart')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded cursor-pointer ${
                detailTab === 'chart' ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LineChart className="w-3.5 h-3.5" />
              <span>Chart &amp; Confluence</span>
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('backtest')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded cursor-pointer ${
                detailTab === 'backtest' ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Backtest</span>
            </button>
          </div>

          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5">
            {MARKET_INTERVALS.map((iv) => (
              <button
                key={iv}
                type="button"
                onClick={() => { setActiveInterval(iv); onSelectInterval?.(iv) }}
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

      {detailTab === 'backtest' ? (
        <MarketBacktestTab symbol={validSymbol} interval={activeInterval} candles={candles} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 space-y-4">
            <MarketCandlestickChart candles={candles} symbol={validSymbol} onSelectCandleTime={handleSelectCandleTime} />
            <MarketConfluencePanel
              symbol={validSymbol} activeInterval={activeInterval} candlesActive={candles}
              candles1h={candles1h} candles4h={candles4h} candles1d={candles1d}
              selectedCandleTimes={selectedCandleTimes} onSelectCandleTime={handleSelectCandleTime}
              onClearHistoricalLog={() => setSelectedCandleTimes([])}
            />
            <MarketAiExplainBox contextTitle={`${validSymbol}/USDT (${activeInterval}) & 1h/4h/1d Confluence`} publicMetrics={confluenceAiMetrics} />
          </div>
          <MarketOrderbookSidebar symbol={validSymbol} price={currentPrice} change24h={change24h} high24h={high24h} low24h={low24h} volume24h={volume24h} />
        </div>
      )}
    </div>
  )
}

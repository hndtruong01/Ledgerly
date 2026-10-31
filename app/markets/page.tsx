// app/markets/page.tsx — Markets hub with URL-synced tabs: Overview, Chart, Backtest, Analysis, Watchlist, and Alerts
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, BarChart2, Bell, History, LineChart, Star } from 'lucide-react'
import { MarketAlertsTab } from '@/components/markets/market-alerts-tab'
import { MarketAnalysisTab } from '@/components/markets/market-analysis-tab'
import { MarketOverviewTab } from '@/components/markets/market-overview-tab'
import { MarketPairDetail } from '@/components/markets/market-pair-detail'
import { MarketWatchlistTab } from '@/components/markets/market-watchlist-tab'
import { fetchMarketDataClient, subscribeMarketSnapshot, type MarketApiResponse, type MarketCoinItem } from '@/lib/market-client'
import { useMarketsUrlState, type MarketsTab } from '@/lib/url-state/markets-url'

const TAB_ITEMS: Array<{ id: MarketsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: BarChart2 },
  { id: 'chart', label: 'Chart', icon: LineChart },
  { id: 'backtest', label: 'Backtest', icon: History },
  { id: 'analysis', label: 'Analysis', icon: Activity },
  { id: 'watchlist', label: 'Watchlist', icon: Star },
  { id: 'alerts', label: 'Alerts', icon: Bell },
]

export default function MarketsPage(): React.ReactElement {
  const { state, setTab, setSymbol, setIntervalVal } = useMarketsUrlState()
  const [snapshot, setSnapshot] = useState<MarketApiResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  const refreshMarket = useCallback(async (force: boolean): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const snap = await fetchMarketDataClient(force)
      setSnapshot(snap)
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
    void refreshMarket(false)
    return unsub
  }, [refreshMarket])

  const coins: MarketCoinItem[] = snapshot?.coins ?? []

  return (
    <main className="max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-100 tracking-tight">Markets Hub</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Top 20 spot pairs, candlestick technicals (TradingView Lightweight Charts™), 1h/4h/1d confluence, historical backtest, and macro correlations
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300">{error}</div>
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-800/80">
        {TAB_ITEMS.map((tab) => {
          const Icon = tab.icon
          const active = state.tab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-t-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer shrink-0 ${
                active
                  ? 'bg-slate-900 text-sky-400 border-t border-x border-slate-800'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {state.tab === 'overview' && (
        <MarketOverviewTab
          snapshot={snapshot}
          isLoading={loading}
          onRefresh={() => void refreshMarket(true)}
          onOpenChartForSymbol={(sym) => {
            setSymbol(sym)
            setTab('chart')
          }}
        />
      )}

      {state.tab === 'chart' && (
        <MarketPairDetail
          key="chart-view"
          symbol={state.symbol}
          interval={state.interval}
          initialDetailTab="chart"
          onSelectSymbol={(sym) => setSymbol(sym)}
          onSelectInterval={(iv) => setIntervalVal(iv)}
        />
      )}

      {state.tab === 'backtest' && (
        <MarketPairDetail
          key="backtest-view"
          symbol={state.symbol}
          interval={state.interval}
          initialDetailTab="backtest"
          onSelectSymbol={(sym) => setSymbol(sym)}
          onSelectInterval={(iv) => setIntervalVal(iv)}
        />
      )}

      {state.tab === 'analysis' && (
        <MarketAnalysisTab
          coins={coins}
          source={snapshot?.source ?? 'Binance'}
          stale={Boolean(snapshot?.stale)}
        />
      )}

      {state.tab === 'watchlist' && <MarketWatchlistTab coins={coins} />}

      {state.tab === 'alerts' && <MarketAlertsTab coins={coins} />}
    </main>
  )
}

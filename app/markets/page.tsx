// app/markets/page.tsx — Markets hub with Overview, Chart, Backtest, Analysis, Watchlist, and Alerts tabs
'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { BarChart2, Bell, LineChart, ListFilter, Star, TrendingUp } from 'lucide-react'
import { MarketAlertsTab } from '@/components/markets/market-alerts-tab'
import { MarketAnalysisTab } from '@/components/markets/market-analysis-tab'
import { MarketOverviewTab } from '@/components/markets/market-overview-tab'
import { MarketPairDetail } from '@/components/markets/market-pair-detail'
import { MarketWatchlistTab } from '@/components/markets/market-watchlist-tab'
import {
  fetchMarketDataClient,
  getLatestMarketSnapshot,
  type MarketApiResponse,
  subscribeMarketSnapshot,
} from '@/lib/market-client'
import { type MarketsTab, useMarketsUrlState } from '@/lib/url-state/markets-url'

const TAB_ITEMS: ReadonlyArray<{ id: MarketsTab; label: string; Icon: typeof TrendingUp }> = [
  { id: 'overview', label: 'Overview', Icon: TrendingUp },
  { id: 'chart', label: 'Pair Chart', Icon: LineChart },
  { id: 'backtest', label: 'Backtest', Icon: ListFilter },
  { id: 'analysis', label: 'Analysis', Icon: BarChart2 },
  { id: 'watchlist', label: 'Watchlist', Icon: Star },
  { id: 'alerts', label: 'Alerts', Icon: Bell },
]

export default function MarketsPage(): React.ReactElement {
  const { state, setTab, setSymbol, setIntervalVal } = useMarketsUrlState()
  const [snapshot, setSnapshot] = useState<MarketApiResponse | null>(() => getLatestMarketSnapshot())
  const [isLoading, setIsLoading] = useState<boolean>(false)

  const handleRefresh = useCallback(async (force = true): Promise<void> => {
    setIsLoading(true)
    try {
      const next = await fetchMarketDataClient(force)
      if (next) setSnapshot(next)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const unsub = subscribeMarketSnapshot((next) => setSnapshot(next))
    if (!getLatestMarketSnapshot()) {
      void handleRefresh(false)
    }
    return unsub
  }, [handleRefresh])

  const handleOpenChartForSymbol = useCallback(
    (sym: string): void => {
      setSymbol(sym)
      setTab('chart')
    },
    [setSymbol, setTab],
  )

  const coins = snapshot?.coins ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-100">Markets &amp; Technical Backtesting</h1>
          <p className="text-xs text-slate-400">
            20-pair USDT spot allowlist, multi-timeframe confluence, and historical backtesting (descriptive only, not financial advice)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-1">
          {TAB_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                state.tab === id
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {state.tab === 'overview' && (
        <MarketOverviewTab
          snapshot={snapshot}
          isLoading={isLoading}
          onRefresh={() => void handleRefresh(true)}
          onOpenChartForSymbol={handleOpenChartForSymbol}
        />
      )}
      {(state.tab === 'chart' || state.tab === 'backtest') && (
        <MarketPairDetail
          symbol={state.symbol}
          interval={state.interval}
          initialDetailTab={state.tab === 'backtest' ? 'backtest' : 'chart'}
          onSelectSymbol={setSymbol}
          onSelectInterval={setIntervalVal}
        />
      )}
      {state.tab === 'analysis' && (
        <MarketAnalysisTab
          coins={coins}
          source={snapshot?.source ?? 'binance'}
          stale={Boolean(snapshot?.stale)}
        />
      )}
      {state.tab === 'watchlist' && <MarketWatchlistTab coins={coins} />}
      {state.tab === 'alerts' && <MarketAlertsTab coins={coins} />}
    </div>
  )
}

// components/markets/market-backtest-tab.tsx — Read-only Historical Backtest tab for MA Crossover, RSI Mean Reversion, MACD Crossover, and RSI Divergence (with/without volume confirmation)
'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, AlertTriangle, History } from 'lucide-react'
import {
  BacktestCollapsibleParams,
  BacktestDataRangeBar,
  DEFAULT_BACKTEST_CONFIG,
  VsBuyAndHoldIndicator,
} from '@/components/markets/market-backtest-controls'
import { SortableColumnHeader, useSortableTable } from '@/components/ui/sortable-table'
import type { KlineCandle } from '@/lib/indicators'
import {
  type BacktestConfig,
  type BacktestStrategyResult,
  runAllHistoricalBacktests,
} from '@/lib/market-backtest'
import { type BacktestDataRange, fetchBacktestKlines } from '@/lib/markets-data'
import { compareNumbers, compareStrings, type SortColumnComparatorMap } from '@/lib/sortable-table'
import { MARKET_INTERVALS, type MarketInterval } from '@/lib/url-state/markets-url'

interface MarketBacktestTabProps {
  symbol: string
  interval: string
  candles: KlineCandle[]
}

type BacktestSortColumn =
  | 'strategy'
  | 'trades'
  | 'winRate'
  | 'avgReturn'
  | 'maxDrawdown'
  | 'totalReturn'
  | 'buyAndHold'
  | 'vsBuyAndHold'

const BACKTEST_COMPARATORS: SortColumnComparatorMap<BacktestStrategyResult, BacktestSortColumn> = {
  strategy: (a, b) => compareStrings(a.strategyName, b.strategyName),
  trades: (a, b) => compareNumbers(a.tradesCount, b.tradesCount),
  winRate: (a, b) => compareNumbers(a.winRatePct, b.winRatePct),
  avgReturn: (a, b) => compareNumbers(a.avgReturnPct, b.avgReturnPct),
  maxDrawdown: (a, b) => compareNumbers(a.maxDrawdownPct, b.maxDrawdownPct),
  totalReturn: (a, b) => compareNumbers(a.totalReturnPct, b.totalReturnPct),
  buyAndHold: (a, b) => compareNumbers(a.buyAndHoldReturnPct, b.buyAndHoldReturnPct),
  vsBuyAndHold: (a, b) => compareNumbers(a.vsBuyAndHoldPct, b.vsBuyAndHoldPct),
}

const isMarketInterval = (val: string): val is MarketInterval =>
  MARKET_INTERVALS.some((iv) => iv === val)

export const MarketBacktestTab = ({ symbol, interval, candles }: MarketBacktestTabProps): React.ReactElement => {
  const [config, setConfig] = useState<BacktestConfig>(DEFAULT_BACKTEST_CONFIG)
  const [dataRange, setDataRange] = useState<BacktestDataRange>('200')
  const [extendedCandles, setExtendedCandles] = useState<KlineCandle[] | null>(null)
  const [loadingRange, setLoadingRange] = useState<boolean>(false)

  useEffect(() => {
    if (dataRange === '200') {
      setExtendedCandles(null)
      setLoadingRange(false)
      return
    }
    let cancelled = false
    setLoadingRange(true)
    const validInterval: MarketInterval = isMarketInterval(interval) ? interval : '1h'
    const fallbackPrice = candles[candles.length - 1]?.close ?? 2500
    void fetchBacktestKlines(symbol, validInterval, dataRange, fallbackPrice, 1.2)
      .then((fetched) => {
        if (!cancelled) setExtendedCandles(fetched)
      })
      .finally(() => {
        if (!cancelled) setLoadingRange(false)
      })
    return () => {
      cancelled = true
    }
  }, [symbol, interval, dataRange, candles])

  const activeCandles = dataRange === '200' || !extendedCandles ? candles : extendedCandles
  const results = useMemo(() => runAllHistoricalBacktests(activeCandles, config), [activeCandles, config])
  const lowSampleStrategies = useMemo(() => results.filter((r) => r.tradesCount < 20), [results])

  const { sortedRows, sortState, toggleSort } = useSortableTable<BacktestStrategyResult, BacktestSortColumn>({
    rows: results,
    comparators: BACKTEST_COMPARATORS,
    defaultSort: { column: 'totalReturn', direction: 'desc' },
  })

  const periodSpanText = useMemo(() => {
    if (activeCandles.length < 2) return 'Insufficient cached klines'
    const start = new Date(activeCandles[0].time * 1000).toLocaleDateString()
    const end = new Date(activeCandles[activeCandles.length - 1].time * 1000).toLocaleDateString()
    return `${start} – ${end}`
  }, [activeCandles])

  const updateField = (key: Exclude<keyof BacktestConfig, 'includeEngulfingStrategy'>, raw: string): void => {
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return
    const nextVal = key === 'engulfingMinBodyRatio' ? Math.max(1, Math.min(2, Number(parsed.toFixed(2)))) : Math.max(1, Math.round(parsed))
    setConfig((prev) => ({ ...prev, [key]: nextVal }))
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-slate-300 shrink-0" />
          <strong className="text-sm sm:text-base font-bold text-slate-100">
            Historical backtest — past performance only, not predictive
          </strong>
        </div>
        <span className="text-xs font-mono text-slate-400 bg-slate-950 px-2.5 py-1 rounded border border-slate-800">
          {symbol}/USDT · {activeCandles.length.toLocaleString()} {interval} candles ({periodSpanText})
        </span>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
        <AlertCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
        <p>
          <strong>Methodological Disclaimer:</strong> Even well-known technical strategies frequently fail backtests, experience steep drawdowns, or underperform passive buy-and-hold when market regimes shift, volatility compresses, or transaction costs and slippage are encountered. These historical metrics are computed strictly over cached klines for educational inspection and carry zero predictive validity.
        </p>
      </div>

      <BacktestDataRangeBar
        range={dataRange}
        onSelectRange={setDataRange}
        loading={loadingRange}
        sampleCandleCount={activeCandles.length}
        interval={interval}
        periodSpanText={periodSpanText}
      />

      <BacktestCollapsibleParams
        config={config}
        onUpdateField={updateField}
        onToggleEngulfing={(enabled) => setConfig((prev) => ({ ...prev, includeEngulfingStrategy: enabled }))}
        onReset={() => setConfig(DEFAULT_BACKTEST_CONFIG)}
      />

      {lowSampleStrategies.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-2.5 flex items-start gap-2 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold">Sample too small for meaningful conclusions:</strong>{' '}
            {lowSampleStrategies.length} of {results.length} strategy rows produced fewer than 20 completed trades over the current {activeCandles.length.toLocaleString()}-candle sample ({lowSampleStrategies.map((s) => `${s.strategyName}: ${s.tradesCount}`).join(', ')}). Consider selecting <strong>1,000 candles</strong> or <strong>Full available history</strong> above to expand the historical sample.
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/90 font-sans">
              <SortableColumnHeader column="strategy" label="Strategy" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
              <SortableColumnHeader column="trades" label="Trades" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
              <SortableColumnHeader column="winRate" label="Win Rate" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
              <SortableColumnHeader column="avgReturn" label="Avg Return / Trade" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
              <SortableColumnHeader column="maxDrawdown" label="Max Drawdown" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
              <SortableColumnHeader column="totalReturn" label="Total Return" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
              <SortableColumnHeader column="buyAndHold" label="Buy & Hold" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
              <SortableColumnHeader column="vsBuyAndHold" label="vs Buy & Hold" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-slate-200">
            {sortedRows.map((r) => {
              const isSmallSample = r.tradesCount < 20
              return (
                <tr key={r.id} className="hover:bg-slate-900/50">
                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-100 font-sans">{r.strategyName}</span>
                      {r.volumeConfirmationLabel && (
                        <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] text-slate-300 font-mono">
                          Volume Filter: {r.volumeConfirmationLabel} 20-SMA confirmation
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 font-sans mt-0.5">{r.ruleDescription}</div>
                    {isSmallSample && (
                      <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-[10px] font-sans font-medium text-amber-300">
                        <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                        <span>Sample too small for meaningful conclusions ({r.tradesCount} trades &lt; 20)</span>
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={isSmallSample ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
                      {r.tradesCount}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">{r.winRatePct.toFixed(1)}%</td>
                  <td className="py-2.5 px-3">{r.avgReturnPct >= 0 ? '+' : ''}{r.avgReturnPct.toFixed(2)}%</td>
                  <td className="py-2.5 px-3">-{r.maxDrawdownPct.toFixed(2)}%</td>
                  <td className="py-2.5 px-3 font-semibold">{r.totalReturnPct >= 0 ? '+' : ''}{r.totalReturnPct.toFixed(2)}%</td>
                  <td className="py-2.5 px-3 text-slate-300">{r.buyAndHoldReturnPct >= 0 ? '+' : ''}{r.buyAndHoldReturnPct.toFixed(2)}%</td>
                  <td className="py-2.5 px-3">
                    <VsBuyAndHoldIndicator valuePct={r.vsBuyAndHoldPct} />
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

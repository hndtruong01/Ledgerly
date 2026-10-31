// components/markets/market-backtest-tab.tsx — Read-only Historical Backtest tab for MA Crossover, RSI Mean Reversion, MACD Crossover, and RSI Divergence (with/without volume confirmation)
'use client'

import { useMemo, useState } from 'react'
import { AlertCircle, History, RotateCcw } from 'lucide-react'
import { SortableColumnHeader, useSortableTable } from '@/components/ui/sortable-table'
import type { KlineCandle } from '@/lib/indicators'
import {
  type BacktestConfig,
  type BacktestStrategyResult,
  DEFAULT_BACKTEST_CONFIG,
  runAllHistoricalBacktests,
} from '@/lib/market-backtest'
import { compareNumbers, compareStrings, type SortColumnComparatorMap } from '@/lib/sortable-table'

interface MarketBacktestTabProps {
  symbol: string
  interval: string
  candles: KlineCandle[]
}

type BacktestSortColumn =
  | 'strategy'
  | 'volumeFilter'
  | 'trades'
  | 'winRate'
  | 'avgReturn'
  | 'maxDrawdown'
  | 'totalReturn'
  | 'buyAndHold'
  | 'vsBuyAndHold'

const BACKTEST_COMPARATORS: SortColumnComparatorMap<BacktestStrategyResult, BacktestSortColumn> = {
  strategy: (a, b) => compareStrings(a.strategyName, b.strategyName),
  volumeFilter: (a, b) => compareStrings(a.volumeConfirmationLabel ?? '', b.volumeConfirmationLabel ?? ''),
  trades: (a, b) => compareNumbers(a.tradesCount, b.tradesCount),
  winRate: (a, b) => compareNumbers(a.winRatePct, b.winRatePct),
  avgReturn: (a, b) => compareNumbers(a.avgReturnPct, b.avgReturnPct),
  maxDrawdown: (a, b) => compareNumbers(a.maxDrawdownPct, b.maxDrawdownPct),
  totalReturn: (a, b) => compareNumbers(a.totalReturnPct, b.totalReturnPct),
  buyAndHold: (a, b) => compareNumbers(a.buyAndHoldReturnPct, b.buyAndHoldReturnPct),
  vsBuyAndHold: (a, b) => compareNumbers(a.vsBuyAndHoldPct, b.vsBuyAndHoldPct),
}

const PARAM_FIELDS: Array<{ key: keyof BacktestConfig; label: string; min: number; max: number }> = [
  { key: 'maShortPeriod', label: 'MA Short', min: 2, max: 100 },
  { key: 'maLongPeriod', label: 'MA Long', min: 5, max: 180 },
  { key: 'rsiOversold', label: 'RSI Oversold', min: 5, max: 49 },
  { key: 'rsiOverbought', label: 'RSI Overbought', min: 51, max: 95 },
  { key: 'rsiMaPeriod', label: 'RSI Trend MA', min: 5, max: 100 },
  { key: 'rsiHoldingBars', label: 'Max Hold Bars', min: 2, max: 60 },
  { key: 'divergenceLookback', label: 'Div Lookback', min: 2, max: 25 },
]

export const MarketBacktestTab = ({ symbol, interval, candles }: MarketBacktestTabProps): React.ReactElement => {
  const [config, setConfig] = useState<BacktestConfig>(DEFAULT_BACKTEST_CONFIG)
  const results = useMemo(() => runAllHistoricalBacktests(candles, config), [candles, config])

  const { sortedRows, sortState, toggleSort } = useSortableTable<BacktestStrategyResult, BacktestSortColumn>({
    rows: results,
    comparators: BACKTEST_COMPARATORS,
    defaultSort: { column: 'totalReturn', direction: 'desc' },
  })

  const periodRangeText = useMemo(() => {
    if (candles.length < 2) return 'Insufficient cached klines'
    const start = new Date(candles[0].time * 1000).toLocaleDateString()
    const end = new Date(candles[candles.length - 1].time * 1000).toLocaleDateString()
    return `${candles.length} cached ${interval} candles (${start} – ${end})`
  }, [candles, interval])

  const updateField = (key: keyof BacktestConfig, raw: string): void => {
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return
    setConfig((prev) => ({ ...prev, [key]: Math.max(1, Math.round(parsed)) }))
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
          {symbol}/USDT · {periodRangeText}
        </span>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
        <AlertCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
        <p>
          <strong>Methodological Disclaimer:</strong> Even well-known technical strategies frequently fail backtests, experience steep drawdowns, or underperform passive buy-and-hold when market regimes shift, volatility compresses, or transaction costs and slippage are encountered. These historical metrics are computed strictly over already-cached klines for educational inspection and carry zero predictive validity.
        </p>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300">Strategy Parameters (Read-Only Historical Replay)</span>
          <button
            type="button"
            onClick={() => setConfig(DEFAULT_BACKTEST_CONFIG)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Defaults</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-[11px] font-mono">
          {PARAM_FIELDS.map((f) => (
            <label key={f.key} className="space-y-1 text-slate-400">
              <span>{f.label}</span>
              <input
                type="number"
                min={f.min}
                max={f.max}
                value={config[f.key]}
                onChange={(e) => updateField(f.key, e.target.value)}
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
              />
            </label>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/90 font-sans">
              <SortableColumnHeader column="strategy" label="Strategy" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
              <SortableColumnHeader column="volumeFilter" label="Volume Filter" sortState={sortState} onToggle={toggleSort} className="py-2.5 px-3" />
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
            {sortedRows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-900/50">
                <td className="py-2.5 px-3">
                  <div className="font-semibold text-slate-100 font-sans">{r.strategyName}</div>
                  <div className="text-[10px] text-slate-400 font-sans">{r.ruleDescription}</div>
                </td>
                <td className="py-2.5 px-3 text-slate-300">
                  {r.volumeConfirmationLabel ? (
                    <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px]">
                      {r.volumeConfirmationLabel} volume confirmation
                    </span>
                  ) : '—'}
                </td>
                <td className="py-2.5 px-3">{r.tradesCount}</td>
                <td className="py-2.5 px-3">{r.winRatePct.toFixed(1)}%</td>
                <td className="py-2.5 px-3">{r.avgReturnPct >= 0 ? '+' : ''}{r.avgReturnPct.toFixed(2)}%</td>
                <td className="py-2.5 px-3">-{r.maxDrawdownPct.toFixed(2)}%</td>
                <td className="py-2.5 px-3 font-semibold">{r.totalReturnPct >= 0 ? '+' : ''}{r.totalReturnPct.toFixed(2)}%</td>
                <td className="py-2.5 px-3 text-slate-300">{r.buyAndHoldReturnPct >= 0 ? '+' : ''}{r.buyAndHoldReturnPct.toFixed(2)}%</td>
                <td className="py-2.5 px-3 font-semibold text-slate-200">{r.vsBuyAndHoldPct >= 0 ? '+' : ''}{r.vsBuyAndHoldPct.toFixed(2)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

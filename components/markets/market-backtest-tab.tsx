// components/markets/market-backtest-tab.tsx — Read-only Historical Backtest tab for MA Crossover, RSI Mean Reversion, MACD Crossover, and RSI Divergence (with/without volume confirmation)
'use client'

import { useMemo, useState } from 'react'
import { AlertCircle, History, RotateCcw } from 'lucide-react'
import type { KlineCandle } from '@/lib/indicators'
import {
  type BacktestConfig,
  DEFAULT_BACKTEST_CONFIG,
  runAllHistoricalBacktests,
} from '@/lib/market-backtest'

interface MarketBacktestTabProps {
  symbol: string
  interval: string
  candles: KlineCandle[]
}

export const MarketBacktestTab = ({
  symbol,
  interval,
  candles,
}: MarketBacktestTabProps): React.ReactElement => {
  const [config, setConfig] = useState<BacktestConfig>(DEFAULT_BACKTEST_CONFIG)

  const results = useMemo(
    () => runAllHistoricalBacktests(candles, config),
    [candles, config]
  )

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
      {/* Bold Top Label */}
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

      {/* Plain Disclaimer */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
        <AlertCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
        <p>
          <strong>Methodological Disclaimer:</strong> Even well-known technical strategies frequently fail backtests, experience steep drawdowns, or underperform passive buy-and-hold when market regimes shift, volatility compresses, or transaction costs and slippage are encountered. These historical metrics are computed strictly over already-cached klines for educational inspection and carry zero predictive validity.
        </p>
      </div>

      {/* Configurable Strategy Parameters */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300">
            Strategy Parameters (Read-Only Historical Replay)
          </span>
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
          <label className="space-y-1 text-slate-400">
            <span>MA Short</span>
            <input
              type="number"
              min={2}
              max={100}
              value={config.maShortPeriod}
              onChange={(e) => updateField('maShortPeriod', e.target.value)}
              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </label>
          <label className="space-y-1 text-slate-400">
            <span>MA Long</span>
            <input
              type="number"
              min={5}
              max={180}
              value={config.maLongPeriod}
              onChange={(e) => updateField('maLongPeriod', e.target.value)}
              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </label>
          <label className="space-y-1 text-slate-400">
            <span>RSI Oversold</span>
            <input
              type="number"
              min={5}
              max={49}
              value={config.rsiOversold}
              onChange={(e) => updateField('rsiOversold', e.target.value)}
              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </label>
          <label className="space-y-1 text-slate-400">
            <span>RSI Overbought</span>
            <input
              type="number"
              min={51}
              max={95}
              value={config.rsiOverbought}
              onChange={(e) => updateField('rsiOverbought', e.target.value)}
              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </label>
          <label className="space-y-1 text-slate-400">
            <span>RSI Trend MA</span>
            <input
              type="number"
              min={5}
              max={100}
              value={config.rsiMaPeriod}
              onChange={(e) => updateField('rsiMaPeriod', e.target.value)}
              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </label>
          <label className="space-y-1 text-slate-400">
            <span>Max Hold Bars</span>
            <input
              type="number"
              min={2}
              max={60}
              value={config.rsiHoldingBars}
              onChange={(e) => updateField('rsiHoldingBars', e.target.value)}
              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </label>
          <label className="space-y-1 text-slate-400">
            <span>Div Lookback</span>
            <input
              type="number"
              min={2}
              max={25}
              value={config.divergenceLookback}
              onChange={(e) => updateField('divergenceLookback', e.target.value)}
              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </label>
        </div>
      </div>

      {/* Results Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/90 font-sans">
              <th className="py-2.5 px-3">Strategy</th>
              <th className="py-2.5 px-3">Volume Filter</th>
              <th className="py-2.5 px-3">Trades</th>
              <th className="py-2.5 px-3">Win Rate</th>
              <th className="py-2.5 px-3">Avg Return / Trade</th>
              <th className="py-2.5 px-3">Max Drawdown</th>
              <th className="py-2.5 px-3">Total Return</th>
              <th className="py-2.5 px-3">Buy &amp; Hold</th>
              <th className="py-2.5 px-3">vs Buy &amp; Hold</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-slate-200">
            {results.map((r) => (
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
                  ) : (
                    '—'
                  )}
                </td>
                <td className="py-2.5 px-3">{r.tradesCount}</td>
                <td className="py-2.5 px-3">{r.winRatePct.toFixed(1)}%</td>
                <td className="py-2.5 px-3">
                  {r.avgReturnPct >= 0 ? '+' : ''}{r.avgReturnPct.toFixed(2)}%
                </td>
                <td className="py-2.5 px-3">-{r.maxDrawdownPct.toFixed(2)}%</td>
                <td className="py-2.5 px-3 font-semibold">
                  {r.totalReturnPct >= 0 ? '+' : ''}{r.totalReturnPct.toFixed(2)}%
                </td>
                <td className="py-2.5 px-3 text-slate-300">
                  {r.buyAndHoldReturnPct >= 0 ? '+' : ''}{r.buyAndHoldReturnPct.toFixed(2)}%
                </td>
                <td className="py-2.5 px-3 font-semibold text-slate-200">
                  {r.vsBuyAndHoldPct >= 0 ? '+' : ''}{r.vsBuyAndHoldPct.toFixed(2)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// components/markets/market-backtest-controls.tsx — Data range selector, collapsible per-strategy parameter groups, and neutral vs Buy & Hold bar chip
'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp, Database, RotateCcw } from 'lucide-react'
import { type BacktestConfig, DEFAULT_BACKTEST_CONFIG } from '@/lib/market-backtest'
import type { BacktestDataRange } from '@/lib/markets-data'

interface StrategyParamGroup {
  id: 'ma' | 'rsi' | 'macd' | 'divergence' | 'engulfing'
  title: string
  summary: (cfg: BacktestConfig) => string
  fields: Array<{ key: Exclude<keyof BacktestConfig, 'includeEngulfingStrategy'>; label: string; min: number; max: number; step?: number }>
}

const STRATEGY_PARAM_GROUPS: StrategyParamGroup[] = [
  {
    id: 'ma',
    title: 'MA Crossover settings',
    summary: (cfg) => `SMA ${cfg.maShortPeriod} / ${cfg.maLongPeriod}`,
    fields: [
      { key: 'maShortPeriod', label: 'MA Short Period', min: 2, max: 100 },
      { key: 'maLongPeriod', label: 'MA Long Period', min: 5, max: 180 },
    ],
  },
  {
    id: 'rsi',
    title: 'RSI settings',
    summary: (cfg) => `OS ${cfg.rsiOversold} · OB ${cfg.rsiOverbought} · MA ${cfg.rsiMaPeriod} · Hold ${cfg.rsiHoldingBars}`,
    fields: [
      { key: 'rsiOversold', label: 'RSI Oversold', min: 5, max: 49 },
      { key: 'rsiOverbought', label: 'RSI Overbought', min: 51, max: 95 },
      { key: 'rsiMaPeriod', label: 'RSI Trend MA', min: 5, max: 100 },
      { key: 'rsiHoldingBars', label: 'Max Hold Bars', min: 2, max: 60 },
    ],
  },
  {
    id: 'macd',
    title: 'MACD settings',
    summary: (cfg) => `Fast ${cfg.macdFastPeriod} · Slow ${cfg.macdSlowPeriod} · EMA ${cfg.macdSignalPeriod}`,
    fields: [
      { key: 'macdFastPeriod', label: 'Fast EMA', min: 2, max: 50 },
      { key: 'macdSlowPeriod', label: 'Slow EMA', min: 5, max: 100 },
      { key: 'macdSignalPeriod', label: 'Smooth EMA', min: 2, max: 40 },
    ],
  },
  {
    id: 'divergence',
    title: 'Divergence settings',
    summary: (cfg) => `Lookback ${cfg.divergenceLookback} bars · Hold ${cfg.rsiHoldingBars} bars`,
    fields: [
      { key: 'divergenceLookback', label: 'Divergence Lookback (bars)', min: 2, max: 25 },
      { key: 'rsiHoldingBars', label: 'Max Hold Bars', min: 2, max: 60 },
    ],
  },
  {
    id: 'engulfing',
    title: 'Candlestick Pattern settings (Bullish/Bearish Engulfing)',
    summary: (cfg) => `${cfg.includeEngulfingStrategy !== false ? 'Enabled' : 'Disabled'} · Body ≥${(cfg.engulfingMinBodyRatio ?? 1.05).toFixed(2)}x · Trend ${cfg.engulfingTrendBars ?? 5}b`,
    fields: [
      { key: 'engulfingMinBodyRatio', label: 'Min Body Ratio', min: 1.0, max: 2.0, step: 0.05 },
      { key: 'engulfingTrendBars', label: 'Prior Trend Bars', min: 2, max: 20, step: 1 },
    ],
  },
]

const RANGE_OPTIONS: Array<{ value: BacktestDataRange; label: string }> = [
  { value: '200', label: '200 candles (default)' },
  { value: '1000', label: '1,000 candles' },
  { value: 'full', label: 'Full available history' },
]

export const BacktestDataRangeBar = ({
  range, onSelectRange, loading, sampleCandleCount, interval, periodSpanText,
}: {
  range: BacktestDataRange; onSelectRange: (next: BacktestDataRange) => void; loading: boolean
  sampleCandleCount: number; interval: string; periodSpanText: string
}): React.ReactElement => (
  <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs">
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
        <Database className="w-3.5 h-3.5 text-sky-400" />
        <span>Historical Data Range:</span>
      </span>
      <div className="inline-flex flex-wrap rounded-lg bg-slate-900 border border-slate-800 p-0.5 font-mono">
        {RANGE_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            disabled={loading}
            onClick={() => onSelectRange(opt.value)}
            className={`px-2.5 py-1 text-[11px] rounded cursor-pointer transition-colors ${
              range === opt.value ? 'bg-sky-500/20 text-sky-300 font-semibold border border-sky-500/30' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-300">
      <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-800">
        Resulting sample size: <strong>{sampleCandleCount.toLocaleString()}</strong> {interval} candles ({periodSpanText})
      </span>
      {loading && <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300">Fetching historical klines…</span>}
    </div>
  </div>
)

export const BacktestCollapsibleParams = ({
  config, onUpdateField, onToggleEngulfing, onReset,
}: {
  config: BacktestConfig
  onUpdateField: (key: Exclude<keyof BacktestConfig, 'includeEngulfingStrategy'>, raw: string) => void
  onToggleEngulfing?: (enabled: boolean) => void
  onReset: () => void
}): React.ReactElement => {
  const [openGroups, setOpenGroups] = useState<Record<StrategyParamGroup['id'], boolean>>({
    ma: true, rsi: false, macd: false, divergence: false, engulfing: true,
  })
  const toggleGroup = (id: StrategyParamGroup['id']): void => setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }))

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-slate-300">Strategy Parameters by Group (Read-Only Historical Replay)</span>
          <label className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-teal-500/40 bg-teal-950/30 text-[11px] text-teal-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.includeEngulfingStrategy !== false}
              onChange={(e) => onToggleEngulfing?.(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-teal-400 cursor-pointer"
            />
            <span>Include optional strategy: trade on Bullish/Bearish Engulfing</span>
          </label>
        </div>
        <button type="button" onClick={onReset} className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer">
          <RotateCcw className="w-3 h-3" /><span>Reset Defaults</span>
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {STRATEGY_PARAM_GROUPS.map((grp) => {
          const isOpen = openGroups[grp.id]
          return (
            <div key={grp.id} className="rounded-lg border border-slate-800/90 bg-slate-900/50 overflow-hidden">
              <button type="button" onClick={() => toggleGroup(grp.id)} className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-900/80 cursor-pointer">
                <span className="text-xs font-semibold text-slate-200">{grp.title}</span>
                <span className="inline-flex items-center gap-2 font-mono text-[11px] text-slate-400 shrink-0">
                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300">{grp.summary(config)}</span>
                  {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </span>
              </button>
              {isOpen && (
                <div className="px-3 pb-3 pt-1.5 border-t border-slate-800/70 grid grid-cols-1 min-[480px]:grid-cols-2 gap-2 text-[11px] font-mono">
                  {grp.fields.map((f) => (
                    <label key={`${grp.id}-${f.key}`} className="space-y-1 text-slate-400">
                      <span className="block truncate">{f.label}</span>
                      <input type="number" min={f.min} max={f.max} step={f.step ?? 1} value={config[f.key] ?? ''} onChange={(e) => onUpdateField(f.key, e.target.value)} className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-base sm:text-[11px] text-slate-200" />
                    </label>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export const VsBuyAndHoldIndicator = ({ valuePct }: { valuePct: number }): React.ReactElement => {
  const isPositive = valuePct >= 0
  const absSpan = Math.min(50, (Math.abs(valuePct) / 40) * 50)
  const chipClasses = isPositive ? 'bg-sky-500/15 border-sky-500/40 text-sky-200' : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
  const barColor = isPositive ? '#38bdf8' : '#f59e0b'

  return (
    <div className="inline-flex items-center gap-2 tabular-nums">
      <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${chipClasses}`}>
        {isPositive ? '+' : ''}{valuePct.toFixed(2)}%
      </span>
      <span
        className="relative inline-block w-14 h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden shrink-0"
        title={`Relative difference vs Buy & Hold: ${isPositive ? '+' : ''}${valuePct.toFixed(2)}% (neutral sign/magnitude scale)`}
      >
        <span className="absolute inset-y-0 left-1/2 w-px bg-slate-500 z-10" />
        <span className="absolute inset-y-0 rounded-full" style={{ left: isPositive ? '50%' : `${50 - absSpan}%`, width: `${Math.max(3, absSpan)}%`, backgroundColor: barColor }} />
      </span>
    </div>
  )
}

export { DEFAULT_BACKTEST_CONFIG }

// components/markets/market-candlestick-patterns-panel.tsx — Visible-range candlestick pattern recognition side panel with configurable numeric thresholds and empirical accuracy context
'use client'

import { useMemo, useState } from 'react'
import { BookOpen, ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react'
import {
  type CandlestickPatternSpan,
  type CandlestickPatternThresholds,
  DEFAULT_PATTERN_THRESHOLDS,
  type DetectedCandlestickPattern,
} from '@/lib/market-candlestick-patterns'
import { formatUsdPrice } from '@/lib/market-client'

interface MarketCandlestickPatternsPanelProps {
  patterns: DetectedCandlestickPattern[]
  visibleTimeRange: { fromTime: number; toTime: number } | null
  thresholds: CandlestickPatternThresholds
  onChangeThresholds: (next: CandlestickPatternThresholds) => void
  onSelectCandleTime?: (unixSec: number) => void
}

const SPAN_BADGE_CLASSES: Record<CandlestickPatternSpan, string> = {
  'single-candle': 'bg-slate-900 border-slate-700 text-slate-300',
  'two-candle': 'bg-cyan-950/60 border-cyan-500/40 text-cyan-200',
  'three-candle': 'bg-violet-950/60 border-violet-500/40 text-violet-200',
}

interface ThresholdFieldConfig {
  key: keyof CandlestickPatternThresholds
  label: string
  min: number
  max: number
  step: number
}

const THRESHOLD_FIELDS: ThresholdFieldConfig[] = [
  { key: 'dojiMaxBodyToRange', label: 'Doji Max Body/Range', min: 0.02, max: 0.25, step: 0.01 },
  { key: 'longWickMinToBody', label: 'Long Wick / Body Ratio', min: 1.5, max: 4.0, step: 0.1 },
  { key: 'oppWickMaxToRange', label: 'Opp. Wick Max / Range', min: 0.05, max: 0.3, step: 0.01 },
  { key: 'trendLookbackBars', label: 'Prior Trend Bars', min: 2, max: 20, step: 1 },
  { key: 'priorTrendMinChangePct', label: 'Prior Trend Min %', min: 0.1, max: 3.0, step: 0.1 },
  { key: 'engulfingMinBodyRatio', label: 'Engulfing Body Ratio', min: 1.0, max: 2.0, step: 0.05 },
  { key: 'starOuterMinBodyToRange', label: 'Star C1/C3 Body/Range', min: 0.35, max: 0.8, step: 0.05 },
  { key: 'soldiersMinBodyToRange', label: '3-Bar Min Body/Range', min: 0.4, max: 0.85, step: 0.05 },
]

export const MarketCandlestickPatternsPanel = ({
  patterns,
  visibleTimeRange,
  thresholds,
  onChangeThresholds,
  onSelectCandleTime,
}: MarketCandlestickPatternsPanelProps): React.ReactElement => {
  const [showConfig, setShowConfig] = useState<boolean>(false)
  const [spanFilter, setSpanFilter] = useState<'all' | CandlestickPatternSpan>('all')

  const visiblePatterns = useMemo(() => {
    const inRange = visibleTimeRange
      ? patterns.filter((p) => p.time >= visibleTimeRange.fromTime && p.time <= visibleTimeRange.toTime)
      : patterns
    const filtered = spanFilter === 'all' ? inRange : inRange.filter((p) => p.candleSpan === spanFilter)
    return [...filtered].sort((a, b) => b.time - a.time)
  }, [patterns, visibleTimeRange, spanFilter])

  const handleFieldChange = (key: keyof CandlestickPatternThresholds, raw: string, min: number, max: number): void => {
    const num = Number(raw)
    if (!Number.isFinite(num)) return
    const clamped = Math.max(min, Math.min(max, num))
    onChangeThresholds({ ...thresholds, [key]: Number(clamped.toFixed(2)) })
  }

  return (
    <aside className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-100">
              Candlestick Pattern Recognition (Visible Range)
            </h3>
            <p className="text-[10px] text-slate-400">
              Descriptive geometric detection only — no directional recommendation
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300 tabular-nums">
            {visiblePatterns.length} visible / {patterns.length} total
          </span>
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3 text-sky-400" />
            <span>Thresholds</span>
            {showConfig ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-2.5 flex items-start gap-2 text-[11px] text-slate-300 leading-relaxed">
        <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-slate-200">Published Reliability Context:</strong> Single-candle patterns show under ~55% historical accuracy in published empirical studies; two-candle patterns average ~63–65%; three-candle patterns reach ~66–78% with lower sample frequency.
        </div>
      </div>

      {showConfig && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 space-y-2 text-[11px] font-mono">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-sans font-semibold">Exact Geometric Thresholds</span>
            <button
              type="button"
              onClick={() => onChangeThresholds(DEFAULT_PATTERN_THRESHOLDS)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Reset</span>
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {THRESHOLD_FIELDS.map((f) => (
              <label key={f.key} className="space-y-0.5 text-slate-400">
                <span className="block truncate text-[10px]">{f.label}</span>
                <input
                  type="number"
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  value={thresholds[f.key]}
                  onChange={(e) => handleFieldChange(f.key, e.target.value, f.min, f.max)}
                  className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200 text-base sm:text-[11px]"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 text-[11px]">
        {(['all', 'single-candle', 'two-candle', 'three-candle'] as const).map((sp) => (
          <button
            key={sp}
            type="button"
            onClick={() => setSpanFilter(sp)}
            className={`px-2 py-0.5 rounded border font-mono cursor-pointer ${
              spanFilter === sp ? 'bg-sky-500/20 border-sky-500/40 text-sky-300' : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {sp === 'all' ? 'All Spans' : sp}
          </button>
        ))}
      </div>

      <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
        {visiblePatterns.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 font-mono">
            No candlestick patterns matched exact thresholds in the current visible chart range.
          </div>
        ) : (
          visiblePatterns.map((p) => (
            <div
              key={p.id}
              onClick={() => onSelectCandleTime?.(p.time)}
              className="rounded-lg border border-slate-800/90 bg-slate-950/80 p-2.5 hover:border-slate-700 cursor-pointer space-y-1 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-900 border border-slate-700" style={{ color: p.color }}>
                    {p.shortCode}
                  </span>
                  <strong className="text-xs font-semibold text-slate-100">{p.patternName}</strong>
                  <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${SPAN_BADGE_CLASSES[p.candleSpan]}`}>
                    {p.candleSpan}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {new Date(p.time * 1000).toLocaleString()} · {formatUsdPrice(p.price)}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-300">{p.geometrySummary}</div>
              <div className="text-[10px] text-slate-400 leading-snug">{p.historicalAccuracyNote}</div>
            </div>
          ))
        )}
      </div>
    </aside>
  )
}

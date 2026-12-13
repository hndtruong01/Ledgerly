// components/markets/market-candlestick-chart.tsx — TradingView Lightweight Charts candlestick, volume, MA/EMA/BB, RSI/MACD sub-panels, RSI Divergence, and Candlestick Pattern recognition
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { IChartApi } from 'lightweight-charts'
import { ChevronLeft, ChevronRight, MousePointerClick, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { MarketCandlestickPatternsPanel } from '@/components/markets/market-candlestick-patterns-panel'
import { calculateEMA, calculateMACD, calculateRSI, calculateSMA, type KlineCandle } from '@/lib/indicators'
import { buildLightweightChartDatasets, mountLightweightChartsGroup } from '@/lib/lwc-helpers'
import { type CandlestickPatternThresholds, DEFAULT_PATTERN_THRESHOLDS } from '@/lib/market-candlestick-patterns'
import { formatCompactVolume, formatUsdPrice } from '@/lib/market-client'

interface MarketCandlestickChartProps {
  candles: KlineCandle[]
  symbol: string
  onSelectCandleTime?: (unixSec: number) => void
}

export const MarketCandlestickChart = ({
  candles,
  onSelectCandleTime,
}: MarketCandlestickChartProps): React.ReactElement => {
  const [showMA, setShowMA] = useState<boolean>(true)
  const [showEMA, setShowEMA] = useState<boolean>(true)
  const [showBB, setShowBB] = useState<boolean>(false)
  const [showDiv, setShowDiv] = useState<boolean>(true)
  const [showPatterns, setShowPatterns] = useState<boolean>(true)
  const [showRSI, setShowRSI] = useState<boolean>(true)
  const [showMACD, setShowMACD] = useState<boolean>(true)
  const [hoverTime, setHoverTime] = useState<number | null>(null)
  const [patternThresholds, setPatternThresholds] = useState<CandlestickPatternThresholds>(DEFAULT_PATTERN_THRESHOLDS)
  const [visibleTimeRange, setVisibleTimeRange] = useState<{ fromTime: number; toTime: number } | null>(null)

  const mainContainerRef = useRef<HTMLDivElement | null>(null)
  const rsiContainerRef = useRef<HTMLDivElement | null>(null)
  const macdContainerRef = useRef<HTMLDivElement | null>(null)
  const mainChartRef = useRef<IChartApi | null>(null)

  const datasets = useMemo(
    () => buildLightweightChartDatasets(candles, 5, patternThresholds),
    [candles, patternThresholds]
  )
  const closes = useMemo(() => candles.map((c) => c.close), [candles])
  const sma20 = useMemo(() => calculateSMA(closes, 20), [closes])
  const ema25 = useMemo(() => calculateEMA(closes, 25), [closes])
  const rsi14 = useMemo(() => calculateRSI(closes, 14), [closes])
  const macdData = useMemo(() => calculateMACD(closes, 12, 26, 9), [closes])

  const activeIdx = useMemo(() => {
    if (candles.length === 0) return -1
    if (hoverTime === null) return candles.length - 1
    const found = candles.findIndex((c) => c.time === hoverTime)
    return found >= 0 ? found : candles.length - 1
  }, [candles, hoverTime])

  const activeCandle = activeIdx >= 0 ? candles[activeIdx] : undefined

  useEffect(() => {
    const mainEl = mainContainerRef.current
    if (!mainEl) return
    const { mainChart, cleanup } = mountLightweightChartsGroup({
      mainEl,
      rsiEl: rsiContainerRef.current,
      macdEl: macdContainerRef.current,
      datasets,
      showMA,
      showEMA,
      showBB,
      showDiv,
      showPatterns,
      showRSI,
      showMACD,
      onHoverTime: setHoverTime,
      onClickTime: onSelectCandleTime,
      onVisibleTimeRangeChange: setVisibleTimeRange,
    })
    mainChartRef.current = mainChart
    return () => {
      cleanup()
      mainChartRef.current = null
    }
  }, [datasets, showMA, showEMA, showBB, showDiv, showPatterns, showRSI, showMACD, onSelectCandleTime])

  const shiftLogicalRange = (deltaBars: number, zoomFactor = 1): void => {
    const chart = mainChartRef.current
    if (!chart) return
    const cur = chart.timeScale().getVisibleLogicalRange()
    if (!cur) return
    const span = Math.max(10, (cur.to - cur.from) * zoomFactor)
    const center = (cur.from + cur.to) / 2 + deltaBars
    chart.timeScale().setVisibleLogicalRange({ from: center - span / 2, to: center + span / 2 })
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button type="button" onClick={() => setShowMA((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showMA ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>MA(20)</button>
            <button type="button" onClick={() => setShowEMA((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showEMA ? 'bg-sky-500/20 border-sky-500/50 text-sky-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>EMA(25)</button>
            <button type="button" onClick={() => setShowBB((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showBB ? 'bg-violet-500/20 border-violet-500/50 text-violet-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>Bollinger</button>
            <button type="button" onClick={() => setShowRSI((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showRSI ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>RSI(14)</button>
            <button type="button" onClick={() => setShowMACD((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showMACD ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>MACD</button>
            <button type="button" onClick={() => setShowDiv((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showDiv ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>RSI Div ({datasets.divergenceMarkers.length})</button>
            <button type="button" onClick={() => setShowPatterns((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showPatterns ? 'bg-teal-500/20 border-teal-500/50 text-teal-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>Patterns ({datasets.detectedPatterns.length})</button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button type="button" onClick={() => shiftLogicalRange(-12, 1)} title="Pan Left" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => shiftLogicalRange(12, 1)} title="Pan Right" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => shiftLogicalRange(0, 0.75)} title="Zoom In" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomIn className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => shiftLogicalRange(0, 1.35)} title="Zoom Out" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomOut className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => mainChartRef.current?.timeScale().fitContent()} title="Reset View" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /></button>
          </div>
        </div>

        {activeCandle && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono bg-slate-950/90 px-3 py-1.5 rounded-lg border border-slate-800/80">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              <span className="text-slate-400">{new Date(activeCandle.time * 1000).toLocaleString()}</span>
              <span>O: <strong className="text-slate-200">{formatUsdPrice(activeCandle.open)}</strong></span>
              <span>H: <strong className="text-emerald-400">{formatUsdPrice(activeCandle.high)}</strong></span>
              <span>L: <strong className="text-rose-400">{formatUsdPrice(activeCandle.low)}</strong></span>
              <span>C: <strong className="text-sky-300">{formatUsdPrice(activeCandle.close)}</strong></span>
              <span>Vol: <strong className="text-slate-300">{formatCompactVolume(activeCandle.volume)}</strong></span>
              {showMA && sma20[activeIdx] != null && <span className="text-amber-300">MA20: {formatUsdPrice(sma20[activeIdx]!)}</span>}
              {showEMA && ema25[activeIdx] != null && <span className="text-sky-300">EMA25: {formatUsdPrice(ema25[activeIdx]!)}</span>}
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
              <MousePointerClick className="w-3 h-3 text-sky-400" />
              <span>Tap any candle to log indicator state</span>
            </span>
          </div>
        )}

        <div ref={mainContainerRef} className="w-full max-w-full rounded-lg overflow-hidden border border-slate-800/70 bg-slate-950 select-none" />

        {showRSI && (
          <div className="bg-slate-950/70 rounded-lg border border-slate-800/70 p-2 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>RSI (14) — Sub-panel</span>
              <span className="text-slate-200 font-bold">{rsi14[activeIdx] != null ? rsi14[activeIdx]!.toFixed(1) : '—'}</span>
            </div>
            <div ref={rsiContainerRef} className="w-full max-w-full overflow-hidden rounded select-none" />
          </div>
        )}

        {showMACD && (
          <div className="bg-slate-950/70 rounded-lg border border-slate-800/70 p-2 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>MACD (12, 26, 9) — Sub-panel</span>
              <span className="text-slate-200">MACD: {macdData[activeIdx]?.macd?.toFixed(2) ?? '—'} | Line: {macdData[activeIdx]?.signal?.toFixed(2) ?? '—'}</span>
            </div>
            <div ref={macdContainerRef} className="w-full max-w-full overflow-hidden rounded select-none" />
          </div>
        )}

        <p className="text-[10px] text-slate-500 font-mono">
          Chart engine: TradingView Lightweight Charts™ (v5.2.1, Apache-2.0 License).
        </p>
      </div>

      <MarketCandlestickPatternsPanel
        patterns={datasets.detectedPatterns}
        visibleTimeRange={visibleTimeRange}
        thresholds={patternThresholds}
        onChangeThresholds={setPatternThresholds}
        onSelectCandleTime={onSelectCandleTime}
      />
    </div>
  )
}

// components/markets/market-candlestick-chart.tsx — TradingView Lightweight Charts candlestick, volume, MA/EMA/BB, RSI/MACD sub-panels, and RSI Divergence annotations
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  type IChartApi,
  LineSeries,
  LineStyle,
} from 'lightweight-charts'
import { ChevronLeft, ChevronRight, MousePointerClick, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { calculateEMA, calculateMACD, calculateRSI, calculateSMA, type KlineCandle } from '@/lib/indicators'
import { buildLightweightChartDatasets, extractUnixSeconds } from '@/lib/lwc-helpers'
import { formatCompactVolume, formatUsdPrice } from '@/lib/market-client'

interface MarketCandlestickChartProps {
  candles: KlineCandle[]
  symbol: string
  onSelectCandleTime?: (unixSec: number) => void
}

const BASE_LAYOUT = {
  background: { type: ColorType.Solid, color: '#020617' },
  textColor: '#94a3b8',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  fontSize: 10,
}

const BASE_GRID = {
  vertLines: { color: '#0f172a' },
  horzLines: { color: '#1e293b' },
}

export const MarketCandlestickChart = ({
  candles,
  onSelectCandleTime,
}: MarketCandlestickChartProps): React.ReactElement => {
  const [showMA, setShowMA] = useState<boolean>(true)
  const [showEMA, setShowEMA] = useState<boolean>(true)
  const [showBB, setShowBB] = useState<boolean>(false)
  const [showDiv, setShowDiv] = useState<boolean>(true)
  const [showRSI, setShowRSI] = useState<boolean>(true)
  const [showMACD, setShowMACD] = useState<boolean>(true)
  const [hoverTime, setHoverTime] = useState<number | null>(null)

  const mainContainerRef = useRef<HTMLDivElement | null>(null)
  const rsiContainerRef = useRef<HTMLDivElement | null>(null)
  const macdContainerRef = useRef<HTMLDivElement | null>(null)
  const mainChartRef = useRef<IChartApi | null>(null)

  const datasets = useMemo(() => buildLightweightChartDatasets(candles, 5), [candles])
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

    const mainChart = createChart(mainEl, {
      width: mainEl.clientWidth || 720,
      height: 290,
      layout: BASE_LAYOUT,
      grid: BASE_GRID,
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#1e293b' },
      timeScale: { borderColor: '#1e293b', timeVisible: true, secondsVisible: false },
    })
    mainChartRef.current = mainChart

    const candleSeries = mainChart.addSeries(CandlestickSeries, {
      upColor: '#10b981', downColor: '#f43f5e',
      borderUpColor: '#10b981', borderDownColor: '#f43f5e',
      wickUpColor: '#10b981', wickDownColor: '#f43f5e',
    })
    candleSeries.setData(datasets.candleData)

    const volSeries = mainChart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'vol',
    })
    mainChart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } })
    volSeries.setData(datasets.volumeData)

    if (showMA) {
      const maSeries = mainChart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 2, priceLineVisible: false })
      maSeries.setData(datasets.ma20Data)
    }
    if (showEMA) {
      const emaSeries = mainChart.addSeries(LineSeries, { color: '#38bdf8', lineWidth: 2, priceLineVisible: false })
      emaSeries.setData(datasets.ema25Data)
    }
    if (showBB) {
      const bbUp = mainChart.addSeries(LineSeries, { color: '#8b5cf6', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false })
      const bbLow = mainChart.addSeries(LineSeries, { color: '#8b5cf6', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false })
      bbUp.setData(datasets.bbUpperData)
      bbLow.setData(datasets.bbLowerData)
    }
    if (showDiv && datasets.divergenceMarkers.length > 0) {
      createSeriesMarkers(candleSeries, datasets.divergenceMarkers)
    }

    let rsiChart: IChartApi | null = null
    if (showRSI && rsiContainerRef.current) {
      rsiChart = createChart(rsiContainerRef.current, {
        width: rsiContainerRef.current.clientWidth || 720,
        height: 92,
        layout: BASE_LAYOUT,
        grid: BASE_GRID,
        rightPriceScale: { borderColor: '#1e293b' },
        timeScale: { borderColor: '#1e293b', visible: false },
      })
      const rSeries = rsiChart.addSeries(LineSeries, { color: '#10b981', lineWidth: 2, priceLineVisible: false })
      rSeries.setData(datasets.rsi14Data)
    }

    let macdChart: IChartApi | null = null
    if (showMACD && macdContainerRef.current) {
      macdChart = createChart(macdContainerRef.current, {
        width: macdContainerRef.current.clientWidth || 720,
        height: 100,
        layout: BASE_LAYOUT,
        grid: BASE_GRID,
        rightPriceScale: { borderColor: '#1e293b' },
        timeScale: { borderColor: '#1e293b', visible: false },
      })
      const histS = macdChart.addSeries(HistogramSeries, { priceLineVisible: false })
      const macdS = macdChart.addSeries(LineSeries, { color: '#22d3ee', lineWidth: 1, priceLineVisible: false })
      const sigS = macdChart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 1, priceLineVisible: false })
      histS.setData(datasets.macdHistData)
      macdS.setData(datasets.macdLineData)
      sigS.setData(datasets.macdSignalData)
    }

    mainChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (!range) return
      rsiChart?.timeScale().setVisibleLogicalRange(range)
      macdChart?.timeScale().setVisibleLogicalRange(range)
    })

    mainChart.subscribeCrosshairMove((param) => {
      const unix = extractUnixSeconds(param.time)
      setHoverTime(unix)
    })

    mainChart.subscribeClick((param) => {
      const unix = extractUnixSeconds(param.time)
      if (unix !== null) onSelectCandleTime?.(unix)
    })

    const handleResize = (): void => {
      const w = mainEl.clientWidth || 720
      mainChart.applyOptions({ width: w })
      rsiChart?.applyOptions({ width: w })
      macdChart?.applyOptions({ width: w })
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      rsiChart?.remove()
      macdChart?.remove()
      mainChart.remove()
      mainChartRef.current = null
    }
  }, [datasets, showMA, showEMA, showBB, showDiv, showRSI, showMACD, onSelectCandleTime])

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
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button type="button" onClick={() => setShowMA((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showMA ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>MA(20)</button>
          <button type="button" onClick={() => setShowEMA((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showEMA ? 'bg-sky-500/20 border-sky-500/50 text-sky-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>EMA(25)</button>
          <button type="button" onClick={() => setShowBB((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showBB ? 'bg-violet-500/20 border-violet-500/50 text-violet-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>Bollinger</button>
          <button type="button" onClick={() => setShowRSI((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showRSI ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>RSI(14)</button>
          <button type="button" onClick={() => setShowMACD((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showMACD ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>MACD</button>
          <button type="button" onClick={() => setShowDiv((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showDiv ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>RSI Div ({datasets.divergenceMarkers.length})</button>
        </div>

        <div className="flex items-center gap-1">
          <button type="button" onClick={() => shiftLogicalRange(-12, 1)} title="Pan Left" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => shiftLogicalRange(12, 1)} title="Pan Right" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => shiftLogicalRange(0, 0.75)} title="Zoom In" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomIn className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => shiftLogicalRange(0, 1.35)} title="Zoom Out" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomOut className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => mainChartRef.current?.timeScale().fitContent()} title="Reset View" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      {activeCandle && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono bg-slate-950/90 px-3 py-1.5 rounded-lg border border-slate-800/80">
          <div className="flex flex-wrap items-center gap-3">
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
            <span>Click any candle to log indicator state</span>
          </span>
        </div>
      )}

      <div ref={mainContainerRef} className="w-full rounded-lg overflow-hidden border border-slate-800/70 bg-slate-950" />

      {showRSI && (
        <div className="bg-slate-950/70 rounded-lg border border-slate-800/70 p-2 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>RSI (14) — Sub-panel</span>
            <span className="text-slate-200 font-bold">{rsi14[activeIdx] != null ? rsi14[activeIdx]!.toFixed(1) : '—'}</span>
          </div>
          <div ref={rsiContainerRef} className="w-full overflow-hidden rounded" />
        </div>
      )}

      {showMACD && (
        <div className="bg-slate-950/70 rounded-lg border border-slate-800/70 p-2 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>MACD (12, 26, 9) — Sub-panel</span>
            <span className="text-slate-200">MACD: {macdData[activeIdx]?.macd?.toFixed(2) ?? '—'} | Sig: {macdData[activeIdx]?.signal?.toFixed(2) ?? '—'}</span>
          </div>
          <div ref={macdContainerRef} className="w-full overflow-hidden rounded" />
        </div>
      )}

      <p className="text-[10px] text-slate-500 font-mono">
        Chart engine: TradingView Lightweight Charts™ (v5.2.1, Apache-2.0 License).
      </p>
    </div>
  )
}

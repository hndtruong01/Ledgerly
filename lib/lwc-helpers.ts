// lib/lwc-helpers.ts — Type-safe adapters and chart builders for TradingView Lightweight Charts v5

import {
  type CandlestickData, CandlestickSeries, ColorType, CrosshairMode, createChart, createSeriesMarkers,
  type HistogramData, HistogramSeries, type IChartApi, type LineData, LineSeries, LineStyle,
  type SeriesMarker, type Time, type UTCTimestamp,
} from 'lightweight-charts'
import { calculateBollingerBands, calculateEMA, calculateMACD, calculateRSI, calculateSMA, type KlineCandle } from '@/lib/indicators'
import { type CandlestickPatternThresholds, type DetectedCandlestickPattern, detectCandlestickPatterns } from '@/lib/market-candlestick-patterns'
import { detectRsiDivergences } from '@/lib/market-divergence'

const isUtcTimestampGuard = (val: number | UTCTimestamp): val is UTCTimestamp =>
  typeof val === 'number' && Number.isFinite(val)

export const toUtcTimestamp = (sec: number): UTCTimestamp => {
  const clean = Math.floor(sec)
  if (isUtcTimestampGuard(clean)) return clean
  throw new Error('Invalid UTC timestamp')
}

export const extractUnixSeconds = (time: Time | undefined): number | null =>
  typeof time === 'number' && Number.isFinite(time) ? time : null

export interface PreparedChartDatasets {
  candleData: CandlestickData<Time>[]; volumeData: HistogramData<Time>[]
  ma20Data: LineData<Time>[]; ema25Data: LineData<Time>[]
  bbUpperData: LineData<Time>[]; bbLowerData: LineData<Time>[]
  rsi14Data: LineData<Time>[]; macdHistData: HistogramData<Time>[]
  macdLineData: LineData<Time>[]; macdSignalData: LineData<Time>[]
  divergenceMarkers: SeriesMarker<Time>[]; patternMarkers: SeriesMarker<Time>[]
  detectedPatterns: DetectedCandlestickPattern[]
}

export const buildLightweightChartDatasets = (
  candles: KlineCandle[],
  divergenceLookback = 5,
  patternThresholds?: Partial<CandlestickPatternThresholds>
): PreparedChartDatasets => {
  const deduped: KlineCandle[] = []
  const seenTimes = new Set<number>()
  for (const c of [...candles].sort((a, b) => a.time - b.time)) {
    if (!seenTimes.has(c.time)) {
      seenTimes.add(c.time)
      deduped.push(c)
    }
  }

  const closes = deduped.map((c) => c.close)
  const sma20 = calculateSMA(closes, 20), ema25 = calculateEMA(closes, 25)
  const bb20 = calculateBollingerBands(closes, 20, 2), rsi14 = calculateRSI(closes, 14)
  const macd = calculateMACD(closes, 12, 26, 9)
  const divergences = detectRsiDivergences(deduped, divergenceLookback, 14, 20)
  const detectedPatterns = detectCandlestickPatterns(deduped, patternThresholds)

  const candleData: CandlestickData<Time>[] = [], volumeData: HistogramData<Time>[] = []
  const ma20Data: LineData<Time>[] = [], ema25Data: LineData<Time>[] = []
  const bbUpperData: LineData<Time>[] = [], bbLowerData: LineData<Time>[] = []
  const rsi14Data: LineData<Time>[] = [], macdHistData: HistogramData<Time>[] = []
  const macdLineData: LineData<Time>[] = [], macdSignalData: LineData<Time>[] = []

  for (let i = 0; i < deduped.length; i++) {
    const c = deduped[i], t = toUtcTimestamp(c.time), isUp = c.close >= c.open
    candleData.push({ time: t, open: c.open, high: c.high, low: c.low, close: c.close })
    volumeData.push({ time: t, value: c.volume, color: isUp ? 'rgba(16, 185, 129, 0.28)' : 'rgba(244, 63, 94, 0.28)' })
    if (sma20[i] !== null) ma20Data.push({ time: t, value: sma20[i]! })
    if (ema25[i] !== null) ema25Data.push({ time: t, value: ema25[i]! })
    if (bb20[i]?.upper !== null) bbUpperData.push({ time: t, value: bb20[i].upper! })
    if (bb20[i]?.lower !== null) bbLowerData.push({ time: t, value: bb20[i].lower! })
    if (rsi14[i] !== null) rsi14Data.push({ time: t, value: rsi14[i]! })
    const m = macd[i]
    if (m?.histogram !== null && m?.histogram !== undefined) {
      macdHistData.push({ time: t, value: m.histogram, color: m.histogram >= 0 ? 'rgba(16, 185, 129, 0.65)' : 'rgba(244, 63, 94, 0.65)' })
    }
    if (m?.macd !== null && m?.macd !== undefined) macdLineData.push({ time: t, value: m.macd })
    if (m?.signal !== null && m?.signal !== undefined) macdSignalData.push({ time: t, value: m.signal })
  }

  const divergenceMarkers: SeriesMarker<Time>[] = divergences.map((d) => ({
    time: toUtcTimestamp(d.time),
    position: d.kind === 'bullish' ? 'belowBar' : 'aboveBar',
    color: d.kind === 'bullish' ? '#38bdf8' : '#f59e0b',
    shape: d.kind === 'bullish' ? 'arrowUp' : 'arrowDown',
    text: `${d.kind === 'bullish' ? 'Bull' : 'Bear'} Div${d.volumeConfirmed ? ' [Vol]' : ''}`,
  }))

  const patternMarkers: SeriesMarker<Time>[] = detectedPatterns.map((p) => ({
    time: toUtcTimestamp(p.time),
    position: p.position,
    color: p.color,
    shape: p.candleSpan === 'single-candle' ? 'circle' : 'square',
    text: p.shortCode,
  }))

  return {
    candleData, volumeData, ma20Data, ema25Data, bbUpperData, bbLowerData,
    rsi14Data, macdHistData, macdLineData, macdSignalData, divergenceMarkers,
    patternMarkers, detectedPatterns,
  }
}

const BASE_LAYOUT = {
  background: { type: ColorType.Solid, color: '#020617' },
  textColor: '#94a3b8',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  fontSize: 10,
}

const BASE_GRID = { vertLines: { color: '#0f172a' }, horzLines: { color: '#1e293b' } }

export const mountLightweightChartsGroup = (params: {
  mainEl: HTMLElement
  rsiEl: HTMLElement | null
  macdEl: HTMLElement | null
  datasets: PreparedChartDatasets
  showMA: boolean
  showEMA: boolean
  showBB: boolean
  showDiv: boolean
  showPatterns?: boolean
  showRSI: boolean
  showMACD: boolean
  onHoverTime: (unix: number | null) => void
  onClickTime?: (unix: number) => void
  onVisibleTimeRangeChange?: (range: { fromTime: number; toTime: number } | null) => void
}): { mainChart: IChartApi; cleanup: () => void } => {
  const { mainEl, rsiEl, macdEl, datasets, showMA, showEMA, showBB, showDiv, showPatterns = true, showRSI, showMACD, onHoverTime, onClickTime, onVisibleTimeRangeChange } = params
  const mainChart = createChart(mainEl, {
    width: mainEl.clientWidth || 720, height: 290, layout: BASE_LAYOUT, grid: BASE_GRID,
    crosshair: { mode: CrosshairMode.Normal }, rightPriceScale: { borderColor: '#1e293b' },
    timeScale: { borderColor: '#1e293b', timeVisible: true, secondsVisible: false },
  })
  const candleSeries = mainChart.addSeries(CandlestickSeries, {
    upColor: '#10b981', downColor: '#f43f5e', borderUpColor: '#10b981', borderDownColor: '#f43f5e', wickUpColor: '#10b981', wickDownColor: '#f43f5e',
  })
  candleSeries.setData(datasets.candleData)
  const volSeries = mainChart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'vol' })
  mainChart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } })
  volSeries.setData(datasets.volumeData)

  if (showMA) mainChart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 2, priceLineVisible: false }).setData(datasets.ma20Data)
  if (showEMA) mainChart.addSeries(LineSeries, { color: '#38bdf8', lineWidth: 2, priceLineVisible: false }).setData(datasets.ema25Data)
  if (showBB) {
    mainChart.addSeries(LineSeries, { color: '#8b5cf6', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false }).setData(datasets.bbUpperData)
    mainChart.addSeries(LineSeries, { color: '#8b5cf6', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false }).setData(datasets.bbLowerData)
  }
  const combinedMarkers: SeriesMarker<Time>[] = [
    ...(showDiv ? datasets.divergenceMarkers : []),
    ...(showPatterns ? datasets.patternMarkers : []),
  ].sort((a, b) => (extractUnixSeconds(a.time) ?? 0) - (extractUnixSeconds(b.time) ?? 0))
  if (combinedMarkers.length > 0) createSeriesMarkers(candleSeries, combinedMarkers)

  let rsiChart: IChartApi | null = null
  if (showRSI && rsiEl) {
    rsiChart = createChart(rsiEl, { width: rsiEl.clientWidth || 720, height: 92, layout: BASE_LAYOUT, grid: BASE_GRID, rightPriceScale: { borderColor: '#1e293b' }, timeScale: { borderColor: '#1e293b', visible: false } })
    rsiChart.addSeries(LineSeries, { color: '#10b981', lineWidth: 2, priceLineVisible: false }).setData(datasets.rsi14Data)
  }

  let macdChart: IChartApi | null = null
  if (showMACD && macdEl) {
    macdChart = createChart(macdEl, { width: macdEl.clientWidth || 720, height: 100, layout: BASE_LAYOUT, grid: BASE_GRID, rightPriceScale: { borderColor: '#1e293b' }, timeScale: { borderColor: '#1e293b', visible: false } })
    macdChart.addSeries(HistogramSeries, { priceLineVisible: false }).setData(datasets.macdHistData)
    macdChart.addSeries(LineSeries, { color: '#22d3ee', lineWidth: 1, priceLineVisible: false }).setData(datasets.macdLineData)
    macdChart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 1, priceLineVisible: false }).setData(datasets.macdSignalData)
  }

  const emitVisibleTimeRange = (logicalFrom: number, logicalTo: number): void => {
    if (!onVisibleTimeRangeChange || datasets.candleData.length === 0) return
    const startIdx = Math.max(0, Math.min(datasets.candleData.length - 1, Math.floor(logicalFrom)))
    const endIdx = Math.max(startIdx, Math.min(datasets.candleData.length - 1, Math.ceil(logicalTo)))
    const fromTime = extractUnixSeconds(datasets.candleData[startIdx]?.time)
    const toTime = extractUnixSeconds(datasets.candleData[endIdx]?.time)
    if (fromTime !== null && toTime !== null) onVisibleTimeRangeChange({ fromTime, toTime })
  }

  mainChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
    if (!range) return
    rsiChart?.timeScale().setVisibleLogicalRange(range)
    macdChart?.timeScale().setVisibleLogicalRange(range)
    emitVisibleTimeRange(range.from, range.to)
  })
  const initRange = mainChart.timeScale().getVisibleLogicalRange()
  if (initRange) emitVisibleTimeRange(initRange.from, initRange.to)
  mainChart.subscribeCrosshairMove((param) => onHoverTime(extractUnixSeconds(param.time)))
  mainChart.subscribeClick((param) => { const unix = extractUnixSeconds(param.time); if (unix !== null) onClickTime?.(unix) })

  const handleResize = (): void => {
    const w = mainEl.clientWidth || 720
    mainChart.applyOptions({ width: w }); rsiChart?.applyOptions({ width: w }); macdChart?.applyOptions({ width: w })
  }
  window.addEventListener('resize', handleResize)
  return {
    mainChart,
    cleanup: () => { window.removeEventListener('resize', handleResize); rsiChart?.remove(); macdChart?.remove(); mainChart.remove() },
  }
}

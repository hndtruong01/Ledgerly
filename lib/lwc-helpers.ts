// lib/lwc-helpers.ts — Type-safe adapters converting KlineCandle and indicator arrays into TradingView Lightweight Charts v5 series data

import type {
  CandlestickData,
  HistogramData,
  LineData,
  SeriesMarker,
  Time,
  UTCTimestamp,
} from 'lightweight-charts'
import {
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
  type KlineCandle,
} from '@/lib/indicators'
import { detectRsiDivergences } from '@/lib/market-divergence'

const isUtcTimestampGuard = (val: number | UTCTimestamp): val is UTCTimestamp =>
  typeof val === 'number' && Number.isFinite(val)

export const toUtcTimestamp = (sec: number): UTCTimestamp => {
  const clean = Math.floor(sec)
  if (isUtcTimestampGuard(clean)) return clean
  throw new Error('Invalid UTC timestamp')
}

export const extractUnixSeconds = (time: Time | undefined): number | null => {
  if (typeof time === 'number' && Number.isFinite(time)) return time
  return null
}

export interface PreparedChartDatasets {
  candleData: CandlestickData<Time>[]
  volumeData: HistogramData<Time>[]
  ma20Data: LineData<Time>[]
  ema25Data: LineData<Time>[]
  bbUpperData: LineData<Time>[]
  bbLowerData: LineData<Time>[]
  rsi14Data: LineData<Time>[]
  macdHistData: HistogramData<Time>[]
  macdLineData: LineData<Time>[]
  macdSignalData: LineData<Time>[]
  divergenceMarkers: SeriesMarker<Time>[]
}

export const buildLightweightChartDatasets = (
  candles: KlineCandle[],
  divergenceLookback = 5
): PreparedChartDatasets => {
  const deduped: KlineCandle[] = []
  const seenTimes = new Set<number>()
  const sorted = [...candles].sort((a, b) => a.time - b.time)
  for (const c of sorted) {
    if (!seenTimes.has(c.time)) {
      seenTimes.add(c.time)
      deduped.push(c)
    }
  }

  const closes = deduped.map((c) => c.close)
  const sma20 = calculateSMA(closes, 20)
  const ema25 = calculateEMA(closes, 25)
  const bb20 = calculateBollingerBands(closes, 20, 2)
  const rsi14 = calculateRSI(closes, 14)
  const macd = calculateMACD(closes, 12, 26, 9)
  const divergences = detectRsiDivergences(deduped, divergenceLookback, 14, 20)

  const candleData: CandlestickData<Time>[] = []
  const volumeData: HistogramData<Time>[] = []
  const ma20Data: LineData<Time>[] = []
  const ema25Data: LineData<Time>[] = []
  const bbUpperData: LineData<Time>[] = []
  const bbLowerData: LineData<Time>[] = []
  const rsi14Data: LineData<Time>[] = []
  const macdHistData: HistogramData<Time>[] = []
  const macdLineData: LineData<Time>[] = []
  const macdSignalData: LineData<Time>[] = []

  for (let i = 0; i < deduped.length; i++) {
    const c = deduped[i]
    const t = toUtcTimestamp(c.time)
    const isUp = c.close >= c.open
    candleData.push({ time: t, open: c.open, high: c.high, low: c.low, close: c.close })
    volumeData.push({
      time: t,
      value: c.volume,
      color: isUp ? 'rgba(16, 185, 129, 0.28)' : 'rgba(244, 63, 94, 0.28)',
    })
    if (sma20[i] !== null) ma20Data.push({ time: t, value: sma20[i]! })
    if (ema25[i] !== null) ema25Data.push({ time: t, value: ema25[i]! })
    if (bb20[i]?.upper !== null) bbUpperData.push({ time: t, value: bb20[i].upper! })
    if (bb20[i]?.lower !== null) bbLowerData.push({ time: t, value: bb20[i].lower! })
    if (rsi14[i] !== null) rsi14Data.push({ time: t, value: rsi14[i]! })

    const m = macd[i]
    if (m?.histogram !== null && m?.histogram !== undefined) {
      macdHistData.push({
        time: t,
        value: m.histogram,
        color: m.histogram >= 0 ? 'rgba(16, 185, 129, 0.65)' : 'rgba(244, 63, 94, 0.65)',
      })
    }
    if (m?.macd !== null && m?.macd !== undefined) macdLineData.push({ time: t, value: m.macd })
    if (m?.signal !== null && m?.signal !== undefined) macdSignalData.push({ time: t, value: m.signal })
  }

  const divergenceMarkers: SeriesMarker<Time>[] = divergences.map((d) => ({
    time: toUtcTimestamp(d.time),
    position: d.kind === 'bullish' ? 'belowBar' : 'aboveBar',
    color: d.kind === 'bullish' ? '#38bdf8' : '#f59e0b',
    shape: d.kind === 'bullish' ? 'arrowUp' : 'arrowDown',
    text: d.kind === 'bullish'
      ? `Bull Div${d.volumeConfirmed ? ' [Vol]' : ''}`
      : `Bear Div${d.volumeConfirmed ? ' [Vol]' : ''}`,
  }))

  return {
    candleData,
    volumeData,
    ma20Data,
    ema25Data,
    bbUpperData,
    bbLowerData,
    rsi14Data,
    macdHistData,
    macdLineData,
    macdSignalData,
    divergenceMarkers,
  }
}

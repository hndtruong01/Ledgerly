// lib/market-confluence.ts — Descriptive multi-timeframe indicator confluence and historical candle lookback state formatter

import {
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
  calculateStochRSI,
  computeAtrVolatilityLevel,
  computeVolumeTrendState,
  type KlineCandle,
} from '@/lib/indicators'

export interface IndicatorFactualState {
  id: string
  indicator: string
  stateLabel: string
}

export interface ConfluenceTableRow {
  id: string
  indicator: string
  state1h: string
  state4h: string
  state1d: string
}

export interface HistoricalCandleLookback {
  index: number
  time: number
  isoTime: string
  close: number
  volume: number
  states: IndicatorFactualState[]
}

const describeRsiState = (rsiVal: number | null): string => {
  if (rsiVal === null) return 'RSI: insufficient data'
  const rounded = rsiVal.toFixed(1)
  if (rsiVal >= 70) return `RSI: above 70 threshold (${rounded})`
  if (rsiVal <= 30) return `RSI: below 30 threshold (${rounded})`
  return `RSI: neutral zone (${rounded})`
}

const describeStochRsiState = (k: number | null, d: number | null): string => {
  if (k === null || d === null) return 'StochRSI: insufficient data'
  const kStr = k.toFixed(1)
  const dStr = d.toFixed(1)
  if (k >= 80) return `StochRSI: upper zone (K ${kStr}, D ${dStr})`
  if (k <= 20) return `StochRSI: lower zone (K ${kStr}, D ${dStr})`
  return `StochRSI: neutral zone (K ${kStr}, D ${dStr})`
}

const describeMacdState = (
  macdArr: Array<{ macd: number | null; signal: number | null; histogram: number | null }>,
  idx: number
): string => {
  const cur = macdArr[idx]
  if (!cur || cur.macd === null || cur.signal === null) return 'MACD: insufficient data'
  const isAbove = cur.macd >= cur.signal
  let barsSinceCross: number | null = null
  let crossDirection: 'bullish' | 'bearish' | null = null

  for (let lookback = 0; lookback <= Math.min(15, idx - 1); lookback++) {
    const k = idx - lookback
    const mCur = macdArr[k]
    const mPrev = macdArr[k - 1]
    if (!mCur || !mPrev || mCur.macd === null || mCur.signal === null || mPrev.macd === null || mPrev.signal === null) {
      break
    }
    if (mPrev.macd <= mPrev.signal && mCur.macd > mCur.signal) {
      barsSinceCross = lookback
      crossDirection = 'bullish'
      break
    }
    if (mPrev.macd >= mPrev.signal && mCur.macd < mCur.signal) {
      barsSinceCross = lookback
      crossDirection = 'bearish'
      break
    }
  }

  if (barsSinceCross !== null && crossDirection !== null) {
    const agoText = barsSinceCross === 0 ? 'on current candle' : `${barsSinceCross} candle${barsSinceCross === 1 ? '' : 's'} ago`
    return `MACD: ${crossDirection} crossover ${agoText}`
  }
  return isAbove ? 'MACD: above signal line' : 'MACD: below signal line'
}

const describePriceVsMa = (close: number, maVal: number | null, label: string): string => {
  if (maVal === null || maVal <= 0) return `Price: ${label} unavailable`
  const diffPct = ((close - maVal) / maVal) * 100
  const rel = close > maVal ? 'above' : close < maVal ? 'below' : 'at'
  const sign = diffPct >= 0 ? '+' : ''
  return `Price: ${rel} ${label} (${sign}${diffPct.toFixed(2)}%)`
}

const describeBollingerState = (
  close: number,
  bb: { upper: number | null; middle: number | null; lower: number | null } | undefined
): string => {
  if (!bb || bb.upper === null || bb.lower === null || bb.middle === null) {
    return 'Bollinger: insufficient data'
  }
  if (close > bb.upper) return 'Bollinger: above upper band'
  if (close < bb.lower) return 'Bollinger: below lower band'
  return close >= bb.middle ? 'Bollinger: inside upper half' : 'Bollinger: inside lower half'
}

export const computeCandleIndicatorStates = (
  candles: KlineCandle[],
  targetIdx: number,
  dailyCandles90d?: KlineCandle[]
): IndicatorFactualState[] => {
  if (candles.length === 0) return []
  const idx = Math.max(0, Math.min(candles.length - 1, targetIdx))
  const closes = candles.map((c) => c.close)
  const close = candles[idx].close

  const rsiSeries = calculateRSI(closes, 14)
  const stochSeries = calculateStochRSI(closes, 14, 14, 3, 3)
  const macdSeries = calculateMACD(closes, 12, 26, 9)
  const sma20Series = calculateSMA(closes, 20)
  const ema25Series = calculateEMA(closes, 25)
  const bb20Series = calculateBollingerBands(closes, 20, 2)
  const atrSummary = computeAtrVolatilityLevel(candles, idx, dailyCandles90d, 14)
  const volSummary = computeVolumeTrendState(candles, idx, 20)

  const stochPt = stochSeries[idx] ?? { k: null, d: null }
  const atrText = atrSummary
    ? `ATR Volatility: ${atrSummary.level} (${atrSummary.currentAtrPct.toFixed(2)}% vs 90d avg ${atrSummary.avgAtrPct90d.toFixed(2)}%)`
    : 'ATR Volatility: insufficient data'

  const volText = volSummary
    ? `Volume: ${volSummary.relation} 20-period average (${volSummary.ratioToAvg.toFixed(2)}x)`
    : 'Volume: insufficient data'

  return [
    { id: 'rsi14', indicator: 'RSI (14)', stateLabel: describeRsiState(rsiSeries[idx] ?? null) },
    { id: 'stochRsi', indicator: 'Stochastic RSI (14,14,3,3)', stateLabel: describeStochRsiState(stochPt.k, stochPt.d) },
    { id: 'macd', indicator: 'MACD (12, 26, 9)', stateLabel: describeMacdState(macdSeries, idx) },
    { id: 'ma20', indicator: 'Price vs MA(20)', stateLabel: describePriceVsMa(close, sma20Series[idx] ?? null, 'MA20') },
    { id: 'ema25', indicator: 'Price vs EMA(25)', stateLabel: describePriceVsMa(close, ema25Series[idx] ?? null, 'EMA25') },
    { id: 'bb20', indicator: 'Bollinger Bands (20, 2)', stateLabel: describeBollingerState(close, bb20Series[idx]) },
    { id: 'atr90', indicator: 'ATR Volatility (vs 90d history)', stateLabel: atrText },
    { id: 'vol20', indicator: 'Volume Trend (vs 20-period avg)', stateLabel: volText },
  ]
}

export const buildMultiTimeframeConfluence = (
  candles1h: KlineCandle[],
  candles4h: KlineCandle[],
  candles1d: KlineCandle[]
): ConfluenceTableRow[] => {
  const s1h = computeCandleIndicatorStates(candles1h, candles1h.length - 1, candles1d)
  const s4h = computeCandleIndicatorStates(candles4h, candles4h.length - 1, candles1d)
  const s1d = computeCandleIndicatorStates(candles1d, candles1d.length - 1, candles1d)

  const map4h = new Map(s4h.map((item) => [item.id, item.stateLabel]))
  const map1d = new Map(s1d.map((item) => [item.id, item.stateLabel]))

  return s1h.map((item) => ({
    id: item.id,
    indicator: item.indicator,
    state1h: item.stateLabel,
    state4h: map4h.get(item.id) ?? '—',
    state1d: map1d.get(item.id) ?? '—',
  }))
}

export const buildHistoricalCandleLookback = (
  candles: KlineCandle[],
  targetIdx: number,
  dailyCandles90d?: KlineCandle[]
): HistoricalCandleLookback | null => {
  if (candles.length === 0 || targetIdx < 0 || targetIdx >= candles.length) return null
  const candle = candles[targetIdx]
  return {
    index: targetIdx,
    time: candle.time,
    isoTime: new Date(candle.time * 1000).toLocaleString(),
    close: candle.close,
    volume: candle.volume,
    states: computeCandleIndicatorStates(candles, targetIdx, dailyCandles90d),
  }
}

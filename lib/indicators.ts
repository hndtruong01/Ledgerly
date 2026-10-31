// lib/indicators.ts — Pure TypeScript technical indicator calculations (SMA, EMA, Bollinger, RSI, StochRSI, MACD, ATR, Volume Trend, Pearson Correlation)

export interface KlineCandle {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface BollingerBandPoint {
  upper: number | null
  middle: number | null
  lower: number | null
}

export interface MacdPoint {
  macd: number | null
  signal: number | null
  histogram: number | null
}

export interface StochRsiPoint {
  k: number | null
  d: number | null
}

export type AtrVolatilityLevel = 'Low' | 'Normal' | 'High'

export interface AtrVolatilitySummary {
  level: AtrVolatilityLevel
  currentAtr: number
  currentAtrPct: number
  avgAtrPct90d: number
  ratioTo90d: number
}

export interface VolumeTrendSummary {
  relation: 'above' | 'below' | 'at'
  currentVolume: number
  avgVolume20: number
  ratioToAvg: number
}

export const calculateSMA = (values: number[], period: number): Array<number | null> => {
  if (period <= 0) return values.map(() => null)
  const out: Array<number | null> = []
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]
    if (i >= period) sum -= values[i - period]
    out.push(i >= period - 1 ? sum / period : null)
  }
  return out
}

export const calculateEMA = (values: number[], period: number): Array<number | null> => {
  if (period <= 0 || values.length === 0) return values.map(() => null)
  const k = 2 / (period + 1)
  const out: Array<number | null> = []
  let ema: number | null = null
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) { out.push(null); continue }
    if (i === period - 1) {
      let sum = 0
      for (let j = 0; j < period; j++) sum += values[j]
      ema = sum / period
      out.push(ema)
      continue
    }
    ema = values[i] * k + (ema ?? values[i]) * (1 - k)
    out.push(ema)
  }
  return out
}

export const calculateBollingerBands = (
  values: number[], period = 20, stdDevMultiplier = 2
): BollingerBandPoint[] => {
  const sma = calculateSMA(values, period)
  return values.map((_, i) => {
    const mid = sma[i]
    if (mid === null || i < period - 1) return { upper: null, middle: null, lower: null }
    let varianceSum = 0
    for (let j = i - period + 1; j <= i; j++) {
      const diff = values[j] - mid
      varianceSum += diff * diff
    }
    const stdDev = Math.sqrt(varianceSum / period)
    return { upper: mid + stdDevMultiplier * stdDev, middle: mid, lower: mid - stdDevMultiplier * stdDev }
  })
}

export const calculateRSI = (values: number[], period = 14): Array<number | null> => {
  if (values.length <= period || period <= 0) return values.map(() => 50)
  const out: Array<number | null> = Array(values.length).fill(null)
  let gains = 0, losses = 0
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1]
    if (diff >= 0) gains += diff
    else losses -= diff
  }
  let avgGain = gains / period, avgLoss = losses / period
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1]
    avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
  }
  return out
}

export const calculateMACD = (
  values: number[], fastPeriod = 12, slowPeriod = 26, signalPeriod = 9
): MacdPoint[] => {
  const fastEma = calculateEMA(values, fastPeriod), slowEma = calculateEMA(values, slowPeriod)
  const macdLine: Array<number | null> = values.map((_, i) =>
    fastEma[i] !== null && slowEma[i] !== null ? fastEma[i]! - slowEma[i]! : null
  )
  const signalLine = calculateEMA(macdLine.map((v) => v ?? 0), signalPeriod)
  return values.map((_, i) => {
    const m = macdLine[i]
    const sig = i >= slowPeriod + signalPeriod - 2 ? signalLine[i] : null
    return { macd: m, signal: sig, histogram: m !== null && sig !== null ? m - sig : null }
  })
}

export const calculateStochRSI = (
  values: number[], rsiPeriod = 14, stochPeriod = 14, kSmooth = 3, dSmooth = 3
): StochRsiPoint[] => {
  const rsi = calculateRSI(values, rsiPeriod)
  const rawK: Array<number | null> = values.map((_, i) => {
    if (i < rsiPeriod + stochPeriod - 1) return null
    let minR = Infinity, maxR = -Infinity
    for (let j = i - stochPeriod + 1; j <= i; j++) {
      const rv = rsi[j]
      if (rv === null) return null
      if (rv < minR) minR = rv
      if (rv > maxR) maxR = rv
    }
    const cur = rsi[i]
    if (cur === null || !Number.isFinite(minR) || !Number.isFinite(maxR)) return null
    return maxR === minR ? 50 : ((cur - minR) / (maxR - minR)) * 100
  })
  const kLine = calculateSMA(rawK.map((v) => v ?? 50), kSmooth)
  const dLine = calculateSMA(kLine.map((v) => v ?? 50), dSmooth)
  return values.map((_, i) => ({
    k: rawK[i] !== null ? kLine[i] : null,
    d: rawK[i] !== null ? dLine[i] : null,
  }))
}

export const calculateATR = (candles: KlineCandle[], period = 14): Array<number | null> => {
  if (candles.length === 0 || period <= 0) return []
  const tr: number[] = candles.map((c, i) => {
    if (i === 0) return c.high - c.low
    const pc = candles[i - 1].close
    return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc))
  })
  const out: Array<number | null> = Array(candles.length).fill(null)
  if (candles.length < period) return out
  let sum = 0
  for (let i = 0; i < period; i++) sum += tr[i]
  let atr = sum / period
  out[period - 1] = atr
  for (let i = period; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period
    out[i] = atr
  }
  return out
}

export const computeAtrVolatilityLevel = (
  candles: KlineCandle[], targetIdx: number, dailyCandles90d?: KlineCandle[], period = 14
): AtrVolatilitySummary | null => {
  if (targetIdx < 0 || targetIdx >= candles.length) return null
  const atrSeries = calculateATR(candles, period)
  const curAtr = atrSeries[targetIdx], curClose = candles[targetIdx]?.close ?? 0
  if (curAtr === null || curClose <= 0) return null
  const currentAtrPct = (curAtr / curClose) * 100
  const refCandles = dailyCandles90d && dailyCandles90d.length >= period + 5 ? dailyCandles90d : candles.slice(0, targetIdx + 1)
  const refAtr = calculateATR(refCandles, period)
  const pctValues: number[] = []
  for (let i = Math.max(0, refCandles.length - 90); i < refCandles.length; i++) {
    const a = refAtr[i], c = refCandles[i]?.close ?? 0
    if (a !== null && c > 0) pctValues.push((a / c) * 100)
  }
  const avgAtrPct90d = pctValues.length > 0 ? pctValues.reduce((s, v) => s + v, 0) / pctValues.length : currentAtrPct
  const ratioTo90d = avgAtrPct90d > 0 ? currentAtrPct / avgAtrPct90d : 1
  const level: AtrVolatilityLevel = ratioTo90d < 0.8 ? 'Low' : ratioTo90d > 1.2 ? 'High' : 'Normal'
  return { level, currentAtr: curAtr, currentAtrPct, avgAtrPct90d, ratioTo90d }
}

export const computeVolumeTrendState = (
  candles: KlineCandle[], targetIdx: number, period = 20
): VolumeTrendSummary | null => {
  if (targetIdx < 0 || targetIdx >= candles.length) return null
  const volSma = calculateSMA(candles.map((c) => c.volume), period)
  const curVol = candles[targetIdx].volume, avgVol = volSma[targetIdx] ?? curVol
  const ratio = avgVol > 0 ? curVol / avgVol : 1
  return { relation: ratio > 1.02 ? 'above' : ratio < 0.98 ? 'below' : 'at', currentVolume: curVol, avgVolume20: avgVol, ratioToAvg: ratio }
}

export const calculatePearsonCorrelation = (xs: number[], ys: number[]): number => {
  const n = Math.min(xs.length, ys.length)
  if (n < 2) return 0
  let sumX = 0, sumY = 0
  for (let i = 0; i < n; i++) { sumX += xs[i]; sumY += ys[i] }
  const meanX = sumX / n, meanY = sumY / n
  let num = 0, denX = 0, denY = 0
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX, dy = ys[i] - meanY
    num += dx * dy; denX += dx * dx; denY += dy * dy
  }
  const denom = Math.sqrt(denX * denY)
  return denom === 0 ? 0 : Math.max(-1, Math.min(1, num / denom))
}

// lib/indicators.ts — Pure TypeScript technical indicator calculations (SMA, EMA, Bollinger Bands, RSI, MACD, Pearson Correlation)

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

export const calculateSMA = (values: number[], period: number): Array<number | null> => {
  if (period <= 0) return values.map(() => null)
  const out: Array<number | null> = []
  let sum = 0

  for (let i = 0; i < values.length; i++) {
    sum += values[i]
    if (i >= period) {
      sum -= values[i - period]
    }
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
    if (i < period - 1) {
      out.push(null)
      continue
    }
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
  values: number[],
  period = 20,
  stdDevMultiplier = 2
): BollingerBandPoint[] => {
  const sma = calculateSMA(values, period)
  return values.map((_, i) => {
    const mid = sma[i]
    if (mid === null || i < period - 1) {
      return { upper: null, middle: null, lower: null }
    }
    let varianceSum = 0
    for (let j = i - period + 1; j <= i; j++) {
      const diff = values[j] - mid
      varianceSum += diff * diff
    }
    const stdDev = Math.sqrt(varianceSum / period)
    return {
      upper: mid + stdDevMultiplier * stdDev,
      middle: mid,
      lower: mid - stdDevMultiplier * stdDev,
    }
  })
}

export const calculateRSI = (values: number[], period = 14): Array<number | null> => {
  if (values.length <= period || period <= 0) {
    return values.map(() => 50)
  }
  const out: Array<number | null> = Array(values.length).fill(null)
  let gains = 0
  let losses = 0

  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1]
    if (diff >= 0) gains += diff
    else losses -= diff
  }

  let avgGain = gains / period
  let avgLoss = losses / period
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1]
    const gain = diff > 0 ? diff : 0
    const loss = diff < 0 ? -diff : 0
    avgGain = (avgGain * (period - 1) + gain) / period
    avgLoss = (avgLoss * (period - 1) + loss) / period
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
  }
  return out
}

export const calculateMACD = (
  values: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MacdPoint[] => {
  const fastEma = calculateEMA(values, fastPeriod)
  const slowEma = calculateEMA(values, slowPeriod)
  const macdLine: Array<number | null> = values.map((_, i) => {
    const f = fastEma[i]
    const s = slowEma[i]
    return f !== null && s !== null ? f - s : null
  })

  const validMacd = macdLine.map((v) => v ?? 0)
  const signalLine = calculateEMA(validMacd, signalPeriod)

  return values.map((_, i) => {
    const m = macdLine[i]
    const sig = i >= slowPeriod + signalPeriod - 2 ? signalLine[i] : null
    const hist = m !== null && sig !== null ? m - sig : null
    return { macd: m, signal: sig, histogram: hist }
  })
}

export const calculatePearsonCorrelation = (xs: number[], ys: number[]): number => {
  const n = Math.min(xs.length, ys.length)
  if (n < 2) return 0
  let sumX = 0, sumY = 0
  for (let i = 0; i < n; i++) {
    sumX += xs[i]
    sumY += ys[i]
  }
  const meanX = sumX / n
  const meanY = sumY / n
  let num = 0, denX = 0, denY = 0
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX
    const dy = ys[i] - meanY
    num += dx * dy
    denX += dx * dx
    denY += dy * dy
  }
  const denom = Math.sqrt(denX * denY)
  return denom === 0 ? 0 : Math.max(-1, Math.min(1, num / denom))
}

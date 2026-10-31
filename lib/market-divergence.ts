// lib/market-divergence.ts — RSI Divergence detection (with and without 20-period volume confirmation)

import { calculateRSI, calculateSMA, type KlineCandle } from '@/lib/indicators'

export interface RsiDivergencePoint {
  index: number
  time: number
  price: number
  rsi: number
  kind: 'bullish' | 'bearish'
  volumeConfirmed: boolean
  volumeRatio: number
}

export const detectRsiDivergences = (
  candles: KlineCandle[],
  lookback = 5,
  rsiPeriod = 14,
  volPeriod = 20
): RsiDivergencePoint[] => {
  const lb = Math.max(2, Math.min(30, Math.round(lookback)))
  if (candles.length <= Math.max(rsiPeriod, volPeriod, lb) + 1) return []
  const closes = candles.map((c) => c.close)
  const vols = candles.map((c) => c.volume)
  const rsiSeries = calculateRSI(closes, rsiPeriod)
  const volSma = calculateSMA(vols, volPeriod)
  const points: RsiDivergencePoint[] = []

  for (let i = Math.max(rsiPeriod, volPeriod, lb); i < candles.length; i++) {
    const curRsi = rsiSeries[i]
    const prevRsi = rsiSeries[i - lb]
    const avgVol = volSma[i]
    if (curRsi === null || prevRsi === null || avgVol === null || avgVol <= 0) continue

    const curCandle = candles[i]
    const refCandle = candles[i - lb]
    const volumeRatio = curCandle.volume / avgVol
    const volumeConfirmed = curCandle.volume > avgVol

    const priceLowerLow = curCandle.low < refCandle.low && curCandle.close <= refCandle.close
    const rsiHigherLow = curRsi > prevRsi + 0.5
    if (priceLowerLow && rsiHigherLow) {
      points.push({
        index: i,
        time: curCandle.time,
        price: curCandle.low,
        rsi: curRsi,
        kind: 'bullish',
        volumeConfirmed,
        volumeRatio,
      })
      continue
    }

    const priceHigherHigh = curCandle.high > refCandle.high && curCandle.close >= refCandle.close
    const rsiLowerHigh = curRsi < prevRsi - 0.5
    if (priceHigherHigh && rsiLowerHigh) {
      points.push({
        index: i,
        time: curCandle.time,
        price: curCandle.high,
        rsi: curRsi,
        kind: 'bearish',
        volumeConfirmed,
        volumeRatio,
      })
    }
  }
  return points
}

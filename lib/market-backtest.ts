// lib/market-backtest.ts — Read-only historical backtest engine for MA Crossover, RSI Mean Reversion, MACD Crossover, RSI Divergence, and Bullish/Bearish Engulfing

import { calculateMACD, calculateRSI, calculateSMA, type KlineCandle } from '@/lib/indicators'
import { detectCandlestickPatterns } from '@/lib/market-candlestick-patterns'
import { detectRsiDivergences } from '@/lib/market-divergence'

export interface BacktestConfig {
  maShortPeriod: number; maLongPeriod: number
  rsiOversold: number; rsiOverbought: number; rsiMaPeriod: number; rsiHoldingBars: number
  macdFastPeriod: number; macdSlowPeriod: number; macdSignalPeriod: number
  divergenceLookback: number; includeEngulfingStrategy?: boolean
  engulfingMinBodyRatio?: number; engulfingTrendBars?: number
}

export const DEFAULT_BACKTEST_CONFIG: BacktestConfig = {
  maShortPeriod: 20, maLongPeriod: 50,
  rsiOversold: 30, rsiOverbought: 70, rsiMaPeriod: 20, rsiHoldingBars: 15,
  macdFastPeriod: 12, macdSlowPeriod: 26, macdSignalPeriod: 9,
  divergenceLookback: 5, includeEngulfingStrategy: true, engulfingMinBodyRatio: 1.05, engulfingTrendBars: 5,
}

export interface BacktestStrategyResult {
  id: string; strategyName: string; volumeConfirmationLabel?: 'with' | 'without'
  ruleDescription: string; tradesCount: number; winRatePct: number; avgReturnPct: number
  maxDrawdownPct: number; totalReturnPct: number; buyAndHoldReturnPct: number; vsBuyAndHoldPct: number
}

interface CompletedTrade {
  entryIdx: number; exitIdx: number; entryPrice: number; exitPrice: number; returnPct: number
}

const computeMetricsFromTrades = (
  id: string, strategyName: string, ruleDescription: string,
  candles: KlineCandle[], trades: CompletedTrade[], volumeConfirmationLabel?: 'with' | 'without'
): BacktestStrategyResult => {
  const firstClose = candles[0]?.close ?? 1, lastClose = candles[candles.length - 1]?.close ?? firstClose
  const buyAndHoldReturnPct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0

  if (trades.length === 0) {
    return {
      id, strategyName, volumeConfirmationLabel, ruleDescription,
      tradesCount: 0, winRatePct: 0, avgReturnPct: 0, maxDrawdownPct: 0, totalReturnPct: 0,
      buyAndHoldReturnPct: Number(buyAndHoldReturnPct.toFixed(2)),
      vsBuyAndHoldPct: Number((-buyAndHoldReturnPct).toFixed(2)),
    }
  }

  let equity = 1, peak = 1, maxDd = 0, wins = 0, sumRet = 0
  for (const t of trades) {
    if (t.returnPct > 0) wins += 1
    sumRet += t.returnPct
    equity *= 1 + t.returnPct / 100
    if (equity > peak) peak = equity
    const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0
    if (dd > maxDd) maxDd = dd
  }

  const totalReturnPct = (equity - 1) * 100
  return {
    id, strategyName, volumeConfirmationLabel, ruleDescription,
    tradesCount: trades.length,
    winRatePct: Number(((wins / trades.length) * 100).toFixed(1)),
    avgReturnPct: Number((sumRet / trades.length).toFixed(2)),
    maxDrawdownPct: Number(maxDd.toFixed(2)),
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    buyAndHoldReturnPct: Number(buyAndHoldReturnPct.toFixed(2)),
    vsBuyAndHoldPct: Number((totalReturnPct - buyAndHoldReturnPct).toFixed(2)),
  }
}

const runMaCrossoverTrades = (candles: KlineCandle[], shortP: number, longP: number): CompletedTrade[] => {
  const closes = candles.map((c) => c.close)
  const shortMa = calculateSMA(closes, shortP), longMa = calculateSMA(closes, longP)
  const trades: CompletedTrade[] = []
  let entryIdx: number | null = null
  for (let i = 1; i < candles.length; i++) {
    const sPrev = shortMa[i - 1], lPrev = longMa[i - 1], sCur = shortMa[i], lCur = longMa[i]
    if (sPrev === null || lPrev === null || sCur === null || lCur === null) continue
    if (entryIdx === null && sPrev <= lPrev && sCur > lCur) entryIdx = i
    else if (entryIdx !== null && sPrev >= lPrev && sCur < lCur) {
      const ep = candles[entryIdx].close, xp = candles[i].close
      trades.push({ entryIdx, exitIdx: i, entryPrice: ep, exitPrice: xp, returnPct: ((xp - ep) / ep) * 100 })
      entryIdx = null
    }
  }
  if (entryIdx !== null && entryIdx < candles.length - 1) {
    const ep = candles[entryIdx].close, xp = candles[candles.length - 1].close
    trades.push({ entryIdx, exitIdx: candles.length - 1, entryPrice: ep, exitPrice: xp, returnPct: ((xp - ep) / ep) * 100 })
  }
  return trades
}

const runRsiMeanReversionTrades = (
  candles: KlineCandle[], oversold: number, overbought: number, maPeriod: number, holdingBars: number
): CompletedTrade[] => {
  const closes = candles.map((c) => c.close), rsi = calculateRSI(closes, 14), ma = calculateSMA(closes, maPeriod)
  const trades: CompletedTrade[] = []
  let entryIdx: number | null = null
  for (let i = 1; i < candles.length; i++) {
    const rPrev = rsi[i - 1], rCur = rsi[i], maCur = ma[i]
    if (rPrev === null || rCur === null || maCur === null) continue
    const price = candles[i].close
    if (entryIdx === null) {
      if (rPrev <= oversold && rCur > oversold && price > maCur) entryIdx = i
    } else if (rCur >= overbought || i - entryIdx >= holdingBars) {
      const ep = candles[entryIdx].close
      trades.push({ entryIdx, exitIdx: i, entryPrice: ep, exitPrice: price, returnPct: ((price - ep) / ep) * 100 })
      entryIdx = null
    }
  }
  return trades
}

const runMacdCrossoverTrades = (candles: KlineCandle[], fastP = 12, slowP = 26, sigP = 9): CompletedTrade[] => {
  const macd = calculateMACD(candles.map((c) => c.close), fastP, slowP, sigP)
  const trades: CompletedTrade[] = []
  let entryIdx: number | null = null
  for (let i = 1; i < candles.length; i++) {
    const prev = macd[i - 1], cur = macd[i]
    if (!prev || !cur || prev.macd === null || prev.signal === null || cur.macd === null || cur.signal === null) continue
    if (entryIdx === null && prev.macd <= prev.signal && cur.macd > cur.signal) entryIdx = i
    else if (entryIdx !== null && prev.macd >= prev.signal && cur.macd < cur.signal) {
      const ep = candles[entryIdx].close, xp = candles[i].close
      trades.push({ entryIdx, exitIdx: i, entryPrice: ep, exitPrice: xp, returnPct: ((xp - ep) / ep) * 100 })
      entryIdx = null
    }
  }
  return trades
}

const runRsiDivergenceTrades = (
  candles: KlineCandle[], lookback: number, requireVolumeConfirmation: boolean, holdingBars: number
): CompletedTrade[] => {
  const byIdx = new Map(detectRsiDivergences(candles, lookback, 14, 20).map((d) => [d.index, d]))
  const trades: CompletedTrade[] = []
  let entryIdx: number | null = null
  for (let i = 0; i < candles.length; i++) {
    const div = byIdx.get(i)
    const eligible = div ? (!requireVolumeConfirmation || div.volumeConfirmed) : false
    if (entryIdx === null) {
      if (div && div.kind === 'bullish' && eligible) entryIdx = i
    } else if ((div && div.kind === 'bearish' && eligible) || i - entryIdx >= holdingBars) {
      const ep = candles[entryIdx].close, xp = candles[i].close
      trades.push({ entryIdx, exitIdx: i, entryPrice: ep, exitPrice: xp, returnPct: ((xp - ep) / ep) * 100 })
      entryIdx = null
    }
  }
  return trades
}

const runEngulfingPatternTrades = (
  candles: KlineCandle[], holdingBars: number, minBodyRatio: number, trendBars: number
): CompletedTrade[] => {
  const detected = detectCandlestickPatterns(candles, { engulfingMinBodyRatio: minBodyRatio, trendLookbackBars: trendBars })
  const byIdx = new Map<number, 'bullish_engulfing' | 'bearish_engulfing'>()
  for (const p of detected) {
    if (p.patternKey === 'bullish_engulfing' || p.patternKey === 'bearish_engulfing') {
      byIdx.set(p.index, p.patternKey)
    }
  }
  const trades: CompletedTrade[] = []
  let entryIdx: number | null = null
  for (let i = 0; i < candles.length; i++) {
    const pat = byIdx.get(i)
    if (entryIdx === null) {
      if (pat === 'bullish_engulfing') entryIdx = i
    } else if (pat === 'bearish_engulfing' || i - entryIdx >= holdingBars) {
      const ep = candles[entryIdx].close, xp = candles[i].close
      trades.push({ entryIdx, exitIdx: i, entryPrice: ep, exitPrice: xp, returnPct: ((xp - ep) / ep) * 100 })
      entryIdx = null
    }
  }
  return trades
}

export const runAllHistoricalBacktests = (
  candles: KlineCandle[], config: BacktestConfig = DEFAULT_BACKTEST_CONFIG
): BacktestStrategyResult[] => {
  const shortP = Math.max(2, Math.min(100, config.maShortPeriod)), longP = Math.max(shortP + 1, Math.min(180, config.maLongPeriod))
  const holdBars = Math.max(2, Math.min(60, config.rsiHoldingBars)), divLb = Math.max(2, Math.min(25, config.divergenceLookback))
  const fastM = Math.max(2, Math.min(50, config.macdFastPeriod ?? 12)), slowM = Math.max(fastM + 1, Math.min(100, config.macdSlowPeriod ?? 26)), sigM = Math.max(2, Math.min(40, config.macdSignalPeriod ?? 9))
  const engRatio = Math.max(1, Math.min(2, config.engulfingMinBodyRatio ?? 1.05))
  const engTrend = Math.max(2, Math.min(20, Math.round(config.engulfingTrendBars ?? 5)))

  const rows: BacktestStrategyResult[] = [
    computeMetricsFromTrades('ma-crossover', `MA Crossover (${shortP}/${longP})`, `Enter when SMA(${shortP}) crosses above SMA(${longP}); exit on downward cross.`, candles, runMaCrossoverTrades(candles, shortP, longP)),
    computeMetricsFromTrades('rsi-mean-reversion', 'RSI Mean Reversion', `Enter when RSI(14) crosses up from ${config.rsiOversold} with Price > SMA(${config.rsiMaPeriod}); exit at RSI >= ${config.rsiOverbought} or ${holdBars} bars.`, candles, runRsiMeanReversionTrades(candles, config.rsiOversold, config.rsiOverbought, config.rsiMaPeriod, holdBars)),
    computeMetricsFromTrades('macd-crossover', `MACD Crossover (${fastM}, ${slowM}, ${sigM})`, `Enter on bullish MACD(${fastM},${slowM}) line cross above ${sigM}-period EMA line; exit on downward cross.`, candles, runMacdCrossoverTrades(candles, fastM, slowM, sigM)),
    computeMetricsFromTrades('rsi-div-with-vol', 'RSI Divergence (with volume confirmation)', `Bullish/bearish ${divLb}-bar price-RSI divergence confirmed by volume > 20-period SMA.`, candles, runRsiDivergenceTrades(candles, divLb, true, holdBars), 'with'),
    computeMetricsFromTrades('rsi-div-without-vol', 'RSI Divergence (without volume confirmation)', `Bullish/bearish ${divLb}-bar price-RSI divergence without 20-period volume filter (comparison row).`, candles, runRsiDivergenceTrades(candles, divLb, false, holdBars), 'without'),
  ]
  if (config.includeEngulfingStrategy !== false) {
    rows.push(
      computeMetricsFromTrades(
        'candlestick-engulfing',
        'trade on Bullish/Bearish Engulfing (Candlestick Pattern)',
        `Enter at close of Bullish Engulfing (body ≥${engRatio.toFixed(2)}x prior after ${engTrend}-bar decline); exit on Bearish Engulfing or ${holdBars} bars.`,
        candles,
        runEngulfingPatternTrades(candles, holdBars, engRatio, engTrend)
      )
    )
  }
  return rows
}

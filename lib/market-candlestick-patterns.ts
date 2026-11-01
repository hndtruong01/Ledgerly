// lib/market-candlestick-patterns.ts — Geometric candlestick pattern detection (10 patterns) with configurable body/wick/trend thresholds and empirical accuracy context
import type { KlineCandle } from '@/lib/indicators'

export type CandlestickPatternKey =
  | 'doji' | 'hammer' | 'inverted_hammer' | 'hanging_man' | 'shooting_star'
  | 'bullish_engulfing' | 'bearish_engulfing' | 'morning_star' | 'evening_star'
  | 'three_white_soldiers' | 'three_black_crows'

export type CandlestickPatternSpan = 'single-candle' | 'two-candle' | 'three-candle'

export interface CandlestickPatternThresholds {
  dojiMaxBodyToRange: number; longWickMinToBody: number; oppWickMaxToRange: number
  pinbarMaxBodyToRange: number; trendLookbackBars: number; priorTrendMinChangePct: number
  engulfingMinBodyRatio: number; starOuterMinBodyToRange: number; starMiddleMaxBodyToRange: number
  soldiersMinBodyToRange: number; soldiersMaxClosingWickToRange: number
}

export const DEFAULT_PATTERN_THRESHOLDS: CandlestickPatternThresholds = {
  dojiMaxBodyToRange: 0.1, longWickMinToBody: 2.0, oppWickMaxToRange: 0.15,
  pinbarMaxBodyToRange: 0.35, trendLookbackBars: 5, priorTrendMinChangePct: 0.4,
  engulfingMinBodyRatio: 1.05, starOuterMinBodyToRange: 0.5, starMiddleMaxBodyToRange: 0.3,
  soldiersMinBodyToRange: 0.55, soldiersMaxClosingWickToRange: 0.25,
}

export interface DetectedCandlestickPattern {
  id: string; index: number; time: number; price: number
  patternKey: CandlestickPatternKey; patternName: string; candleSpan: CandlestickPatternSpan
  shortCode: string; position: 'aboveBar' | 'belowBar'; color: string
  geometrySummary: string; historicalAccuracyNote: string
}

const ACCURACY_NOTES: Record<CandlestickPatternSpan, string> = {
  'single-candle': 'Single-candle patterns: under ~50–55% historical directional accuracy in published empirical studies (near coin-flip without multi-factor context).',
  'two-candle': 'Two-candle patterns: ~63–65% historical accuracy in published candlestick studies (Bulkowski), though subject to regime and volatility shifts.',
  'three-candle': 'Three-candle patterns: ~66–78% historical accuracy in published studies across liquid markets, with lower occurrence frequency.',
}

interface CandleMetrics {
  range: number; body: number; bodyToRange: number; upperWick: number; lowerWick: number
  bodyTop: number; bodyBottom: number; bodyMid: number; isUp: boolean; isDown: boolean
}

const measureCandle = (c: KlineCandle): CandleMetrics => {
  const range = Math.max(0, c.high - c.low), body = Math.abs(c.close - c.open)
  const bodyTop = Math.max(c.open, c.close), bodyBottom = Math.min(c.open, c.close)
  return {
    range, body, bodyToRange: range > 0 ? body / range : 0,
    upperWick: Math.max(0, c.high - bodyTop), lowerWick: Math.max(0, bodyBottom - c.low),
    bodyTop, bodyBottom, bodyMid: (c.open + c.close) / 2, isUp: c.close > c.open, isDown: c.close < c.open,
  }
}

const getPriorTrend = (candles: KlineCandle[], firstPatternIdx: number, lookback: number, minPct: number): 'up' | 'down' | 'flat' => {
  const lb = Math.max(2, Math.round(lookback))
  if (firstPatternIdx < lb) return 'flat'
  const startClose = candles[firstPatternIdx - lb].close, endClose = candles[firstPatternIdx - 1].close
  if (startClose <= 0) return 'flat'
  const pct = ((endClose - startClose) / startClose) * 100
  return pct >= minPct ? 'up' : pct <= -minPct ? 'down' : 'flat'
}

export const detectCandlestickPatterns = (
  candles: KlineCandle[], rawThresholds: Partial<CandlestickPatternThresholds> = {}
): DetectedCandlestickPattern[] => {
  const cfg: CandlestickPatternThresholds = { ...DEFAULT_PATTERN_THRESHOLDS, ...rawThresholds }
  if (candles.length === 0) return []
  const metrics = candles.map(measureCandle)
  const out: DetectedCandlestickPattern[] = []

  const pushPattern = (
    idx: number, patternKey: CandlestickPatternKey, patternName: string, candleSpan: CandlestickPatternSpan,
    shortCode: string, position: 'aboveBar' | 'belowBar', color: string, geometrySummary: string
  ): void => {
    const c = candles[idx]
    out.push({
      id: `${c.time}-${patternKey}`, index: idx, time: c.time, price: position === 'belowBar' ? c.low : c.high,
      patternKey, patternName, candleSpan, shortCode, position, color, geometrySummary,
      historicalAccuracyNote: ACCURACY_NOTES[candleSpan],
    })
  }

  for (let i = 0; i < candles.length; i++) {
    const m = metrics[i]
    if (m.range <= 0) continue
    const effBody = Math.max(m.body, m.range * 0.02)
    const trend1 = getPriorTrend(candles, i, cfg.trendLookbackBars, cfg.priorTrendMinChangePct)

    if (m.bodyToRange <= cfg.dojiMaxBodyToRange) {
      pushPattern(i, 'doji', 'Doji', 'single-candle', 'DOJI', 'aboveBar', '#94a3b8', `Body/Range ${(m.bodyToRange * 100).toFixed(1)}% (≤${(cfg.dojiMaxBodyToRange * 100).toFixed(0)}%)`)
    } else if (m.bodyToRange <= cfg.pinbarMaxBodyToRange) {
      const lowerRatio = m.lowerWick / effBody, upperRatio = m.upperWick / effBody
      const upperShare = m.upperWick / m.range, lowerShare = m.lowerWick / m.range
      if (trend1 === 'down' && lowerRatio >= cfg.longWickMinToBody && upperShare <= cfg.oppWickMaxToRange) {
        pushPattern(i, 'hammer', 'Hammer', 'single-candle', 'HMR', 'belowBar', '#38bdf8', `Lower wick ${lowerRatio.toFixed(1)}x body · Upper ${(upperShare * 100).toFixed(0)}% range`)
      }
      if (trend1 === 'down' && upperRatio >= cfg.longWickMinToBody && lowerShare <= cfg.oppWickMaxToRange) {
        pushPattern(i, 'inverted_hammer', 'Inverted Hammer', 'single-candle', 'IHMR', 'belowBar', '#38bdf8', `Upper wick ${upperRatio.toFixed(1)}x body · Lower ${(lowerShare * 100).toFixed(0)}% range`)
      }
      if (trend1 === 'up' && lowerRatio >= cfg.longWickMinToBody && upperShare <= cfg.oppWickMaxToRange) {
        pushPattern(i, 'hanging_man', 'Hanging Man', 'single-candle', 'HMAN', 'aboveBar', '#f59e0b', `Lower wick ${lowerRatio.toFixed(1)}x body · Upper ${(upperShare * 100).toFixed(0)}% range`)
      }
      if (trend1 === 'up' && upperRatio >= cfg.longWickMinToBody && lowerShare <= cfg.oppWickMaxToRange) {
        pushPattern(i, 'shooting_star', 'Shooting Star', 'single-candle', 'SSTR', 'aboveBar', '#f59e0b', `Upper wick ${upperRatio.toFixed(1)}x body · Lower ${(lowerShare * 100).toFixed(0)}% range`)
      }
    }

    if (i >= 1) {
      const mPrev = metrics[i - 1], trend2 = getPriorTrend(candles, i - 1, cfg.trendLookbackBars, cfg.priorTrendMinChangePct)
      if (mPrev.body > 0 && m.body >= mPrev.body * cfg.engulfingMinBodyRatio) {
        const bodyRatio = m.body / mPrev.body
        if (trend2 === 'down' && mPrev.isDown && m.isUp && candles[i].open <= candles[i - 1].close && candles[i].close >= candles[i - 1].open) {
          pushPattern(i, 'bullish_engulfing', 'Bullish Engulfing', 'two-candle', 'B-ENG', 'belowBar', '#22d3ee', `Body ${bodyRatio.toFixed(2)}x prior candle after ${cfg.trendLookbackBars}-bar decline`)
        }
        if (trend2 === 'up' && mPrev.isUp && m.isDown && candles[i].open >= candles[i - 1].close && candles[i].close <= candles[i - 1].open) {
          pushPattern(i, 'bearish_engulfing', 'Bearish Engulfing', 'two-candle', 'BR-ENG', 'aboveBar', '#fb923c', `Body ${bodyRatio.toFixed(2)}x prior candle after ${cfg.trendLookbackBars}-bar advance`)
        }
      }
    }

    if (i >= 2) {
      const m1 = metrics[i - 2], m2 = metrics[i - 1], m3 = m
      const c1 = candles[i - 2], c2 = candles[i - 1], c3 = candles[i]
      const trend3 = getPriorTrend(candles, i - 2, cfg.trendLookbackBars, cfg.priorTrendMinChangePct)
      const starBodies = m1.bodyToRange >= cfg.starOuterMinBodyToRange && m2.bodyToRange <= cfg.starMiddleMaxBodyToRange && m3.bodyToRange >= cfg.starOuterMinBodyToRange

      if (trend3 === 'down' && m1.isDown && m3.isUp && starBodies && m2.bodyMid < m1.bodyMid && c3.close >= m1.bodyMid) {
        pushPattern(i, 'morning_star', 'Morning Star', 'three-candle', 'M-STAR', 'belowBar', '#a78bfa', `C1/C3 body ≥${(cfg.starOuterMinBodyToRange * 100).toFixed(0)}%, Star body ${(m2.bodyToRange * 100).toFixed(0)}%`)
      }
      if (trend3 === 'up' && m1.isUp && m3.isDown && starBodies && m2.bodyMid > m1.bodyMid && c3.close <= m1.bodyMid) {
        pushPattern(i, 'evening_star', 'Evening Star', 'three-candle', 'E-STAR', 'aboveBar', '#f472b6', `C1/C3 body ≥${(cfg.starOuterMinBodyToRange * 100).toFixed(0)}%, Star body ${(m2.bodyToRange * 100).toFixed(0)}%`)
      }

      if (m1.bodyToRange >= cfg.soldiersMinBodyToRange && m2.bodyToRange >= cfg.soldiersMinBodyToRange && m3.bodyToRange >= cfg.soldiersMinBodyToRange) {
        const upWicksSmall = m1.upperWick / m1.range <= cfg.soldiersMaxClosingWickToRange && m2.upperWick / m2.range <= cfg.soldiersMaxClosingWickToRange && m3.upperWick / m3.range <= cfg.soldiersMaxClosingWickToRange
        if (trend3 === 'down' && m1.isUp && m2.isUp && m3.isUp && upWicksSmall && c2.close > c1.close && c3.close > c2.close && c2.open >= c1.open && c2.open <= c1.close && c3.open >= c2.open && c3.open <= c2.close) {
          pushPattern(i, 'three_white_soldiers', 'Three White Soldiers', 'three-candle', '3WS', 'belowBar', '#38bdf8', `3 consecutive up-bars with body/range ≥${(cfg.soldiersMinBodyToRange * 100).toFixed(0)}%`)
        }
        const lowWicksSmall = m1.lowerWick / m1.range <= cfg.soldiersMaxClosingWickToRange && m2.lowerWick / m2.range <= cfg.soldiersMaxClosingWickToRange && m3.lowerWick / m3.range <= cfg.soldiersMaxClosingWickToRange
        if (trend3 === 'up' && m1.isDown && m2.isDown && m3.isDown && lowWicksSmall && c2.close < c1.close && c3.close < c2.close && c2.open <= c1.open && c2.open >= c1.close && c3.open <= c2.open && c3.open >= c2.close) {
          pushPattern(i, 'three_black_crows', 'Three Black Crows', 'three-candle', '3BC', 'aboveBar', '#f59e0b', `3 consecutive down-bars with body/range ≥${(cfg.soldiersMinBodyToRange * 100).toFixed(0)}%`)
        }
      }
    }
  }

  return out
}

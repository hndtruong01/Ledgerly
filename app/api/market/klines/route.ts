// app/api/market/klines/route.ts — Server-side Binance historical klines proxy supporting 200, 1000, and full paginated history with rate-limit guard and caching

import { NextRequest, NextResponse } from 'next/server'
import type { KlineCandle } from '@/lib/indicators'
import {
  BINANCE_DATA_HOST,
  getObservedBinanceWeight,
  recordBinanceWeightHeader,
  WEIGHT_GUARD_CEILING,
} from '@/lib/market-proxy'
import {
  type BacktestDataRange,
  buildDeterministicKlines,
  normalizeMarketSymbol,
} from '@/lib/markets-data'
import { MARKET_INTERVALS, type MarketInterval } from '@/lib/url-state/markets-url'

interface KlinesProxyResponse {
  ok: boolean
  symbol: string
  interval: MarketInterval
  range: BacktestDataRange
  source: 'binance-proxy' | 'cached' | 'deterministic-fallback'
  usedWeight1m: number
  candles: KlineCandle[]
}

const KLINES_PROXY_CACHE_TTL_MS = 300_000
const FULL_HISTORY_MAX_PAGES = 3
const FULL_HISTORY_FALLBACK_COUNT = 2400

const klinesProxyCache = new Map<
  string,
  { expiresAt: number; candles: KlineCandle[]; source: 'binance-proxy' | 'deterministic-fallback' }
>()

const isMarketInterval = (val: string): val is MarketInterval =>
  MARKET_INTERVALS.some((iv) => iv === val)

const isBacktestRange = (val: string): val is BacktestDataRange =>
  val === '200' || val === '1000' || val === 'full'

const parseRow = (row: unknown): KlineCandle | null => {
  if (!Array.isArray(row) || row.length < 6) return null
  const t = Number(row[0])
  const o = parseFloat(String(row[1]))
  const h = parseFloat(String(row[2]))
  const l = parseFloat(String(row[3]))
  const c = parseFloat(String(row[4]))
  const v = parseFloat(String(row[5]))
  if (
    !Number.isFinite(t) ||
    !Number.isFinite(o) ||
    !Number.isFinite(h) ||
    !Number.isFinite(l) ||
    !Number.isFinite(c) ||
    !Number.isFinite(v)
  ) {
    return null
  }
  return { time: Math.floor(t / 1000), open: o, high: h, low: l, close: c, volume: v }
}

const fetchBinanceBatch = async (
  pair: string,
  interval: MarketInterval,
  limit: number,
  endTimeMs?: number
): Promise<KlineCandle[]> => {
  const weightCost = limit > 500 ? 5 : 2
  if (getObservedBinanceWeight() + weightCost > WEIGHT_GUARD_CEILING) {
    throw new Error('BINANCE_WEIGHT_LIMIT_GUARD')
  }
  const endParam = endTimeMs ? `&endTime=${endTimeMs}` : ''
  const url = `${BINANCE_DATA_HOST}/api/v3/klines?symbol=${pair}&interval=${interval}&limit=${limit}${endParam}`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  recordBinanceWeightHeader(res.headers, weightCost)
  if (!res.ok) throw new Error(`BINANCE_KLINES_HTTP_${res.status}`)
  const raw: unknown = await res.json()
  if (!Array.isArray(raw)) return []
  const out: KlineCandle[] = []
  for (const item of raw) {
    const parsed = parseRow(item)
    if (parsed) out.push(parsed)
  }
  return out
}

export async function GET(req: NextRequest): Promise<NextResponse<KlinesProxyResponse>> {
  const { searchParams } = new URL(req.url)
  const symbol = normalizeMarketSymbol(searchParams.get('symbol') ?? 'BTC')
  const rawInterval = searchParams.get('interval') ?? '1h'
  const interval: MarketInterval = isMarketInterval(rawInterval) ? rawInterval : '1h'
  const rawRange = searchParams.get('range') ?? '200'
  const range: BacktestDataRange = isBacktestRange(rawRange) ? rawRange : '200'
  const fallbackPrice = Number(searchParams.get('fallbackPrice') ?? '2500') || 2500
  const fallbackChange = Number(searchParams.get('fallbackChange') ?? '1.2') || 1.2

  const cacheKey = `${symbol}:${interval}:${range}`
  const now = Date.now()
  const hit = klinesProxyCache.get(cacheKey)
  if (hit && now < hit.expiresAt) {
    return NextResponse.json({
      ok: true,
      symbol,
      interval,
      range,
      source: 'cached',
      usedWeight1m: getObservedBinanceWeight(),
      candles: hit.candles,
    })
  }

  const pair = symbol === 'POL' ? 'POLUSDT' : `${symbol}USDT`
  try {
    if (range === '200' || range === '1000') {
      const targetLimit = range === '1000' ? 1000 : 200
      const candles = await fetchBinanceBatch(pair, interval, targetLimit)
      if (candles.length >= 20) {
        klinesProxyCache.set(cacheKey, {
          expiresAt: now + KLINES_PROXY_CACHE_TTL_MS,
          candles,
          source: 'binance-proxy',
        })
        return NextResponse.json({
          ok: true,
          symbol,
          interval,
          range,
          source: 'binance-proxy',
          usedWeight1m: getObservedBinanceWeight(),
          candles,
        })
      }
    } else {
      const segments: KlineCandle[][] = []
      let endTimeMs: number | undefined
      for (let page = 0; page < FULL_HISTORY_MAX_PAGES; page++) {
        const batch = await fetchBinanceBatch(pair, interval, 1000, endTimeMs)
        if (batch.length === 0) break
        segments.unshift(batch)
        if (batch.length < 1000) break
        endTimeMs = batch[0].time * 1000 - 1
      }
      const merged = segments.flat()
      const byTime = new Map<number, KlineCandle>()
      for (const c of merged) byTime.set(c.time, c)
      const deduped = Array.from(byTime.values()).sort((a, b) => a.time - b.time)
      if (deduped.length >= 20) {
        klinesProxyCache.set(cacheKey, {
          expiresAt: now + KLINES_PROXY_CACHE_TTL_MS,
          candles: deduped,
          source: 'binance-proxy',
        })
        return NextResponse.json({
          ok: true,
          symbol,
          interval,
          range,
          source: 'binance-proxy',
          usedWeight1m: getObservedBinanceWeight(),
          candles: deduped,
        })
      }
    }
  } catch {}

  const targetCount = range === '200' ? 200 : range === '1000' ? 1000 : FULL_HISTORY_FALLBACK_COUNT
  const synth = buildDeterministicKlines(symbol, interval, fallbackPrice, fallbackChange, targetCount)
  klinesProxyCache.set(cacheKey, {
    expiresAt: now + 60_000,
    candles: synth,
    source: 'deterministic-fallback',
  })
  return NextResponse.json({
    ok: true,
    symbol,
    interval,
    range,
    source: 'deterministic-fallback',
    usedWeight1m: getObservedBinanceWeight(),
    candles: synth,
  })
}

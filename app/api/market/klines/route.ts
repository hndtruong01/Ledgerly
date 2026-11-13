// app/api/market/klines/route.ts — Historical candlestick klines endpoint for chart and backtest ranges (200, 1000, full)
import { NextRequest, NextResponse } from 'next/server'
import type { KlineCandle } from '@/lib/indicators'
import { BINANCE_DATA_HOST, recordBinanceWeightHeader } from '@/lib/market-proxy'
import {
  type BacktestDataRange,
  buildDeterministicKlines,
  normalizeMarketSymbol,
} from '@/lib/markets-data'
import { MARKET_INTERVALS, type MarketInterval } from '@/lib/url-state/markets-url'

const isMarketInterval = (val: string): val is MarketInterval =>
  MARKET_INTERVALS.some((i) => i === val)

const parseKlineRow = (row: unknown): KlineCandle | null => {
  if (!Array.isArray(row) || row.length < 6) return null
  const [tRaw, oRaw, hRaw, lRaw, cRaw, vRaw] = row
  const t = Number(tRaw), o = parseFloat(String(oRaw)), h = parseFloat(String(hRaw))
  const l = parseFloat(String(lRaw)), c = parseFloat(String(cRaw)), v = parseFloat(String(vRaw))
  if (!Number.isFinite(t) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || !Number.isFinite(v)) {
    return null
  }
  return { time: Math.floor(t / 1000), open: o, high: h, low: l, close: c, volume: v }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const sp = req.nextUrl.searchParams
    const symbol = normalizeMarketSymbol(sp.get('symbol') ?? 'BTC')
    const rawInterval = (sp.get('interval') ?? '1h').trim()
    const interval: MarketInterval = isMarketInterval(rawInterval) ? rawInterval : '1h'
    const rawRange = sp.get('range') ?? '200'
    const range: BacktestDataRange = rawRange === '1000' || rawRange === 'full' ? rawRange : '200'
    const fallbackPrice = parseFloat(sp.get('fallbackPrice') ?? '65000') || 65000
    const fallbackChange = parseFloat(sp.get('fallbackChange') ?? '1.2') || 1.2
    const limit = range === '200' ? 200 : 1000

    try {
      const pair = `${symbol}USDT`
      const res = await fetch(
        `${BINANCE_DATA_HOST}/api/v3/klines?symbol=${pair}&interval=${interval}&limit=${limit}`,
        { headers: { Accept: 'application/json' } },
      )
      recordBinanceWeightHeader(res.headers, 2)
      if (res.ok) {
        const raw: unknown = await res.json()
        if (Array.isArray(raw)) {
          const candles = raw.map(parseKlineRow).filter((x): x is KlineCandle => x !== null)
          if (candles.length >= 20) {
            return NextResponse.json({ ok: true, symbol, interval, range, candles })
          }
        }
      }
    } catch {}

    const count = range === '200' ? 200 : range === '1000' ? 1000 : 2400
    const candles = buildDeterministicKlines(symbol, interval, fallbackPrice, fallbackChange, count)
    return NextResponse.json({ ok: true, symbol, interval, range, candles })
  } catch {
    return NextResponse.json({ ok: false, candles: [] }, { status: 500 })
  }
}

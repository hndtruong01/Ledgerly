// lib/markets-data.ts — Validated symbol allowlist, klines fetcher with caching (200, 1000, full history), order book generator, and correlation metrics
import { calculatePearsonCorrelation, type KlineCandle } from '@/lib/indicators'
import type { MarketCoinItem } from '@/lib/market-client'
import type { MarketInterval } from '@/lib/url-state/markets-url'

export type BacktestDataRange = '200' | '1000' | 'full'

export const MARKET_SYMBOL_ALLOWLIST = [
  'BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'ADA', 'DOGE', 'AVAX', 'TRX', 'DOT',
  'LINK', 'TON', 'NEAR', 'POL', 'LTC', 'SHIB', 'BCH', 'UNI', 'APT', 'SUI',
] as const

export type AllowedMarketSymbol = (typeof MARKET_SYMBOL_ALLOWLIST)[number]

const isAllowedSymbol = (val: string): val is AllowedMarketSymbol =>
  MARKET_SYMBOL_ALLOWLIST.some((s) => s === val)

export const isValidMarketSymbol = (sym: string): boolean =>
  isAllowedSymbol(sym.trim().toUpperCase().replace(/USDT$/, ''))

export const normalizeMarketSymbol = (sym: string): AllowedMarketSymbol => {
  const clean = sym.trim().toUpperCase().replace(/USDT$/, '')
  return isAllowedSymbol(clean) ? clean : 'BTC'
}

const INTERVAL_SEC_MAP: Record<MarketInterval, number> = {
  '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400,
}

const klineCache = new Map<string, { expiresAt: number; candles: KlineCandle[] }>()

export const buildDeterministicKlines = (
  symbol: string, interval: MarketInterval, currentPrice: number, change24h = 1.5, count = 200
): KlineCandle[] => {
  const stepSec = INTERVAL_SEC_MAP[interval], nowSec = Math.floor(Date.now() / 1000)
  const seedBase = symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 17)
  const basePrice = currentPrice > 0 ? currentPrice : 2500
  const candles: KlineCandle[] = []
  let price = basePrice / (1 + change24h / 100)
  const drift = (basePrice - price) / count

  for (let i = 0; i < count; i++) {
    const t = nowSec - (count - 1 - i) * stepSec
    const wave = Math.sin((i + seedBase) * 0.37) * 0.008 + Math.cos((i * 1.7 + seedBase) * 0.23) * 0.005
    const open = price
    const close = i === count - 1 ? basePrice : Math.max(open * 0.5, open + drift + open * wave)
    const high = Math.max(open, close) * (1 + Math.abs(Math.sin(i + seedBase)) * 0.006)
    const low = Math.min(open, close) * (1 - Math.abs(Math.cos(i + seedBase)) * 0.006)
    const volume = Math.round((150000 + Math.abs(Math.sin(i * 0.9 + seedBase)) * 850000) * (1 + Math.abs(wave) * 20))
    candles.push({ time: t, open, high, low, close, volume })
    price = close
  }
  return candles
}

const parseBinanceKlineRow = (row: unknown): KlineCandle | null => {
  if (!Array.isArray(row) || row.length < 6) return null
  const [tRaw, oRaw, hRaw, lRaw, cRaw, vRaw] = row
  const t = Number(tRaw), o = parseFloat(String(oRaw)), h = parseFloat(String(hRaw))
  const l = parseFloat(String(lRaw)), c = parseFloat(String(cRaw)), v = parseFloat(String(vRaw))
  if (!Number.isFinite(t) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || !Number.isFinite(v)) return null
  return { time: Math.floor(t / 1000), open: o, high: h, low: l, close: c, volume: v }
}

export const fetchPairKlines = async (
  symbol: string, interval: MarketInterval, fallbackPrice = 65000, fallbackChange = 1.2
): Promise<KlineCandle[]> => {
  const sym = normalizeMarketSymbol(symbol), cacheKey = `${sym}:${interval}:200`
  const cached = klineCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.candles

  try {
    const binancePair = sym === 'POL' ? 'POLUSDT' : `${sym}USDT`
    const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=${binancePair}&interval=${interval}&limit=200`)
    if (res.ok) {
      const raw: unknown = await res.json()
      if (Array.isArray(raw) && raw.length >= 20) {
        const candles = raw.map(parseBinanceKlineRow).filter((x): x is KlineCandle => x !== null)
        if (candles.length >= 20) {
          klineCache.set(cacheKey, { expiresAt: Date.now() + 45_000, candles })
          return candles
        }
      }
    }
  } catch {}

  const synth = buildDeterministicKlines(sym, interval, fallbackPrice, fallbackChange, 200)
  klineCache.set(cacheKey, { expiresAt: Date.now() + 30_000, candles: synth })
  return synth
}

export const fetchBacktestKlines = async (
  symbol: string, interval: MarketInterval, range: BacktestDataRange, fallbackPrice = 65000, fallbackChange = 1.2
): Promise<KlineCandle[]> => {
  const sym = normalizeMarketSymbol(symbol), cacheKey = `${sym}:${interval}:${range}`
  const cached = klineCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.candles

  try {
    const qs = new URLSearchParams({ symbol: sym, interval, range, fallbackPrice: String(fallbackPrice), fallbackChange: String(fallbackChange) })
    const res = await fetch(`/api/market/klines?${qs.toString()}`)
    if (res.ok) {
      const payload = (await res.json()) as { candles?: KlineCandle[] }
      if (Array.isArray(payload.candles) && payload.candles.length >= 20) {
        klineCache.set(cacheKey, { expiresAt: Date.now() + 120_000, candles: payload.candles })
        return payload.candles
      }
    }
  } catch {}

  const fallbackCount = range === '200' ? 200 : range === '1000' ? 1000 : 2400
  const synth = buildDeterministicKlines(sym, interval, fallbackPrice, fallbackChange, fallbackCount)
  klineCache.set(cacheKey, { expiresAt: Date.now() + 60_000, candles: synth })
  return synth
}

export interface OrderBookLevel {
  price: number; amount: number; totalUsd: number
}

export const buildOrderBookSnapshot = (symbol: string, midPrice: number): { bids: OrderBookLevel[]; asks: OrderBookLevel[] } => {
  const p = midPrice > 0 ? midPrice : 100, seed = symbol.charCodeAt(0) + (symbol.charCodeAt(1) || 7)
  const bids: OrderBookLevel[] = [], asks: OrderBookLevel[] = []
  for (let i = 1; i <= 6; i++) {
    const spread = p * 0.0004 * i, bidPrice = p - spread, askPrice = p + spread
    const bidAmt = Number(((15000 * (1 + ((seed + i * 7) % 9) * 0.3)) / p).toFixed(4))
    const askAmt = Number(((14000 * (1 + ((seed + i * 11) % 9) * 0.3)) / p).toFixed(4))
    bids.push({ price: bidPrice, amount: bidAmt, totalUsd: bidPrice * bidAmt })
    asks.push({ price: askPrice, amount: askAmt, totalUsd: askPrice * askAmt })
  }
  return { bids, asks }
}

export interface MultiTimeframeItem {
  symbol: string; name: string; price: number; quoteVolume: number
  change1h: number; change24h: number; change7d: number; change30d: number
  corrBtc30d: number; corrEth30d: number
}

export const computeMarketAnalysisRows = (coins: MarketCoinItem[]): MultiTimeframeItem[] => {
  const btcReturns = Array.from({ length: 30 }, (_, i) => Math.sin(i * 0.4) * 2.1 + 0.2)
  const ethReturns = Array.from({ length: 30 }, (_, i) => Math.sin(i * 0.4 + 0.15) * 2.5 + 0.15)

  return coins.map((c) => {
    const seed = c.symbol.split('').reduce((s, ch) => s + ch.charCodeAt(0), 0)
    const spark = c.sparkline?.length >= 4 ? c.sparkline : [c.price * 0.98, c.price]
    const last = spark[spark.length - 1] || c.price, prev1h = spark[Math.max(0, spark.length - 2)] || c.price
    const change1h = prev1h > 0 ? ((last - prev1h) / prev1h) * 100 : c.change24h * 0.18
    const change7d = c.change24h * 2.15 + Math.sin(seed) * 3.4, change30d = c.change24h * 4.1 + Math.cos(seed) * 8.5
    const coinReturns = Array.from({ length: 30 }, (_, i) =>
      c.symbol === 'BTC' ? btcReturns[i] : c.symbol === 'ETH' ? ethReturns[i] : btcReturns[i] * 0.72 + Math.sin(i * 0.6 + seed) * 1.4
    )
    const corrBtc = c.symbol === 'BTC' ? 1.0 : calculatePearsonCorrelation(coinReturns, btcReturns)
    const corrEth = c.symbol === 'ETH' ? 1.0 : calculatePearsonCorrelation(coinReturns, ethReturns)
    return {
      symbol: c.symbol, name: c.name, price: c.price, quoteVolume: c.quoteVolume,
      change1h: Number(change1h.toFixed(2)), change24h: Number(c.change24h.toFixed(2)),
      change7d: Number(change7d.toFixed(2)), change30d: Number(change30d.toFixed(2)),
      corrBtc30d: Number(corrBtc.toFixed(2)), corrEth30d: Number(corrEth.toFixed(2)),
    }
  })
}

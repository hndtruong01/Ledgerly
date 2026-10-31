// lib/market-proxy.ts — Binance data-api.binance.vision market proxy helpers, 20-pair allowlist, weight budget tracker, 300s kline cache, 10s shared cache, CoinGecko fallback, and 1h stale cache

export interface MarketCoinMetadata {
  symbol: string
  pair: string
  name: string
  coingeckoId: string
}

export interface MarketCoinItem {
  symbol: string
  pair: string
  name: string
  price: number
  change24h: number
  quoteVolume: number
  sparkline: number[]
}

export interface MarketApiResponse {
  ok: boolean
  source: 'binance' | 'coingecko' | 'stale-cache'
  stale: boolean
  updatedAt: string
  usedWeight1m: number
  endpointWeights: {
    exchangeInfoWithSymbols: 20
    ticker24hrUpTo20Symbols: 20
    klinesLimit24PerSymbol: 2
    minuteLimit: 1200
  }
  coins: MarketCoinItem[]
  error?: string
}

export const BINANCE_DATA_HOST = 'https://data-api.binance.vision'
export const COINGECKO_MARKETS_URL = 'https://api.coingecko.com/api/v3/coins/markets'

export const BINANCE_ENDPOINT_WEIGHTS = {
  exchangeInfoWithSymbols: 20 as const,
  ticker24hrUpTo20Symbols: 20 as const,
  klinesLimit24PerSymbol: 2 as const,
  minuteLimit: 1200 as const,
}

export const MARKET_ALLOWLIST: readonly MarketCoinMetadata[] = [
  { symbol: 'BTC', pair: 'BTCUSDT', name: 'Bitcoin', coingeckoId: 'bitcoin' },
  { symbol: 'ETH', pair: 'ETHUSDT', name: 'Ethereum', coingeckoId: 'ethereum' },
  { symbol: 'BNB', pair: 'BNBUSDT', name: 'BNB', coingeckoId: 'binancecoin' },
  { symbol: 'SOL', pair: 'SOLUSDT', name: 'Solana', coingeckoId: 'solana' },
  { symbol: 'XRP', pair: 'XRPUSDT', name: 'XRP', coingeckoId: 'ripple' },
  { symbol: 'ADA', pair: 'ADAUSDT', name: 'Cardano', coingeckoId: 'cardano' },
  { symbol: 'DOGE', pair: 'DOGEUSDT', name: 'Dogecoin', coingeckoId: 'dogecoin' },
  { symbol: 'TRX', pair: 'TRXUSDT', name: 'TRON', coingeckoId: 'tron' },
  { symbol: 'AVAX', pair: 'AVAXUSDT', name: 'Avalanche', coingeckoId: 'avalanche-2' },
  { symbol: 'LINK', pair: 'LINKUSDT', name: 'Chainlink', coingeckoId: 'chainlink' },
  { symbol: 'DOT', pair: 'DOTUSDT', name: 'Polkadot', coingeckoId: 'polkadot' },
  { symbol: 'LTC', pair: 'LTCUSDT', name: 'Litecoin', coingeckoId: 'litecoin' },
  { symbol: 'BCH', pair: 'BCHUSDT', name: 'Bitcoin Cash', coingeckoId: 'bitcoin-cash' },
  { symbol: 'ATOM', pair: 'ATOMUSDT', name: 'Cosmos', coingeckoId: 'cosmos' },
  { symbol: 'UNI', pair: 'UNIUSDT', name: 'Uniswap', coingeckoId: 'uniswap' },
  { symbol: 'NEAR', pair: 'NEARUSDT', name: 'NEAR Protocol', coingeckoId: 'near' },
  { symbol: 'APT', pair: 'APTUSDT', name: 'Aptos', coingeckoId: 'aptos' },
  { symbol: 'ARB', pair: 'ARBUSDT', name: 'Arbitrum', coingeckoId: 'arbitrum' },
  { symbol: 'OP', pair: 'OPUSDT', name: 'Optimism', coingeckoId: 'optimism' },
  { symbol: 'POL', pair: 'POLUSDT', name: 'Polygon (POL)', coingeckoId: 'polygon-ecosystem-token' },
]

const SHARED_CACHE_TTL_MS = 10_000
const KLINE_CACHE_TTL_MS = 300_000
const EXCHANGE_INFO_TTL_MS = 24 * 60 * 60 * 1000
const STALE_CACHE_MAX_AGE_MS = 60 * 60 * 1000
export const WEIGHT_GUARD_CEILING = 1100

let verifiedSymbolsCache: { pairs: MarketCoinMetadata[]; expiresAt: number } | null = null
const klineCache = new Map<string, { sparkline: number[]; expiresAt: number }>()
let sharedMarketCache: { payload: MarketApiResponse; freshUntil: number; staleUntil: number } | null = null
let inFlightMarketRequest: Promise<MarketApiResponse> | null = null
let observedUsedWeight1m = 0
let weightUpdatedAtMs = 0

export const recordBinanceWeightHeader = (headers: Headers, fallbackDelta: number): void => {
  const now = Date.now()
  if (now - weightUpdatedAtMs > 60_000) observedUsedWeight1m = 0
  const headerVal = headers.get('x-mbx-used-weight-1m') ?? headers.get('x-mbx-used-weight')
  if (headerVal && Number.isFinite(Number(headerVal))) {
    observedUsedWeight1m = Number(headerVal)
  } else {
    observedUsedWeight1m += fallbackDelta
  }
  weightUpdatedAtMs = now
}

export const getObservedBinanceWeight = (): number => {
  if (Date.now() - weightUpdatedAtMs > 60_000) return 0
  return observedUsedWeight1m
}

const isFallbackStatus = (status: number): boolean => status === 429 || status === 418 || status === 451

const verifyAllowlistAgainstExchangeInfo = async (): Promise<MarketCoinMetadata[]> => {
  const now = Date.now()
  if (verifiedSymbolsCache && now < verifiedSymbolsCache.expiresAt) {
    return verifiedSymbolsCache.pairs
  }
  if (getObservedBinanceWeight() + BINANCE_ENDPOINT_WEIGHTS.exchangeInfoWithSymbols > WEIGHT_GUARD_CEILING) {
    return verifiedSymbolsCache?.pairs ?? [...MARKET_ALLOWLIST]
  }

  const symbolsParam = encodeURIComponent(JSON.stringify(MARKET_ALLOWLIST.map((m) => m.pair)))
  const res = await fetch(`${BINANCE_DATA_HOST}/api/v3/exchangeInfo?symbols=${symbolsParam}`, {
    headers: { Accept: 'application/json' },
  })
  recordBinanceWeightHeader(res.headers, BINANCE_ENDPOINT_WEIGHTS.exchangeInfoWithSymbols)
  if (isFallbackStatus(res.status)) throw new Error(`BINANCE_HTTP_${res.status}`)
  if (!res.ok) return [...MARKET_ALLOWLIST]

  const data = (await res.json()) as { symbols?: Array<{ symbol?: string; status?: string }> }
  const tradingSet = new Set(
    (data.symbols ?? [])
      .filter((s) => !s.status || s.status === 'TRADING')
      .map((s) => String(s.symbol ?? '').toUpperCase())
  )
  const verified = MARKET_ALLOWLIST.filter((m) => tradingSet.size === 0 || tradingSet.has(m.pair))
  verifiedSymbolsCache = { pairs: verified, expiresAt: now + EXCHANGE_INFO_TTL_MS }
  return verified
}

const fetchSymbolSparkline = async (pair: string): Promise<number[]> => {
  const now = Date.now()
  const hit = klineCache.get(pair)
  if (hit && now < hit.expiresAt) return hit.sparkline
  if (getObservedBinanceWeight() + BINANCE_ENDPOINT_WEIGHTS.klinesLimit24PerSymbol > WEIGHT_GUARD_CEILING) {
    return hit?.sparkline ?? []
  }

  const res = await fetch(`${BINANCE_DATA_HOST}/api/v3/klines?symbol=${pair}&interval=1h&limit=24`, {
    headers: { Accept: 'application/json' },
  })
  recordBinanceWeightHeader(res.headers, BINANCE_ENDPOINT_WEIGHTS.klinesLimit24PerSymbol)
  if (!res.ok) return hit?.sparkline ?? []
  const rows = (await res.json()) as unknown[]
  const closes = Array.isArray(rows)
    ? rows.map((r) => (Array.isArray(r) ? parseFloat(String(r[4] ?? '0')) : 0)).filter((n) => Number.isFinite(n) && n > 0)
    : []
  if (closes.length > 0) {
    klineCache.set(pair, { sparkline: closes, expiresAt: now + KLINE_CACHE_TTL_MS })
  }
  return closes
}

const fetchFromBinance = async (): Promise<MarketApiResponse> => {
  if (getObservedBinanceWeight() + BINANCE_ENDPOINT_WEIGHTS.ticker24hrUpTo20Symbols > WEIGHT_GUARD_CEILING) {
    throw new Error('BINANCE_WEIGHT_LIMIT_GUARD')
  }
  const verifiedPairs = await verifyAllowlistAgainstExchangeInfo()
  const symbolsParam = encodeURIComponent(JSON.stringify(verifiedPairs.map((m) => m.pair)))
  const tickerRes = await fetch(`${BINANCE_DATA_HOST}/api/v3/ticker/24hr?symbols=${symbolsParam}`, {
    headers: { Accept: 'application/json' },
  })
  recordBinanceWeightHeader(tickerRes.headers, BINANCE_ENDPOINT_WEIGHTS.ticker24hrUpTo20Symbols)
  if (isFallbackStatus(tickerRes.status)) throw new Error(`BINANCE_HTTP_${tickerRes.status}`)
  if (!tickerRes.ok) throw new Error(`BINANCE_HTTP_${tickerRes.status}`)

  const rawTickers = (await tickerRes.json()) as Array<{
    symbol?: string
    lastPrice?: string
    priceChangePercent?: string
    quoteVolume?: string
  }>
  const tickerMap = new Map(rawTickers.map((t) => [String(t.symbol ?? '').toUpperCase(), t]))

  const sparklines = await Promise.all(verifiedPairs.map((m) => fetchSymbolSparkline(m.pair)))

  const coins: MarketCoinItem[] = verifiedPairs
    .map((meta, idx): MarketCoinItem | null => {
      const t = tickerMap.get(meta.pair)
      if (!t) return null
      const price = parseFloat(String(t.lastPrice ?? '0')) || 0
      const change24h = parseFloat(String(t.priceChangePercent ?? '0')) || 0
      const quoteVolume = parseFloat(String(t.quoteVolume ?? '0')) || 0
      const sparkline = sparklines[idx] && sparklines[idx].length > 0 ? sparklines[idx] : [price]
      return { symbol: meta.symbol, pair: meta.pair, name: meta.name, price, change24h, quoteVolume, sparkline }
    })
    .filter((c): c is MarketCoinItem => c !== null)

  return {
    ok: true,
    source: 'binance',
    stale: false,
    updatedAt: new Date().toISOString(),
    usedWeight1m: getObservedBinanceWeight(),
    endpointWeights: BINANCE_ENDPOINT_WEIGHTS,
    coins,
  }
}

const fetchFromCoinGecko = async (): Promise<MarketApiResponse> => {
  const ids = MARKET_ALLOWLIST.map((m) => m.coingeckoId).join(',')
  const url = `${COINGECKO_MARKETS_URL}?vs_currency=usd&ids=${encodeURIComponent(ids)}&order=volume_desc&per_page=20&page=1&sparkline=true&price_change_percentage=24h`
  const apiKey = (process.env.COINGECKO_API_KEY ?? '').trim()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (apiKey) headers['x-cg-demo-api-key'] = apiKey

  const res = await fetch(url, { headers })
  if (!res.ok) throw new Error(`COINGECKO_HTTP_${res.status}`)
  const rows = (await res.json()) as Array<{
    id?: string
    current_price?: number
    price_change_percentage_24h?: number
    total_volume?: number
    sparkline_in_7d?: { price?: number[] }
  }>
  const byId = new Map(rows.map((r) => [String(r.id ?? ''), r]))

  const coins: MarketCoinItem[] = MARKET_ALLOWLIST.map((meta): MarketCoinItem | null => {
    const r = byId.get(meta.coingeckoId)
    if (!r) return null
    const price = Number(r.current_price ?? 0) || 0
    const change24h = Number(r.price_change_percentage_24h ?? 0) || 0
    const quoteVolume = Number(r.total_volume ?? 0) || 0
    const rawSpark = r.sparkline_in_7d?.price ?? []
    const sparkline = rawSpark.length >= 24 ? rawSpark.slice(-24) : rawSpark.length > 0 ? rawSpark : [price]
    return { symbol: meta.symbol, pair: meta.pair, name: meta.name, price, change24h, quoteVolume, sparkline }
  }).filter((c): c is MarketCoinItem => c !== null)

  return {
    ok: true,
    source: 'coingecko',
    stale: false,
    updatedAt: new Date().toISOString(),
    usedWeight1m: getObservedBinanceWeight(),
    endpointWeights: BINANCE_ENDPOINT_WEIGHTS,
    coins,
  }
}

export const getMarketSnapshotShared = async (): Promise<MarketApiResponse> => {
  const now = Date.now()
  if (sharedMarketCache && now < sharedMarketCache.freshUntil) {
    return sharedMarketCache.payload
  }
  if (inFlightMarketRequest) return inFlightMarketRequest

  inFlightMarketRequest = (async (): Promise<MarketApiResponse> => {
    try {
      const fresh = await fetchFromBinance()
      sharedMarketCache = {
        payload: fresh,
        freshUntil: Date.now() + SHARED_CACHE_TTL_MS,
        staleUntil: Date.now() + STALE_CACHE_MAX_AGE_MS,
      }
      return fresh
    } catch {
      try {
        const cg = await fetchFromCoinGecko()
        sharedMarketCache = {
          payload: cg,
          freshUntil: Date.now() + SHARED_CACHE_TTL_MS,
          staleUntil: Date.now() + STALE_CACHE_MAX_AGE_MS,
        }
        return cg
      } catch (err: unknown) {
        if (sharedMarketCache && Date.now() < sharedMarketCache.staleUntil) {
          return { ...sharedMarketCache.payload, source: 'stale-cache', stale: true }
        }
        throw err
      }
    }
  })().finally(() => {
    inFlightMarketRequest = null
  })

  return inFlightMarketRequest
}

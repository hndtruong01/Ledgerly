// lib/market-client.ts — Client-side market snapshot subscriber, 5s manual refresh guard, and SVG sparkline polyline builder

import type { MarketApiResponse, MarketCoinItem } from '@/lib/market-proxy'

export type { MarketApiResponse, MarketCoinItem }

export const MARKET_POLL_INTERVAL_MS = 15_000
export const MARKET_MANUAL_COOLDOWN_MS = 5_000

type MarketListener = (snapshot: MarketApiResponse | null) => void

let latestMarketSnapshot: MarketApiResponse | null = null
let lastManualFetchMs = 0
let inFlightClientFetch: Promise<MarketApiResponse> | null = null
const listeners = new Set<MarketListener>()

export const getLatestMarketSnapshot = (): MarketApiResponse | null => latestMarketSnapshot

export const subscribeMarketSnapshot = (fn: MarketListener): (() => void) => {
  listeners.add(fn)
  if (latestMarketSnapshot) fn(latestMarketSnapshot)
  return () => {
    listeners.delete(fn)
  }
}

const notifyMarketListeners = (snap: MarketApiResponse | null): void => {
  for (const fn of listeners) fn(snap)
}

export const getManualRefreshCooldownSec = (nowMs = Date.now()): number => {
  const elapsed = nowMs - lastManualFetchMs
  return elapsed < MARKET_MANUAL_COOLDOWN_MS ? Math.ceil((MARKET_MANUAL_COOLDOWN_MS - elapsed) / 1000) : 0
}

export const fetchMarketDataClient = async (isManual = false): Promise<MarketApiResponse> => {
  if (isManual) {
    const rem = getManualRefreshCooldownSec()
    if (rem > 0 && latestMarketSnapshot) return latestMarketSnapshot
    lastManualFetchMs = Date.now()
  }
  if (inFlightClientFetch) return inFlightClientFetch

  inFlightClientFetch = (async (): Promise<MarketApiResponse> => {
    const res = await fetch('/api/market', { method: 'GET', headers: { Accept: 'application/json' } })
    const json = (await res.json()) as MarketApiResponse
    if (!res.ok || !json.ok) {
      throw new Error(json.error || `Market HTTP ${res.status}`)
    }
    latestMarketSnapshot = json
    notifyMarketListeners(json)
    return json
  })().finally(() => {
    inFlightClientFetch = null
  })

  return inFlightClientFetch
}

export const buildSparklineSvgPoints = (values: number[], width = 104, height = 28): string => {
  if (!values || values.length === 0) return `0,${height / 2} ${width},${height / 2}`
  if (values.length === 1) return `0,${height / 2} ${width},${height / 2}`
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const pad = 3
  const usableH = height - pad * 2
  return values
    .map((v, i) => {
      const x = ((i / (values.length - 1)) * width).toFixed(1)
      const y = (pad + usableH - ((v - min) / range) * usableH).toFixed(1)
      return `${x},${y}`
    })
    .join(' ')
}

export const formatUsdPrice = (price: number): string => {
  if (price >= 1000) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  if (price >= 1) return `$${price.toFixed(3)}`
  return `$${price.toFixed(5)}`
}

export const formatCompactVolume = (vol: number): string => {
  if (vol >= 1e9) return `$${(vol / 1e9).toFixed(2)}B`
  if (vol >= 1e6) return `$${(vol / 1e6).toFixed(2)}M`
  if (vol >= 1e3) return `$${(vol / 1e3).toFixed(1)}K`
  return `$${vol.toFixed(0)}`
}

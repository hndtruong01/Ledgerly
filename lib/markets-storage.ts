// lib/markets-storage.ts — Market watchlist (max 30, ordered, notes), alert rules (max 50), and manual alert evaluation
import { calculateRSI } from '@/lib/indicators'
import type { MarketCoinItem } from '@/lib/market-client'

export const MAX_MARKET_WATCHLIST = 30
export const MAX_MARKET_ALERTS = 50

export interface MarketWatchlistItem {
  symbol: string
  note: string
  order: number
  addedAt: number
}

export type MarketAlertCondition =
  | 'price_above'
  | 'price_below'
  | 'pct_move'
  | 'rsi_cross_30'
  | 'rsi_cross_70'
  | 'volume_spike'

export interface MarketAlertRule {
  id: string
  symbol: string
  condition: MarketAlertCondition
  threshold: number
  cooldownMinutes: number
  enabled: boolean
  createdAt: number
  lastTriggeredAt: number | null
}

export interface MarketAlertHistoryEntry {
  id: string
  ruleId: string
  symbol: string
  condition: MarketAlertCondition
  reasonFired: string
  priceAtTrigger: number
  firedAt: number
}

const WATCHLIST_KEY = 'ledgerly_market_watchlist_v1'
const ALERTS_KEY = 'ledgerly_market_alerts_v1'
const HISTORY_KEY = 'ledgerly_market_alert_history_v1'

export const loadMarketWatchlist = (): MarketWatchlistItem[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(WATCHLIST_KEY)
    if (!raw) {
      return [
        { symbol: 'BTC', note: 'Core macro benchmark', order: 0, addedAt: Date.now() },
        { symbol: 'ETH', note: 'Primary settlement layer', order: 1, addedAt: Date.now() },
        { symbol: 'SOL', note: 'High-throughput L1', order: 2, addedAt: Date.now() },
      ]
    }
    const parsed = JSON.parse(raw) as MarketWatchlistItem[]
    return Array.isArray(parsed)
      ? parsed.slice(0, MAX_MARKET_WATCHLIST).sort((a, b) => a.order - b.order)
      : []
  } catch {
    return []
  }
}

export const saveMarketWatchlist = (items: MarketWatchlistItem[]): MarketWatchlistItem[] => {
  const normalized = items
    .slice(0, MAX_MARKET_WATCHLIST)
    .map((it, idx) => ({ ...it, order: idx, note: it.note.slice(0, 140) }))
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(normalized))
    } catch {}
  }
  return normalized
}

export const loadMarketAlerts = (): MarketAlertRule[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(ALERTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as MarketAlertRule[]
    return Array.isArray(parsed) ? parsed.slice(0, MAX_MARKET_ALERTS) : []
  } catch {
    return []
  }
}

export const saveMarketAlerts = (rules: MarketAlertRule[]): MarketAlertRule[] => {
  const capped = rules.slice(0, MAX_MARKET_ALERTS)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ALERTS_KEY, JSON.stringify(capped))
    } catch {}
  }
  return capped
}

export const loadMarketAlertHistory = (): MarketAlertHistoryEntry[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as MarketAlertHistoryEntry[]
    return Array.isArray(parsed) ? parsed.slice(0, 100) : []
  } catch {
    return []
  }
}

export const saveMarketAlertHistory = (entries: MarketAlertHistoryEntry[]): void => {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 100)))
    } catch {}
  }
}

export const evaluateMarketAlertsManually = (
  coins: MarketCoinItem[],
  rules: MarketAlertRule[]
): {
  updatedRules: MarketAlertRule[]
  newEvents: MarketAlertHistoryEntry[]
} => {
  const now = Date.now()
  const coinMap = new Map(coins.map((c) => [c.symbol.toUpperCase(), c]))
  const newEvents: MarketAlertHistoryEntry[] = []

  const updatedRules = rules.map((rule) => {
    if (!rule.enabled) return rule
    const coin = coinMap.get(rule.symbol.toUpperCase())
    if (!coin) return rule

    const cooldownMs = Math.max(1, rule.cooldownMinutes) * 60_000
    if (rule.lastTriggeredAt && now - rule.lastTriggeredAt < cooldownMs) {
      return rule
    }

    const spark = coin.sparkline?.length >= 15 ? coin.sparkline : [coin.price * 0.99, coin.price]
    const rsiArr = calculateRSI(spark, Math.min(14, Math.max(2, spark.length - 1)))
    const latestRsi = rsiArr[rsiArr.length - 1] ?? 50
    let reason: string | null = null

    if (rule.condition === 'price_above' && coin.price >= rule.threshold) {
      reason = `${coin.symbol} price ($${coin.price.toFixed(2)}) >= target ($${rule.threshold})`
    } else if (rule.condition === 'price_below' && coin.price <= rule.threshold) {
      reason = `${coin.symbol} price ($${coin.price.toFixed(2)}) <= target ($${rule.threshold})`
    } else if (rule.condition === 'pct_move' && Math.abs(coin.change24h) >= rule.threshold) {
      reason = `${coin.symbol} 24h move (${coin.change24h.toFixed(2)}%) exceeded ${rule.threshold}% threshold`
    } else if (rule.condition === 'rsi_cross_30' && latestRsi <= 30) {
      reason = `${coin.symbol} RSI (${latestRsi.toFixed(1)}) crossed oversold <= 30`
    } else if (rule.condition === 'rsi_cross_70' && latestRsi >= 70) {
      reason = `${coin.symbol} RSI (${latestRsi.toFixed(1)}) crossed overbought >= 70`
    } else if (rule.condition === 'volume_spike' && coin.quoteVolume >= rule.threshold) {
      reason = `${coin.symbol} 24h volume ($${Math.round(coin.quoteVolume).toLocaleString()}) spiked >= 20-period threshold`
    }

    if (!reason) return rule

    newEvents.push({
      id: `fire-${now}-${rule.id}`,
      ruleId: rule.id,
      symbol: coin.symbol,
      condition: rule.condition,
      reasonFired: reason,
      priceAtTrigger: coin.price,
      firedAt: now,
    })

    return { ...rule, lastTriggeredAt: now }
  })

  if (newEvents.length > 0) {
    const existing = loadMarketAlertHistory()
    saveMarketAlertHistory([...newEvents, ...existing])
  }

  saveMarketAlerts(updatedRules)
  return { updatedRules, newEvents }
}

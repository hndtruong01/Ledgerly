// lib/url-state/markets-url.ts — Markets URL state schema and 400ms debounced useMarketsUrlState hook
'use client'

import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'

export const MARKETS_TABS = ['overview', 'chart', 'backtest', 'analysis', 'watchlist', 'alerts'] as const
export type MarketsTab = (typeof MARKETS_TABS)[number]

export const MARKET_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const
export type MarketInterval = (typeof MARKET_INTERVALS)[number]

export const marketsUrlSchema = z.object({
  v: z.literal(1).default(1),
  tab: z.enum(MARKETS_TABS).default('overview'),
  symbol: z.string().max(16).default('BTC'),
  interval: z.enum(MARKET_INTERVALS).default('1h'),
})

export type MarketsUrlState = z.infer<typeof marketsUrlSchema>

export const DEFAULT_MARKETS_URL_STATE: MarketsUrlState = {
  v: 1,
  tab: 'overview',
  symbol: 'BTC',
  interval: '1h',
}

export const parseMarketsUrlState = (search: string): MarketsUrlState => {
  const params = new URLSearchParams(search)
  const rawTab = params.get('tab') ?? 'overview'
  const rawSymbol = (params.get('symbol') ?? 'BTC').trim().toUpperCase()
  const rawInterval = params.get('interval') ?? '1h'

  const parsed = marketsUrlSchema.safeParse({
    v: 1,
    tab: rawTab,
    symbol: rawSymbol || 'BTC',
    interval: rawInterval,
  })
  return parsed.success ? parsed.data : DEFAULT_MARKETS_URL_STATE
}

export const serializeMarketsUrlState = (state: Partial<MarketsUrlState>): string => {
  const params = new URLSearchParams()
  const merged = { ...DEFAULT_MARKETS_URL_STATE, ...state }
  const hasNonDefault =
    merged.tab !== DEFAULT_MARKETS_URL_STATE.tab ||
    merged.symbol !== DEFAULT_MARKETS_URL_STATE.symbol ||
    merged.interval !== DEFAULT_MARKETS_URL_STATE.interval

  if (!hasNonDefault) return ''
  params.set('v', '1')
  if (merged.tab !== DEFAULT_MARKETS_URL_STATE.tab) params.set('tab', merged.tab)
  if (merged.symbol !== DEFAULT_MARKETS_URL_STATE.symbol) params.set('symbol', merged.symbol)
  if (merged.interval !== DEFAULT_MARKETS_URL_STATE.interval) params.set('interval', merged.interval)
  return params.toString()
}

export const useMarketsUrlState = (): {
  state: MarketsUrlState
  setTab: (tab: MarketsTab) => void
  setSymbol: (symbol: string) => void
  setIntervalVal: (interval: MarketInterval) => void
} => {
  const [state, setState] = useState<MarketsUrlState>(() =>
    typeof window !== 'undefined' ? parseMarketsUrlState(window.location.search) : DEFAULT_MARKETS_URL_STATE
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const timer = window.setTimeout(() => {
      const qs = serializeMarketsUrlState(state)
      const hash = window.location.hash || ''
      const nextUrl = qs ? `${window.location.pathname}?${qs}${hash}` : `${window.location.pathname}${hash}`
      const curUrl = `${window.location.pathname}${window.location.search}${hash}`
      if (nextUrl !== curUrl) {
        window.history.replaceState(window.history.state, '', nextUrl)
      }
    }, 400)
    return () => window.clearTimeout(timer)
  }, [state])

  const setTab = useCallback((tab: MarketsTab) => setState((prev) => ({ ...prev, tab })), [])
  const setSymbol = useCallback((symbol: string) => setState((prev) => ({ ...prev, symbol: symbol.toUpperCase() })), [])
  const setIntervalVal = useCallback((interval: MarketInterval) => setState((prev) => ({ ...prev, interval })), [])

  return { state, setTab, setSymbol, setIntervalVal }
}

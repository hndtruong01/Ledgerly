// app/markets/[symbol]/page.tsx — Dynamic pair detail route for /markets/[symbol]
import React from 'react'
import { MarketPairDetail } from '@/components/markets/market-pair-detail'
import { normalizeMarketSymbol } from '@/lib/markets-data'
import { MARKET_INTERVALS, type MarketInterval } from '@/lib/url-state/markets-url'

export interface MarketSymbolPageProps {
  params: Promise<{ symbol: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const isMarketInterval = (val: string | undefined): val is MarketInterval =>
  Boolean(val && MARKET_INTERVALS.some((i) => i === val))

export default async function MarketSymbolPage({
  params,
  searchParams,
}: MarketSymbolPageProps): Promise<React.ReactElement> {
  const [resolvedParams, resolvedQuery] = await Promise.all([params, searchParams])
  const validSymbol = normalizeMarketSymbol(resolvedParams.symbol)
  const rawInterval = Array.isArray(resolvedQuery.interval) ? resolvedQuery.interval[0] : resolvedQuery.interval
  const interval: MarketInterval = isMarketInterval(rawInterval) ? rawInterval : '1h'
  const rawTab = Array.isArray(resolvedQuery.tab) ? resolvedQuery.tab[0] : resolvedQuery.tab
  const initialDetailTab: 'chart' | 'backtest' = rawTab === 'backtest' ? 'backtest' : 'chart'

  return (
    <MarketPairDetail
      symbol={validSymbol}
      interval={interval}
      initialDetailTab={initialDetailTab}
    />
  )
}

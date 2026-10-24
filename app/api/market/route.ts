// app/api/market/route.ts — Server-side market proxy to data-api.binance.vision with 10s shared cache, CoinGecko fallback, and 1h stale fallback

import { NextResponse } from 'next/server'
import { BINANCE_ENDPOINT_WEIGHTS, getMarketSnapshotShared, getObservedBinanceWeight, type MarketApiResponse } from '@/lib/market-proxy'

export async function GET(): Promise<NextResponse<MarketApiResponse>> {
  try {
    const payload = await getMarketSnapshotShared()
    return NextResponse.json(payload)
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        source: 'stale-cache',
        stale: true,
        updatedAt: new Date().toISOString(),
        usedWeight1m: getObservedBinanceWeight(),
        endpointWeights: BINANCE_ENDPOINT_WEIGHTS,
        coins: [],
        error: err instanceof Error ? err.message : 'Market data unavailable',
      },
      { status: 502 }
    )
  }
}

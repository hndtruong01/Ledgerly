// lib/portfolio.ts — Portfolio valuation multiplying saved balance snapshots by shared /api/market prices (never fetched per wallet)

import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import type { MarketApiResponse } from '@/lib/market-client'
import { BALANCE_CACHE_TTL_MS, getAllCachedBalancesSnapshot } from '@/lib/rpc'
import type { ChainConfig, TrackedAddress, Wallet } from '@/types/wallet'

export interface PortfolioChainBreakdown {
  chainId: string
  chainName: string
  nativeSymbol: string
  walletCount: number
  nativeAmount: number
  stableUsd: number
  totalUsd: number
}

export interface PortfolioCoinBreakdown {
  symbol: string
  amount: number
  priceUsd: number
  totalUsd: number
}

export interface PortfolioValuation {
  totalUsd: number
  isStale: boolean
  latestBalanceCheckIso: string | null
  marketUpdatedAt: string | null
  byChain: PortfolioChainBreakdown[]
  byCoin: PortfolioCoinBreakdown[]
}

export interface DailyPortfolioPoint {
  day: string
  totalUsd: number
  updatedAt: string
}

export const buildPriceLookupMap = (market: MarketApiResponse | null): Record<string, number> => {
  const map: Record<string, number> = { USDT: 1, USDC: 1, DAI: 1 }
  if (!market?.coins) return map
  for (const coin of market.coins) {
    if (coin.symbol && Number.isFinite(coin.price)) {
      map[coin.symbol.toUpperCase()] = coin.price
    }
  }
  if (map.POL && !map.MATIC) map.MATIC = map.POL
  if (map.MATIC && !map.POL) map.POL = map.MATIC
  return map
}

export const computePortfolioValuation = (params: {
  wallets: Wallet[]
  trackedAddresses: TrackedAddress[]
  customChains: ChainConfig[]
  market: MarketApiResponse | null
}): PortfolioValuation => {
  const { wallets, trackedAddresses, customChains, market } = params
  const prices = buildPriceLookupMap(market)
  const memCache = new Map(getAllCachedBalancesSnapshot().map((c) => [c.key, c]))

  const chainMap = new Map<string, PortfolioChainBreakdown>()
  const coinMap = new Map<string, { amount: number; priceUsd: number }>()
  const seenRowKeys = new Set<string>()

  let latestBalanceCheckIso: string | null = null
  let anyRowStale = false
  let checkedCount = 0

  const allItems: Array<{ address: string; chain: string; balance?: Wallet['balance'] }> = [
    ...wallets.map((w) => ({ address: w.address, chain: w.chain, balance: w.balance })),
    ...trackedAddresses.map((t) => ({ address: t.address, chain: t.chain, balance: t.balance })),
  ]

  for (const item of allItems) {
    const chainSlug = normalizeChainSlug(item.chain, undefined, item.address)
    const rowKey = `${chainSlug}:${item.address.trim().toLowerCase()}`
    if (seenRowKeys.has(rowKey)) continue
    seenRowKeys.add(rowKey)

    const meta = getChainRegistryEntry(chainSlug, customChains)
    const nativeSym = meta.symbol.toUpperCase()
    const mem = memCache.get(rowKey)
    const persisted = item.balance ?? null

    const nativeStr = mem?.entry.eth ?? persisted?.eth?.formatted ?? null
    const usdtStr = mem?.entry.usdt ?? persisted?.usdt?.formatted ?? null
    const usdcStr = mem?.entry.usdc ?? persisted?.usdc?.formatted ?? null
    const checkedAt = mem?.entry.updatedAt ?? persisted?.checkedAt ?? null

    const nativeAmt = parseFloat(nativeStr || '0') || 0
    const usdtAmt = parseFloat(usdtStr || '0') || 0
    const usdcAmt = parseFloat(usdcStr || '0') || 0

    if (checkedAt) {
      checkedCount += 1
      if (!latestBalanceCheckIso || checkedAt > latestBalanceCheckIso) latestBalanceCheckIso = checkedAt
      if (Date.now() - new Date(checkedAt).getTime() > BALANCE_CACHE_TTL_MS) anyRowStale = true
    } else {
      anyRowStale = true
    }

    const nativePrice = prices[nativeSym] ?? 0
    const nativeUsd = nativeAmt * nativePrice
    const stableUsd = usdtAmt + usdcAmt
    const rowUsd = nativeUsd + stableUsd

    const prevChain = chainMap.get(chainSlug) ?? {
      chainId: chainSlug,
      chainName: meta.name,
      nativeSymbol: nativeSym,
      walletCount: 0,
      nativeAmount: 0,
      stableUsd: 0,
      totalUsd: 0,
    }
    prevChain.walletCount += 1
    prevChain.nativeAmount += nativeAmt
    prevChain.stableUsd += stableUsd
    prevChain.totalUsd += rowUsd
    chainMap.set(chainSlug, prevChain)

    if (nativeAmt > 0 || !coinMap.has(nativeSym)) {
      const prevCoin = coinMap.get(nativeSym) ?? { amount: 0, priceUsd: nativePrice }
      prevCoin.amount += nativeAmt
      prevCoin.priceUsd = nativePrice
      coinMap.set(nativeSym, prevCoin)
    }
    if (usdtAmt > 0) {
      const prevUsdt = coinMap.get('USDT') ?? { amount: 0, priceUsd: 1 }
      prevUsdt.amount += usdtAmt
      coinMap.set('USDT', prevUsdt)
    }
    if (usdcAmt > 0) {
      const prevUsdc = coinMap.get('USDC') ?? { amount: 0, priceUsd: 1 }
      prevUsdc.amount += usdcAmt
      coinMap.set('USDC', prevUsdc)
    }
  }

  const byChain = Array.from(chainMap.values()).sort((a, b) => b.totalUsd - a.totalUsd)
  const byCoin: PortfolioCoinBreakdown[] = Array.from(coinMap.entries())
    .map(([symbol, info]) => ({
      symbol,
      amount: info.amount,
      priceUsd: info.priceUsd,
      totalUsd: info.amount * info.priceUsd,
    }))
    .sort((a, b) => b.totalUsd - a.totalUsd)

  const totalUsd = byChain.reduce((acc, c) => acc + c.totalUsd, 0)
  const isStale = Boolean(market?.stale) || checkedCount === 0 || anyRowStale

  return {
    totalUsd,
    isStale,
    latestBalanceCheckIso,
    marketUpdatedAt: market?.updatedAt ?? null,
    byChain,
    byCoin,
  }
}

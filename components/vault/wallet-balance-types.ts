// components/vault/wallet-balance-types.ts — Unified wallet & balance row types, batch tag extractor, and address-only queued fetcher

import {
  checkEndpointsCooldown,
  enqueueBalanceRequest,
  fetchErc20Balance,
  fetchNativeBalance,
  getCachedWalletBalance,
  getChainRpcUrls,
  isRateLimitError,
  resolveChainConfig,
  setCachedWalletBalance,
} from '@/lib/rpc'
import type { ChainConfig, ChainRpcMap, Erc20TokenConfig, TrackedAddress, Wallet } from '@/types/wallet'

export type ShortBalanceStatus = 'Not checked' | 'OK' | 'Rate limited' | 'Offline'

export interface RowBalanceState {
  eth: string | null
  usdt: string | null
  usdc: string | null
  status: ShortBalanceStatus
  isRefreshing?: boolean
  retryTime?: string | null
  errorTooltip: string | null
  updatedAt: string | null
  isStale: boolean
  endpointUsed: string | null
  blockNumber: number | null
}

export interface UnifiedWalletRow {
  rowKey: string
  walletId: string | null
  trackedId: string | null
  label: string
  batchTag: string
  address: string
  chain: string
  derivationPath: string
  hasSecret: boolean
  isTracked: boolean
  createdAt: string
}

export type BalanceSortField = 'default' | 'eth_desc' | 'eth_asc' | 'usdt_desc' | 'usdc_desc'

export const hasPositiveBalance = (b?: RowBalanceState): boolean => {
  if (!b) return false
  return (
    (parseFloat(b.eth || '0') || 0) > 0 ||
    (parseFloat(b.usdt || '0') || 0) > 0 ||
    (parseFloat(b.usdc || '0') || 0) > 0
  )
}

export const extractBatchTag = (label: string, isTrackedOnly: boolean): string => {
  const trimmed = label.trim()
  const m = trimmed.match(/^([A-Za-z0-9]+)[-_#\s]\d+/)
  if (m?.[1]) return m[1]
  if (trimmed.toLowerCase().startsWith('recovered')) return 'Recovered'
  if (trimmed.toLowerCase().startsWith('batch')) return 'Batch'
  if (trimmed.toLowerCase().startsWith('vanity')) return 'Vanity'
  return isTrackedOnly || trimmed.includes('#') ? 'Derived' : 'Manual'
}

export const buildUnifiedRows = (
  wallets: Wallet[],
  trackedAddresses: TrackedAddress[]
): UnifiedWalletRow[] => {
  const map = new Map<string, UnifiedWalletRow>()

  for (const w of wallets) {
    const key = `${w.chain.toLowerCase()}:${w.address.trim().toLowerCase()}`
    const match = trackedAddresses.find(
      (t) => t.chain.toLowerCase() === w.chain.toLowerCase() && t.address.trim().toLowerCase() === w.address.trim().toLowerCase()
    )
    map.set(key, {
      rowKey: key, walletId: w.id, trackedId: match?.id ?? null, label: w.label,
      batchTag: extractBatchTag(w.label, false), address: w.address, chain: w.chain,
      derivationPath: w.derivationPath, hasSecret: w.hasSecret, isTracked: Boolean(match?.tracked), createdAt: w.createdAt,
    })
  }

  for (const t of trackedAddresses) {
    const key = `${t.chain.toLowerCase()}:${t.address.trim().toLowerCase()}`
    if (!map.has(key)) {
      map.set(key, {
        rowKey: key, walletId: null, trackedId: t.id, label: t.label,
        batchTag: extractBatchTag(t.label, true), address: t.address, chain: t.chain,
        derivationPath: t.derivationPath ?? "m/44'/60'/0'/0/0", hasSecret: false, isTracked: t.tracked, createdAt: t.createdAt,
      })
    }
  }

  return Array.from(map.values())
}

const buildFallbackState = (prev?: RowBalanceState, cached?: { entry: { eth: string | null; usdt: string | null; usdc: string | null; updatedAt: string; endpointUsed: string | null; blockNumber: number | null } }) => ({
  eth: prev?.eth ?? cached?.entry.eth ?? null,
  usdt: prev?.usdt ?? cached?.entry.usdt ?? null,
  usdc: prev?.usdc ?? cached?.entry.usdc ?? null,
  updatedAt: prev?.updatedAt ?? cached?.entry.updatedAt ?? null,
  isStale: Boolean(prev?.eth !== null && prev?.eth !== undefined ? true : cached?.entry.eth),
  endpointUsed: prev?.endpointUsed ?? cached?.entry.endpointUsed ?? null,
  blockNumber: prev?.blockNumber ?? cached?.entry.blockNumber ?? null,
})

export const fetchAddressBalanceQueued = async (params: {
  address: string
  chain: string
  customChains: ChainConfig[]
  tokens: Erc20TokenConfig[]
  rpcUrls: ChainRpcMap
  prevBalance?: RowBalanceState
  bypassCache?: boolean
}): Promise<RowBalanceState> => {
  const { address, chain, customChains, tokens, rpcUrls, prevBalance } = params
  const cached = getCachedWalletBalance(chain, address)
  if (cached?.isFresh && !params.bypassCache) {
    return {
      eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc,
      status: 'OK', isRefreshing: false,
      errorTooltip: cached.entry.endpointUsed ? `Cached (60s TTL) · ${cached.entry.endpointUsed}` : 'Cached (60s TTL)',
      updatedAt: cached.entry.updatedAt, isStale: false,
      endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
    }
  }

  const candidateUrls = getChainRpcUrls(chain, rpcUrls)
  const cdStatus = checkEndpointsCooldown(candidateUrls)
  if (cdStatus.allCoolingDown) {
    return {
      ...buildFallbackState(prevBalance, cached ?? undefined),
      status: 'Rate limited', isRefreshing: false, retryTime: cdStatus.retryTimeFormatted,
      errorTooltip: `Rate limited: All ${chain} endpoints in cooldown. Next retry at ${cdStatus.retryTimeFormatted} (${cdStatus.secondsLeft}s).`,
    }
  }

  return enqueueBalanceRequest(async (): Promise<RowBalanceState> => {
    const chainMeta = resolveChainConfig(chain, customChains)
    const chainTokens = tokens.filter((t) => t.chain.toLowerCase() === chain.toLowerCase())
    const usdtToken = chainTokens.find((t) => t.symbol.toUpperCase() === 'USDT')
    const usdcToken = chainTokens.find((t) => t.symbol.toUpperCase() === 'USDC')

    try {
      const [nativeRes, usdtVal, usdcVal] = await Promise.all([
        fetchNativeBalance({ address, chain, userRpcMap: rpcUrls, symbol: chainMeta.symbol }),
        usdtToken ? fetchErc20Balance({ walletAddress: address, token: usdtToken, userRpcMap: rpcUrls }) : Promise.resolve('0.0000'),
        usdcToken ? fetchErc20Balance({ walletAddress: address, token: usdcToken, userRpcMap: rpcUrls }) : Promise.resolve('0.0000'),
      ])

      const nowIso = nativeRes.fetchedAt
      setCachedWalletBalance(chain, address, {
        eth: nativeRes.formatted, usdt: usdtVal, usdc: usdcVal, updatedAt: nowIso, fetchedAtMs: Date.now(),
        endpointUsed: nativeRes.endpointUsed ?? nativeRes.rpcUrl, blockNumber: nativeRes.blockNumber ?? null, latencyMs: nativeRes.latencyMs ?? null,
      })

      return {
        eth: nativeRes.formatted, usdt: usdtVal, usdc: usdcVal, status: 'OK', isRefreshing: false,
        errorTooltip: `Endpoint: ${nativeRes.endpointUsed ?? nativeRes.rpcUrl} · Block #${nativeRes.blockNumber ?? 0} (${nativeRes.latencyMs ?? 0}ms)`,
        updatedAt: nowIso, isStale: false, endpointUsed: nativeRes.endpointUsed ?? nativeRes.rpcUrl, blockNumber: nativeRes.blockNumber ?? null,
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'RPC connection failed'
      const is429 = isRateLimitError(msg)
      const afterCheck = checkEndpointsCooldown(candidateUrls)
      return {
        ...buildFallbackState(prevBalance, cached ?? undefined),
        status: is429 ? 'Rate limited' : 'Offline', isRefreshing: false,
        retryTime: is429 ? afterCheck.retryTimeFormatted : null, errorTooltip: msg,
      }
    }
  })
}

export const fetchSingleRowBalanceQueued = async (params: {
  row: UnifiedWalletRow
  customChains: ChainConfig[]
  tokens: Erc20TokenConfig[]
  rpcUrls: ChainRpcMap
  prevBalance?: RowBalanceState
  bypassCache?: boolean
}): Promise<RowBalanceState> =>
  fetchAddressBalanceQueued({
    address: params.row.address,
    chain: params.row.chain,
    customChains: params.customChains,
    tokens: params.tokens,
    rpcUrls: params.rpcUrls,
    prevBalance: params.prevBalance,
    bypassCache: params.bypassCache,
  })


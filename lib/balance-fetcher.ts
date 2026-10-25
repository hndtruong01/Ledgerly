// lib/balance-fetcher.ts — Deduplicated and queued balance checking for EVM, Bitcoin, Solana, and Tron
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import {
  BITCOIN_ESPLORA_ENDPOINTS,
  checkEndpointsCooldown,
  consumeAddressCheckQuota,
  dedupeAddressCheck,
  enqueueBalanceRequest,
  fetchBitcoinEsploraBalance,
  fetchMulticall3TokenBalances,
  fetchNativeBalance,
  getCachedWalletBalance,
  getChainRpcUrls,
  isBitcoinChain,
  isRateLimitError,
  setCachedWalletBalance,
} from '@/lib/rpc'
import type {
  ChainConfig,
  ChainRpcMap,
  Erc20TokenConfig,
  PersistedBalanceSnapshot,
  RowBalanceState,
} from '@/types/wallet'

const buildFallbackState = (
  prev?: RowBalanceState,
  cached?: {
    entry: {
      eth: string | null
      usdt: string | null
      usdc: string | null
      updatedAt: string
      endpointUsed: string | null
      blockNumber: number | null
    }
  }
) => ({
  eth: prev?.eth ?? cached?.entry.eth ?? null,
  usdt: prev?.usdt ?? cached?.entry.usdt ?? null,
  usdc: prev?.usdc ?? cached?.entry.usdc ?? null,
  updatedAt: prev?.updatedAt ?? cached?.entry.updatedAt ?? null,
  isStale: Boolean(prev?.eth !== null && prev?.eth !== undefined ? true : cached?.entry.eth),
  endpointUsed: prev?.endpointUsed ?? cached?.entry.endpointUsed ?? null,
  blockNumber: prev?.blockNumber ?? cached?.entry.blockNumber ?? null,
})

export const fetchAddressBalanceQueued = (params: {
  address: string
  chain: string
  customChains: ChainConfig[]
  tokens: Erc20TokenConfig[]
  rpcUrls: ChainRpcMap
  prevBalance?: RowBalanceState
  bypassCache?: boolean
  includeTokens?: boolean
  consumeQuota?: boolean
}): Promise<RowBalanceState> => {
  const { address, customChains, tokens, rpcUrls, prevBalance, includeTokens = false, consumeQuota = true } = params
  const chain = normalizeChainSlug(params.chain, undefined, address)
  const entry = getChainRegistryEntry(chain, customChains)
  const isBtc = entry.family === 'bitcoin' || isBitcoinChain(chain)
  const isEvm = entry.family === 'evm'
  const effectiveIncludeTokens = isEvm && includeTokens

  return dedupeAddressCheck(chain, address, effectiveIncludeTokens, async (): Promise<RowBalanceState> => {
    const cached = getCachedWalletBalance(chain, address)
    if (cached?.isFresh && !params.bypassCache && (!effectiveIncludeTokens || cached.entry.tokensIncluded)) {
      const isFun = (parseFloat(cached.entry.eth || '0') || 0) > 0 || (parseFloat(cached.entry.usdt || '0') || 0) > 0 || (parseFloat(cached.entry.usdc || '0') || 0) > 0
      const snap: PersistedBalanceSnapshot = {
        eth: { raw: cached.entry.ethRaw ?? cached.entry.eth ?? '0', formatted: cached.entry.eth ?? (isBtc ? '0.00000000' : '0.0000') },
        usdt: { raw: cached.entry.usdtRaw ?? cached.entry.usdt ?? '0', formatted: cached.entry.usdt ?? '0.0000' },
        usdc: { raw: cached.entry.usdcRaw ?? cached.entry.usdc ?? '0', formatted: cached.entry.usdc ?? '0.0000' },
        symbol: entry.symbol, status: isFun ? 'ok' : 'zero', endpoint: cached.entry.endpointUsed ?? '', blockNumber: cached.entry.blockNumber ?? null, checkedAt: cached.entry.updatedAt,
      }
      return { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, symbol: entry.symbol, status: 'OK', isRefreshing: false, errorTooltip: cached.entry.endpointUsed ? `Cached (60s TTL) · ${cached.entry.endpointUsed}` : 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: false, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, snapshot: snap }
    }

    if (consumeQuota && !consumeAddressCheckQuota(chain, address)) {
      const fb = buildFallbackState(prevBalance, cached ?? undefined)
      return { ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, errorTooltip: 'Hourly limit of 60 address checks reached' }
    }

    const candidateUrls = isBtc ? [...BITCOIN_ESPLORA_ENDPOINTS] : isEvm ? getChainRpcUrls(chain, rpcUrls, customChains) : entry.rpcUrls
    const cdStatus = checkEndpointsCooldown(candidateUrls)
    if (cdStatus.allCoolingDown) {
      const fb = buildFallbackState(prevBalance, cached ?? undefined)
      const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '0', formatted: fb.eth ?? (isBtc ? '0.00000000' : '0.0000') }, usdt: { raw: fb.usdt ?? '0', formatted: fb.usdt ?? '0.0000' }, usdc: { raw: fb.usdc ?? '0', formatted: fb.usdc ?? '0.0000' }, symbol: entry.symbol, status: 'rate_limited', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? new Date().toISOString(), lastErrorAt: new Date().toISOString() }
      return { ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, retryTime: cdStatus.retryTimeFormatted, errorTooltip: `Rate limited: All ${entry.name} endpoints in cooldown. Retry at ${cdStatus.retryTimeFormatted}.`, snapshot: snap }
    }

    return enqueueBalanceRequest(async (): Promise<RowBalanceState> => {
      try {
        if (isBtc) {
          const btcRes = await fetchBitcoinEsploraBalance({ address })
          const nowIso = btcRes.fetchedAt, ep = btcRes.endpointUsed ?? btcRes.rpcUrl
          const snap: PersistedBalanceSnapshot = {
            eth: { raw: String(btcRes.totalSats), formatted: btcRes.formatted },
            usdt: { raw: '0', formatted: '0.0000' }, usdc: { raw: '0', formatted: '0.0000' },
            symbol: 'BTC', status: btcRes.totalSats > 0 ? 'ok' : 'zero', endpoint: ep, blockNumber: null, checkedAt: nowIso,
            confirmedSats: btcRes.confirmedSats, unconfirmedSats: btcRes.unconfirmedSats,
          }
          setCachedWalletBalance(chain, address, { eth: btcRes.formatted, ethRaw: String(btcRes.totalSats), usdt: null, usdtRaw: '0', usdc: null, usdcRaw: '0', updatedAt: nowIso, fetchedAtMs: Date.now(), endpointUsed: ep, blockNumber: null, latencyMs: btcRes.latencyMs ?? null, tokensIncluded: false })
          return { eth: btcRes.formatted, usdt: null, usdc: null, symbol: 'BTC', status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: ep, blockNumber: null, snapshot: snap }
        }

        const nativeRes = await fetchNativeBalance({ address, chain, userRpcMap: rpcUrls, customChains, symbol: entry.symbol })
        let usdtRaw = cached?.entry.usdtRaw ?? '0', usdtFmt: string | null = prevBalance?.usdt ?? cached?.entry.usdt ?? null
        let usdcRaw = cached?.entry.usdcRaw ?? '0', usdcFmt: string | null = prevBalance?.usdc ?? cached?.entry.usdc ?? null

        if (effectiveIncludeTokens) {
          const tokenMap = await fetchMulticall3TokenBalances({ walletAddress: address, chain, tokens, userRpcMap: rpcUrls })
          usdtRaw = tokenMap.USDT?.raw ?? '0'; usdtFmt = tokenMap.USDT?.formatted ?? '0.0000'
          usdcRaw = tokenMap.USDC?.raw ?? '0'; usdcFmt = tokenMap.USDC?.formatted ?? '0.0000'
        }

        const nowIso = nativeRes.fetchedAt, ep = nativeRes.endpointUsed ?? nativeRes.rpcUrl
        const isFun = (parseFloat(nativeRes.formatted) || 0) > 0 || (parseFloat(usdtFmt || '0') || 0) > 0 || (parseFloat(usdcFmt || '0') || 0) > 0
        const snap: PersistedBalanceSnapshot = {
          eth: { raw: nativeRes.rawWei, formatted: nativeRes.formatted },
          usdt: { raw: usdtRaw, formatted: usdtFmt ?? '0.0000' },
          usdc: { raw: usdcRaw, formatted: usdcFmt ?? '0.0000' },
          symbol: entry.symbol, status: isFun ? 'ok' : 'zero', endpoint: ep, blockNumber: nativeRes.blockNumber ?? null, checkedAt: nowIso,
        }
        setCachedWalletBalance(chain, address, { eth: nativeRes.formatted, ethRaw: nativeRes.rawWei, usdt: usdtFmt, usdtRaw, usdc: usdcFmt, usdcRaw, updatedAt: nowIso, fetchedAtMs: Date.now(), endpointUsed: ep, blockNumber: nativeRes.blockNumber ?? null, latencyMs: nativeRes.latencyMs ?? null, tokensIncluded: effectiveIncludeTokens })
        return { eth: nativeRes.formatted, usdt: usdtFmt, usdc: usdcFmt, symbol: entry.symbol, status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: ep, blockNumber: nativeRes.blockNumber ?? null, snapshot: snap }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'RPC connection failed', is429 = isRateLimitError(msg), afterCheck = checkEndpointsCooldown(candidateUrls), fb = buildFallbackState(prevBalance, cached ?? undefined)
        const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '0', formatted: fb.eth ?? (isBtc ? '0.00000000' : '0.0000') }, usdt: { raw: fb.usdt ?? '0', formatted: fb.usdt ?? '0.0000' }, usdc: { raw: fb.usdc ?? '0', formatted: fb.usdc ?? '0.0000' }, symbol: entry.symbol, status: is429 ? 'rate_limited' : 'error', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? new Date().toISOString(), lastErrorAt: new Date().toISOString() }
        return { ...fb, symbol: entry.symbol, status: is429 ? 'Rate limited' : 'Offline', isRefreshing: false, retryTime: is429 ? afterCheck.retryTimeFormatted : null, errorTooltip: msg.slice(0, 90), snapshot: snap }
      }
    })
  })
}

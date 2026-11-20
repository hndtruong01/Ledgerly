// lib/balance-fetcher.ts — Deduplicated and queued balance checking for EVM, Bitcoin, Solana, and Tron
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import {
  BITCOIN_ESPLORA_ENDPOINTS,
  checkEndpointsCooldown,
  classifyRpcError,
  consumeAddressCheckQuota,
  dedupeAddressCheck,
  enqueueBalanceRequest,
  fetchBitcoinEsploraBalance,
  fetchMulticall3TokenBalances,
  fetchNativeBalance,
  getCachedWalletBalance,
  getChainRpcUrls,
  hasAddressCheckQuota,
  type HourlyQuotaConfig,
  isBitcoinChain,
  isRateLimitError,
  resolveEffectiveHourlyCap,
  setCachedWalletBalance,
} from '@/lib/rpc'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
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
      nonce?: number | null
      hasCode?: boolean
      txCount?: number | null
      activityState?: 'Fresh' | 'Active'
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
  nonce: prev?.nonce ?? cached?.entry.nonce ?? null,
  hasCode: prev?.hasCode ?? cached?.entry.hasCode ?? false,
  txCount: prev?.txCount ?? cached?.entry.txCount ?? null,
  activityState: prev?.activityState ?? cached?.entry.activityState,
})

export const fetchAddressBalanceQueued = (params: {
  address: string
  chain: string
  customChains: ChainConfig[]
  tokens: Erc20TokenConfig[]
  rpcUrls: ChainRpcMap
  customRpcUrl?: string
  customQuotaCap?: HourlyQuotaConfig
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
  const storedChainRpc = rpcUrls[chain]?.trim()
  const effectiveCustomRpc = params.customRpcUrl?.trim() || (storedChainRpc && storedChainRpc !== entry.defaultRpcUrl ? storedChainRpc : undefined)
  const quotaOpts = { customRpcUrl: effectiveCustomRpc, customCap: params.customQuotaCap }

  return dedupeAddressCheck(chain, address, effectiveIncludeTokens, async (): Promise<RowBalanceState> => {
    const cached = getCachedWalletBalance(chain, address)
    if (cached?.isFresh && !params.bypassCache && (!effectiveIncludeTokens || cached.entry.tokensIncluded)) {
      const isFun = (parseFloat(cached.entry.eth || '0') || 0) > 0 || (parseFloat(cached.entry.usdt || '0') || 0) > 0 || (parseFloat(cached.entry.usdc || '0') || 0) > 0
      const actState: 'Fresh' | 'Active' = cached.entry.activityState ?? (isFun || (cached.entry.nonce ?? 0) > 0 || (cached.entry.txCount ?? 0) > 0 || Boolean(cached.entry.hasCode) ? 'Active' : 'Fresh')
      const snap: PersistedBalanceSnapshot = {
        eth: { raw: cached.entry.ethRaw ?? cached.entry.eth ?? '0', formatted: cached.entry.eth ?? (isBtc ? '0.00000000' : '0.0000') },
        usdt: { raw: cached.entry.usdtRaw ?? cached.entry.usdt ?? '0', formatted: cached.entry.usdt ?? '0.0000' },
        usdc: { raw: cached.entry.usdcRaw ?? cached.entry.usdc ?? '0', formatted: cached.entry.usdc ?? '0.0000' },
        symbol: entry.symbol, status: isFun ? 'ok' : 'zero', endpoint: cached.entry.endpointUsed ?? '', blockNumber: cached.entry.blockNumber ?? null, checkedAt: cached.entry.updatedAt,
        ...(cached.entry.nonce !== undefined && cached.entry.nonce !== null ? { nonce: cached.entry.nonce } : {}),
        ...(cached.entry.hasCode !== undefined ? { hasCode: cached.entry.hasCode } : {}),
        ...(cached.entry.txCount !== undefined && cached.entry.txCount !== null ? { txCount: cached.entry.txCount } : {}),
        activityState: actState,
      }
      return { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, symbol: entry.symbol, status: 'OK', isRefreshing: false, errorTooltip: cached.entry.endpointUsed ? `Cached (60s TTL) · ${cached.entry.endpointUsed}` : 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: false, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, nonce: cached.entry.nonce ?? null, hasCode: cached.entry.hasCode ?? false, txCount: cached.entry.txCount ?? null, activityState: actState, snapshot: snap }
    }

    if (consumeQuota && !hasAddressCheckQuota(chain, address, quotaOpts)) {
      const fb = buildFallbackState(prevBalance, cached ?? undefined), nowIso = formatVietnamIsoTimestamp()
      const cap = resolveEffectiveHourlyCap(quotaOpts)
      const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '', formatted: fb.eth ?? '' }, usdt: { raw: fb.usdt ?? '', formatted: fb.usdt ?? '' }, usdc: { raw: fb.usdc ?? '', formatted: fb.usdc ?? '' }, symbol: entry.symbol, status: 'rate_limited', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? nowIso, lastErrorAt: nowIso }
      return { ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, errorTooltip: `HTTP 429: Hourly limit of ${cap === 'unlimited' ? 60 : cap} address checks reached`, snapshot: snap }
    }

    const candidateUrls = isBtc ? [...BITCOIN_ESPLORA_ENDPOINTS] : isEvm ? getChainRpcUrls(chain, rpcUrls, customChains) : entry.rpcUrls
    const cdStatus = checkEndpointsCooldown(candidateUrls)
    if (cdStatus.allCoolingDown) {
      const fb = buildFallbackState(prevBalance, cached ?? undefined), nowIso = formatVietnamIsoTimestamp()
      const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '', formatted: fb.eth ?? '' }, usdt: { raw: fb.usdt ?? '', formatted: fb.usdt ?? '' }, usdc: { raw: fb.usdc ?? '', formatted: fb.usdc ?? '' }, symbol: entry.symbol, status: 'rate_limited', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? nowIso, lastErrorAt: nowIso }
      return { ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, retryTime: cdStatus.retryTimeFormatted, errorTooltip: `HTTP 429 Rate limited: All ${entry.name} endpoints in cooldown. Retry at ${cdStatus.retryTimeFormatted}.`, snapshot: snap }
    }

    return enqueueBalanceRequest(async (): Promise<RowBalanceState> => {
      try {
        if (isBtc) {
          const btcRes = await fetchBitcoinEsploraBalance({ address })
          if (consumeQuota) consumeAddressCheckQuota(chain, address, quotaOpts)
          const nowIso = btcRes.fetchedAt, ep = btcRes.endpointUsed ?? btcRes.rpcUrl
          const actState: 'Fresh' | 'Active' = btcRes.totalSats === 0 && btcRes.txCount === 0 ? 'Fresh' : 'Active'
          const snap: PersistedBalanceSnapshot = {
            eth: { raw: String(btcRes.totalSats), formatted: btcRes.formatted },
            usdt: { raw: '0', formatted: '0.0000' }, usdc: { raw: '0', formatted: '0.0000' },
            symbol: 'BTC', status: btcRes.totalSats > 0 ? 'ok' : 'zero', endpoint: ep, blockNumber: null, checkedAt: nowIso,
            confirmedSats: btcRes.confirmedSats, unconfirmedSats: btcRes.unconfirmedSats,
            nonce: btcRes.txCount, hasCode: false, txCount: btcRes.txCount, activityState: actState,
          }
          setCachedWalletBalance(chain, address, { eth: btcRes.formatted, ethRaw: String(btcRes.totalSats), usdt: null, usdtRaw: '0', usdc: null, usdcRaw: '0', updatedAt: nowIso, fetchedAtMs: Date.now(), endpointUsed: ep, blockNumber: null, latencyMs: btcRes.latencyMs ?? null, tokensIncluded: false, nonce: btcRes.txCount, hasCode: false, txCount: btcRes.txCount, activityState: actState })
          return { eth: btcRes.formatted, usdt: null, usdc: null, symbol: 'BTC', status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: ep, blockNumber: null, nonce: btcRes.txCount, hasCode: false, txCount: btcRes.txCount, activityState: actState, snapshot: snap }
        }

        const nativeRes = await fetchNativeBalance({ address, chain, rpcUrl: effectiveCustomRpc, userRpcMap: rpcUrls, customChains, symbol: entry.symbol })
        let usdtRaw = cached?.entry.usdtRaw ?? '0', usdtFmt: string | null = prevBalance?.usdt ?? cached?.entry.usdt ?? null
        let usdcRaw = cached?.entry.usdcRaw ?? '0', usdcFmt: string | null = prevBalance?.usdc ?? cached?.entry.usdc ?? null

        if (effectiveIncludeTokens) {
          const tokenMap = await fetchMulticall3TokenBalances({ walletAddress: address, chain, tokens, userRpcMap: rpcUrls })
          usdtRaw = tokenMap.USDT?.raw ?? '0'; usdtFmt = tokenMap.USDT?.formatted ?? '0.0000'
          usdcRaw = tokenMap.USDC?.raw ?? '0'; usdcFmt = tokenMap.USDC?.formatted ?? '0.0000'
        }

        if (consumeQuota) consumeAddressCheckQuota(chain, address, quotaOpts)
        const nowIso = nativeRes.fetchedAt, ep = nativeRes.endpointUsed ?? nativeRes.rpcUrl
        const isFun = (parseFloat(nativeRes.formatted) || 0) > 0 || (parseFloat(usdtFmt || '0') || 0) > 0 || (parseFloat(usdcFmt || '0') || 0) > 0
        const nonceVal = nativeRes.nonce ?? 0, hasCodeVal = Boolean(nativeRes.hasCode), txCountVal = nativeRes.txCount ?? nonceVal
        const actState: 'Fresh' | 'Active' = isFun || nonceVal > 0 || txCountVal > 0 || hasCodeVal || nativeRes.activityState === 'Active' ? 'Active' : 'Fresh'
        const snap: PersistedBalanceSnapshot = {
          eth: { raw: nativeRes.rawWei, formatted: nativeRes.formatted },
          usdt: { raw: usdtRaw, formatted: usdtFmt ?? '0.0000' },
          usdc: { raw: usdcRaw, formatted: usdcFmt ?? '0.0000' },
          symbol: entry.symbol, status: isFun ? 'ok' : 'zero', endpoint: ep, blockNumber: nativeRes.blockNumber ?? null, checkedAt: nowIso,
          ...(nativeRes.nonce !== undefined ? { nonce: nativeRes.nonce } : {}),
          ...(nativeRes.hasCode !== undefined ? { hasCode: nativeRes.hasCode } : {}),
          ...(nativeRes.txCount !== undefined ? { txCount: nativeRes.txCount } : {}),
          activityState: actState,
        }
        setCachedWalletBalance(chain, address, { eth: nativeRes.formatted, ethRaw: nativeRes.rawWei, usdt: usdtFmt, usdtRaw, usdc: usdcFmt, usdcRaw, updatedAt: nowIso, fetchedAtMs: Date.now(), endpointUsed: ep, blockNumber: nativeRes.blockNumber ?? null, latencyMs: nativeRes.latencyMs ?? null, tokensIncluded: effectiveIncludeTokens, nonce: nativeRes.nonce ?? null, hasCode: hasCodeVal, txCount: nativeRes.txCount ?? null, activityState: actState })
        return { eth: nativeRes.formatted, usdt: usdtFmt, usdc: usdcFmt, symbol: entry.symbol, status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: ep, blockNumber: nativeRes.blockNumber ?? null, nonce: nativeRes.nonce ?? null, hasCode: hasCodeVal, txCount: nativeRes.txCount ?? null, activityState: actState, snapshot: snap }
      } catch (err: unknown) {
        const rawMsg = err instanceof Error ? err.message : 'RPC connection failed'
        const errInfo = classifyRpcError(rawMsg)
        const is429 = errInfo.cause === 'rate_limited' || isRateLimitError(rawMsg)
        const afterCheck = checkEndpointsCooldown(candidateUrls)
        const fb = buildFallbackState(prevBalance, cached ?? undefined), nowIso = formatVietnamIsoTimestamp()
        const formattedMsg = errInfo.statusCode && !rawMsg.includes(String(errInfo.statusCode)) ? `HTTP ${errInfo.statusCode}: ${rawMsg}` : rawMsg
        const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '', formatted: fb.eth ?? '' }, usdt: { raw: fb.usdt ?? '', formatted: fb.usdt ?? '' }, usdc: { raw: fb.usdc ?? '', formatted: fb.usdc ?? '' }, symbol: entry.symbol, status: is429 ? 'rate_limited' : 'error', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? nowIso, lastErrorAt: nowIso }
        return { ...fb, symbol: entry.symbol, status: is429 ? 'Rate limited' : 'Offline', isRefreshing: false, retryTime: is429 ? afterCheck.retryTimeFormatted : null, errorTooltip: formattedMsg, snapshot: snap }
      }
    })
  })
}

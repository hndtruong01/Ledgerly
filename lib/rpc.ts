// lib/rpc.ts — Hardened multi-chain JSON-RPC client reading from lib/chains/registry.ts (EVM, Bitcoin, Solana, Tron) with failover, 429 cooldown, and checkAllEvmChainsForAddress
import { decodeFunctionResult, encodeFunctionData, formatUnits, isAddress, parseAbi } from 'viem'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import { BITCOIN_ESPLORA_ENDPOINTS, fetchBitcoinEsploraBalance, formatSatsToBtc8, isBitcoinChain } from '@/lib/btc-esplora'
import { getChainRegistryEntry, getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
import { fetchSolanaNativeBalance } from '@/lib/chains/solana'
import { fetchTronNativeBalance } from '@/lib/chains/tron'
import { fetchUtxoBalance } from '@/lib/chains/utxo'
import { fetchEd25519Balance } from '@/lib/chains/ed25519-family'
import { fetchCosmosBalance, fetchXrpBalance } from '@/lib/chains/cosmos-xrp'
import {
  CHAIN_REGISTRY, DEFAULT_CHAIN_RPC_URLS, DEFAULT_RPC_TIMEOUT_MS, getAllChains, getChainRpcUrls,
  getDefaultRpcUrls, isValidRpcUrl, mergeAllStoredRpcMapWithDefaults, mergeRpcUrlsWithDefaults, resolveChainConfig, SUPPORTED_CHAINS,
} from '@/lib/rpc-constants'
import {
  BALANCE_CACHE_TTL_MS, type CachedWalletBalance, type ChainCooldownStatus, checkEndpointsCooldown, classifyRpcError,
  clearAllRpcCooldowns, clearRpcNetworkLogs, consumeAddressCheckQuota, consumeHourlyChecks, dedupeAddressCheck,
  enqueueBalanceRequest, getActiveCooldownCount, getAllCachedBalancesSnapshot, getCachedWalletBalance,
  getConfiguredHourlyCheckCap, getHourlyChecksRemaining, getRpcNetworkLogs, getSessionCachedChainId,
  getWatchlistCooldownRemainingSec, hasAddressCheckQuota, HOURLY_CHECK_CAP, type HourlyQuotaConfig, INITIAL_429_COOLDOWN_MS,
  isAddressCheckInFlight, isEndpointCoolingDown, markWatchlistRefreshStarted, MAX_429_COOLDOWN_MS, MAX_CONCURRENT_REQUESTS,
  type QuotaCheckOptions, recordEndpoint429, recordEndpointSuccess, recordRpcHttpRequest, refundAddressCheckQuota,
  REQUEST_SPACING_MS, resolveEffectiveHourlyCap, type RpcErrorCause, type RpcErrorDetails, type RpcNetworkLogEntry,
  setCachedWalletBalance, setConfiguredHourlyCheckCap, setSessionCachedChainId, WATCHLIST_COOLDOWN_MS,
} from '@/lib/rpc-queue'
import { fetchErc20TokenMetadata, getEffectiveChainTokens, MULTICALL3_ADDRESS } from '@/lib/token-metadata'
import type { AddressChainBalanceRow, ChainConfig, ChainConnectivityResult, ChainRpcMap, Erc20TokenConfig, FetchBalanceResult, TokenBalanceEntry } from '@/types/wallet'

export {
  BALANCE_CACHE_TTL_MS, BITCOIN_ESPLORA_ENDPOINTS, type CachedWalletBalance, type ChainCooldownStatus, CHAIN_REGISTRY,
  checkEndpointsCooldown, classifyRpcError, clearAllRpcCooldowns, clearRpcNetworkLogs, consumeAddressCheckQuota,
  consumeHourlyChecks, dedupeAddressCheck, DEFAULT_CHAIN_RPC_URLS, DEFAULT_RPC_TIMEOUT_MS, enqueueBalanceRequest,
  fetchBitcoinEsploraBalance, fetchErc20TokenMetadata, formatSatsToBtc8, getActiveCooldownCount, getAllCachedBalancesSnapshot,
  getAllChains, getCachedWalletBalance, getChainRpcUrls, getConfiguredHourlyCheckCap, getDefaultRpcUrls, getEffectiveChainTokens,
  getHourlyChecksRemaining, getRpcNetworkLogs, getSessionCachedChainId, getWatchlistCooldownRemainingSec, hasAddressCheckQuota,
  HOURLY_CHECK_CAP, type HourlyQuotaConfig, INITIAL_429_COOLDOWN_MS, isAddressCheckInFlight, isBitcoinChain,
  isEndpointCoolingDown, isValidRpcUrl, markWatchlistRefreshStarted, MAX_429_COOLDOWN_MS, MAX_CONCURRENT_REQUESTS,
  mergeAllStoredRpcMapWithDefaults, mergeRpcUrlsWithDefaults, type QuotaCheckOptions, recordEndpoint429, recordEndpointSuccess,
  recordRpcHttpRequest, refundAddressCheckQuota, REQUEST_SPACING_MS, resolveChainConfig, resolveEffectiveHourlyCap,
  type RpcErrorCause, type RpcErrorDetails, type RpcNetworkLogEntry, setCachedWalletBalance, setConfiguredHourlyCheckCap,
  setSessionCachedChainId, SUPPORTED_CHAINS, WATCHLIST_COOLDOWN_MS,
}

export interface AllChainsCheckRow {
  chainId: string; chainName: string; symbol: string; color: string
  formatted: string; rawWei: string; status: 'ok' | 'zero' | 'error' | 'rate_limited'
  endpointUsed: string; blockNumber: number; checkedAt: string; error: string | null
}

const ERC20_BALANCE_ABI = parseAbi(['function balanceOf(address owner) view returns (uint256)'])
const MULTICALL3_ABI = parseAbi(['struct Call3 { address target; bool allowFailure; bytes callData; }', 'struct Result { bool success; bytes returnData; }', 'function aggregate3(Call3[] calls) view returns (Result[] returnData)'])

export const isPublicEvmAddress = (addr: string): boolean => /^0x[0-9a-fA-F]{40}$/.test(addr.trim()) && isAddress(addr.trim(), { strict: false })
export const isRateLimitError = (msg: string): boolean => /429|rate limit|too many requests|cooldown/i.test(msg)
export const formatDecimalAmount = (raw: bigint, decimals = 18): string => {
  const [i, f = ''] = formatUnits(raw, decimals).split('.')
  return `${i}.${f.slice(0, 4).padEnd(4, '0')}`
}

const isRecordObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

const rpcBatchHttp = async (rpcUrl: string, batch: Array<{ id: number; method: string; params: unknown[] }>, timeoutMs = DEFAULT_RPC_TIMEOUT_MS): Promise<{ map: Map<number, string>; latencyMs: number }> => {
  const url = rpcUrl.trim(), controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs), start = performance.now()
  let status = 0
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(batch.map((c) => ({ jsonrpc: '2.0', id: c.id, method: c.method, params: c.params }))), signal: controller.signal })
    status = res.status
    if (res.status === 429) throw new Error(`HTTP 429 Rate limited (${url})`)
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText || 'RPC HTTP error'} (${url})`)
    const json: unknown = await res.json(), items: unknown[] = Array.isArray(json) ? json : [json], map = new Map<number, string>()
    for (const rawItem of items) {
      if (!isRecordObj(rawItem)) continue
      if (isRecordObj(rawItem.error)) {
        const errMsg = typeof rawItem.error.message === 'string' ? rawItem.error.message : 'JSON-RPC error'
        throw new Error(errMsg)
      }
      if (typeof rawItem.id === 'number' && typeof rawItem.result === 'string') map.set(rawItem.id, rawItem.result)
    }
    return { map, latencyMs: Math.round(performance.now() - start) }
  } catch (err: unknown) {
    if (controller.signal.aborted) {
      status = 408
      throw new Error(`HTTP 408 Request timeout after ${timeoutMs}ms (${url})`)
    }
    throw err
  } finally {
    clearTimeout(timer)
    recordRpcHttpRequest({ url, httpMethod: 'POST', rpcMethods: batch.map((b) => b.method), batchSize: batch.length, status, latencyMs: Math.round(performance.now() - start) })
  }
}

export const executeHardenedRpcCall = async (params: { chain: string; method: string; rpcParams: unknown[]; extraBatch?: Array<{ id: number; method: string; params: unknown[] }>; rpcUrl?: string; userRpcMap?: ChainRpcMap; expectedChainId?: number; timeoutMs?: number }): Promise<{ resultHex: string; blockNumber: number; endpointUsed: string; latencyMs: number; extraResults: Map<number, string> }> => {
  const slug = normalizeChainSlug(params.chain), meta = getChainRegistryEntry(slug), expChainId = params.expectedChainId ?? meta.chainId
  const urls = params.rpcUrl?.trim() ? [params.rpcUrl.trim(), ...getChainRpcUrls(slug, params.userRpcMap).filter((u) => u !== params.rpcUrl?.trim())] : getChainRpcUrls(slug, params.userRpcMap)
  const cd = checkEndpointsCooldown(urls)
  if (cd.allCoolingDown) throw new Error(`HTTP 429 Rate limited: All ${meta.name} endpoints in cooldown (${cd.secondsLeft}s).`)
  const errors: string[] = []
  for (const url of urls) {
    if (isEndpointCoolingDown(url)) continue
    try {
      const cachedId = getSessionCachedChainId(url)
      const batch: Array<{ id: number; method: string; params: unknown[] }> = [{ id: 1, method: params.method, params: params.rpcParams }, { id: 2, method: 'eth_blockNumber', params: [] }, ...(params.extraBatch ?? [])]
      if (cachedId === null && expChainId > 0) batch.push({ id: 3, method: 'eth_chainId', params: [] })
      const { map, latencyMs } = await rpcBatchHttp(url, batch, params.timeoutMs)
      if (map.has(3)) {
        const netId = Number(BigInt(map.get(3)!))
        setSessionCachedChainId(url, netId)
        if (expChainId > 0 && netId !== expChainId) throw new Error(`ChainId mismatch (${netId} !== ${expChainId})`)
      }
      recordEndpointSuccess(url)
      return { resultHex: map.get(1) ?? '0x0', blockNumber: map.has(2) ? Number(BigInt(map.get(2)!)) : 0, endpointUsed: url, latencyMs, extraResults: map }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'RPC error'
      if (isRateLimitError(msg)) recordEndpoint429(url)
      errors.push(`${url}: ${msg}`)
    }
  }
  throw new Error(`All RPC endpoints failed for ${meta.name}: ${errors.join(' | ')}`)
}

export const testChainRpcConnectivity = async (params: { rpcUrl: string; expectedChainId?: number; timeoutMs?: number }): Promise<ChainConnectivityResult> => {
  const url = params.rpcUrl.trim()
  if (!isValidRpcUrl(url)) return { chainIdHex: '0x0', chainIdNumber: 0, blockNumber: 0, latencyMs: 0, ok: false, error: 'Invalid HTTP/HTTPS RPC URL' }
  try {
    const { map, latencyMs } = await rpcBatchHttp(url, [{ id: 1, method: 'eth_chainId', params: [] }, { id: 2, method: 'eth_blockNumber', params: [] }], params.timeoutMs)
    const chainIdHex = map.get(1) ?? '0x0', chainIdNumber = Number(BigInt(chainIdHex)), blockNumber = Number(BigInt(map.get(2) ?? '0x0'))
    setSessionCachedChainId(url, chainIdNumber)
    if (params.expectedChainId && chainIdNumber !== params.expectedChainId) {
      return { chainIdHex, chainIdNumber, blockNumber, latencyMs, ok: false, error: `Chain ID mismatch: expected ${params.expectedChainId}, got ${chainIdNumber}` }
    }
    return { chainIdHex, chainIdNumber, blockNumber, latencyMs, ok: true, error: null }
  } catch (err: unknown) {
    return { chainIdHex: '0x0', chainIdNumber: 0, blockNumber: 0, latencyMs: 0, ok: false, error: err instanceof Error ? err.message : 'RPC failed' }
  }
}

export const fetchNativeBalance = async (params: {
  address: string; chain?: string; chainKey?: string; rpcUrl?: string; rpcUrls?: string[]; userRpcMap?: ChainRpcMap; customChains?: ChainConfig[]; symbol?: string; timeoutMs?: number
}): Promise<FetchBalanceResult> => {
  const slug = normalizeChainSlug(params.chain ?? params.chainKey ?? 'ethereum', undefined, params.address)
  const entry = getChainRegistryEntry(slug, params.customChains)
  if (entry.family === 'bitcoin' || isBitcoinChain(slug)) {
    if (slug === 'litecoin' || slug === 'dogecoin' || slug === 'bitcoincash') {
      const u = await fetchUtxoBalance(slug, params.address)
      return { rawWei: String(u.confirmedSats), formatted: u.balance, symbol: entry.symbol, rpcUrl: entry.defaultRpcUrl, endpointUsed: entry.defaultRpcUrl, blockNumber: 0, latencyMs: 50, fetchedAt: formatVietnamIsoTimestamp(), activityState: u.confirmedSats > 0 ? 'Active' : 'Fresh' }
    }
    return fetchBitcoinEsploraBalance({ address: params.address, timeoutMs: params.timeoutMs })
  }
  if (entry.family === 'solana') {
    const sol = await fetchSolanaNativeBalance({ address: params.address, endpoints: entry.rpcUrls, timeoutMs: params.timeoutMs })
    return { ...sol, activityState: BigInt(sol.rawWei || '0') > BigInt(0) ? 'Active' : 'Fresh' }
  }
  if (entry.family === 'tron') {
    const trx = await fetchTronNativeBalance({ address: params.address, endpoints: entry.rpcUrls, timeoutMs: params.timeoutMs })
    return { ...trx, activityState: BigInt(trx.rawWei || '0') > BigInt(0) ? 'Active' : 'Fresh' }
  }
  if (entry.family === 'ed25519') {
    if (slug === 'aptos' || slug === 'sui' || slug === 'ton' || slug === 'near' || slug === 'stellar') {
      const res = await fetchEd25519Balance(slug, params.address)
      const ep = res.endpointUsed ?? entry.defaultRpcUrl, raw = res.rawUnits ?? '0'
      return { rawWei: raw, formatted: res.balance, symbol: entry.symbol, rpcUrl: ep, endpointUsed: ep, blockNumber: 0, latencyMs: 50, fetchedAt: formatVietnamIsoTimestamp(), activityState: BigInt(raw || '0') > BigInt(0) ? 'Active' : 'Fresh' }
    }
  }
  if (entry.family === 'cosmos') {
    const res = await fetchCosmosBalance(params.address)
    return { rawWei: String(res.uatom), formatted: res.balance, symbol: entry.symbol, rpcUrl: entry.defaultRpcUrl, endpointUsed: entry.defaultRpcUrl, blockNumber: 0, latencyMs: 50, fetchedAt: formatVietnamIsoTimestamp(), activityState: res.uatom > 0 ? 'Active' : 'Fresh' }
  }
  if (entry.family === 'xrp') {
    const res = await fetchXrpBalance(params.address)
    return { rawWei: String(res.drops), formatted: res.balance, symbol: entry.symbol, rpcUrl: entry.defaultRpcUrl, endpointUsed: entry.defaultRpcUrl, blockNumber: 0, latencyMs: 50, fetchedAt: formatVietnamIsoTimestamp(), activityState: res.drops > 0 ? 'Active' : 'Fresh' }
  }
  const cleanAddr = params.address.trim()
  if (!isPublicEvmAddress(cleanAddr)) throw new Error('Invalid 0x40-hex EVM address')
  const { resultHex, blockNumber, endpointUsed, latencyMs, extraResults } = await executeHardenedRpcCall({
    chain: slug, method: 'eth_getBalance', rpcParams: [cleanAddr, 'latest'],
    extraBatch: [{ id: 4, method: 'eth_getTransactionCount', params: [cleanAddr, 'latest'] }, { id: 5, method: 'eth_getCode', params: [cleanAddr, 'latest'] }],
    rpcUrl: params.rpcUrl ?? params.rpcUrls?.[0], userRpcMap: params.userRpcMap, expectedChainId: entry.chainId, timeoutMs: params.timeoutMs,
  })
  const wei = BigInt(resultHex), nonce = Number(BigInt(extraResults.get(4) ?? '0x0')), codeBody = (extraResults.get(5) ?? '0x').replace(/^0x/i, ''), hasCode = codeBody.length > 0 && !/^0+$/.test(codeBody)
  const activityState: 'Fresh' | 'Active' = wei === BigInt(0) && nonce === 0 && !hasCode ? 'Fresh' : 'Active'
  return { rawWei: wei.toString(10), formatted: formatDecimalAmount(wei, entry.decimals ?? 18), symbol: params.symbol ?? entry.symbol, rpcUrl: endpointUsed, endpointUsed, blockNumber, latencyMs, fetchedAt: formatVietnamIsoTimestamp(), nonce, hasCode, txCount: nonce, activityState }
}

export const checkAddressContractTypeOnChain = async (params: {
  address: string
  chain: string
  userRpcMap?: ChainRpcMap
}): Promise<'EOA' | 'Contract'> => {
  const cleanAddr = params.address.trim()
  if (!isPublicEvmAddress(cleanAddr)) return 'EOA'
  try {
    const { resultHex } = await executeHardenedRpcCall({
      chain: params.chain, method: 'eth_getCode', rpcParams: [cleanAddr, 'latest'], userRpcMap: params.userRpcMap,
    })
    const body = resultHex.replace(/^0x/, '')
    return body.length > 0 && !/^0+$/.test(body) ? 'Contract' : 'EOA'
  } catch {
    return 'EOA'
  }
}

export const checkAllEvmChainsForAddress = async (params: { address: string; rpcMap?: ChainRpcMap; customChains?: ChainConfig[] }): Promise<AllChainsCheckRow[]> => {
  const evmChains = getEvmRegistryChains(params.customChains)
  return Promise.all(
    evmChains.map((chain) =>
      enqueueBalanceRequest(async (): Promise<AllChainsCheckRow> => {
        try {
          const res = await fetchNativeBalance({ address: params.address, chain: chain.id, userRpcMap: params.rpcMap, customChains: params.customChains })
          consumeHourlyChecks(1)
          return { chainId: chain.id, chainName: chain.name, symbol: chain.symbol, color: chain.color, formatted: res.formatted, rawWei: res.rawWei, status: res.rawWei === '0' ? 'zero' : 'ok', endpointUsed: res.endpointUsed ?? res.rpcUrl, blockNumber: res.blockNumber ?? 0, checkedAt: res.fetchedAt, error: null }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'RPC failed'
          return { chainId: chain.id, chainName: chain.name, symbol: chain.symbol, color: chain.color, formatted: '0.0000', rawWei: '0', status: isRateLimitError(msg) ? 'rate_limited' : 'error', endpointUsed: chain.defaultRpcUrl, blockNumber: 0, checkedAt: formatVietnamIsoTimestamp(), error: msg }
        }
      })
    )
  )
}

export {
  fetchErc20TokenBalance,
  fetchMulticall3TokenBalances,
  fetchErc20BalanceDetails,
  fetchMultiAddressBalances,
} from '@/lib/rpc-multicall'

// lib/rpc.ts — Hardened multi-chain JSON-RPC client reading from lib/chains/registry.ts (EVM, Bitcoin, Solana, Tron) with failover, 429 cooldown, and checkAllEvmChainsForAddress

import { decodeFunctionResult, encodeFunctionData, formatUnits, isAddress, parseAbi } from 'viem'
import { BITCOIN_ESPLORA_ENDPOINTS, fetchBitcoinEsploraBalance, formatSatsToBtc8, isBitcoinChain } from '@/lib/btc-esplora'
import { getChainRegistryEntry, getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
import { fetchSolanaNativeBalance } from '@/lib/chains/solana'
import { fetchTronNativeBalance } from '@/lib/chains/tron'
import {
  CHAIN_REGISTRY, DEFAULT_CHAIN_RPC_URLS, DEFAULT_RPC_TIMEOUT_MS, getAllChains, getChainRpcUrls,
  getDefaultRpcUrls, isValidRpcUrl, mergeAllStoredRpcMapWithDefaults, mergeRpcUrlsWithDefaults, resolveChainConfig, SUPPORTED_CHAINS,
} from '@/lib/rpc-constants'
import {
  BALANCE_CACHE_TTL_MS, type CachedWalletBalance, type ChainCooldownStatus, checkEndpointsCooldown, clearAllRpcCooldowns,
  clearRpcNetworkLogs, consumeAddressCheckQuota, consumeHourlyChecks, dedupeAddressCheck, enqueueBalanceRequest,
  getActiveCooldownCount, getAllCachedBalancesSnapshot, getCachedWalletBalance, getHourlyChecksRemaining,
  getRpcNetworkLogs, getSessionCachedChainId, getWatchlistCooldownRemainingSec, HOURLY_CHECK_CAP, INITIAL_429_COOLDOWN_MS,
  isAddressCheckInFlight, isEndpointCoolingDown, markWatchlistRefreshStarted, MAX_429_COOLDOWN_MS, MAX_CONCURRENT_REQUESTS,
  recordEndpoint429, recordEndpointSuccess, recordRpcHttpRequest, REQUEST_SPACING_MS, type RpcNetworkLogEntry,
  setCachedWalletBalance, setSessionCachedChainId, WATCHLIST_COOLDOWN_MS,
} from '@/lib/rpc-queue'
import { fetchErc20TokenMetadata, getEffectiveChainTokens, MULTICALL3_ADDRESS } from '@/lib/token-metadata'
import type { AddressChainBalanceRow, ChainConfig, ChainConnectivityResult, ChainRpcMap, Erc20TokenConfig, FetchBalanceResult, TokenBalanceEntry } from '@/types/wallet'

export {
  BALANCE_CACHE_TTL_MS, BITCOIN_ESPLORA_ENDPOINTS, type CachedWalletBalance, type ChainCooldownStatus, CHAIN_REGISTRY,
  checkEndpointsCooldown, clearAllRpcCooldowns, clearRpcNetworkLogs, consumeAddressCheckQuota, consumeHourlyChecks,
  dedupeAddressCheck, DEFAULT_CHAIN_RPC_URLS, DEFAULT_RPC_TIMEOUT_MS, enqueueBalanceRequest, fetchBitcoinEsploraBalance,
  fetchErc20TokenMetadata, formatSatsToBtc8, getActiveCooldownCount, getAllCachedBalancesSnapshot, getAllChains, getCachedWalletBalance,
  getChainRpcUrls, getDefaultRpcUrls, getEffectiveChainTokens, getHourlyChecksRemaining, getRpcNetworkLogs, getSessionCachedChainId,
  getWatchlistCooldownRemainingSec, HOURLY_CHECK_CAP, INITIAL_429_COOLDOWN_MS, isAddressCheckInFlight, isBitcoinChain,
  isEndpointCoolingDown, isValidRpcUrl, markWatchlistRefreshStarted, MAX_429_COOLDOWN_MS, MAX_CONCURRENT_REQUESTS,
  mergeAllStoredRpcMapWithDefaults, mergeRpcUrlsWithDefaults, recordEndpoint429, recordEndpointSuccess, recordRpcHttpRequest,
  REQUEST_SPACING_MS, resolveChainConfig, type RpcNetworkLogEntry, setCachedWalletBalance, setSessionCachedChainId,
  SUPPORTED_CHAINS, WATCHLIST_COOLDOWN_MS,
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

const rpcBatchHttp = async (rpcUrl: string, batch: Array<{ id: number; method: string; params: unknown[] }>, timeoutMs = DEFAULT_RPC_TIMEOUT_MS): Promise<{ map: Map<number, string>; latencyMs: number }> => {
  const url = rpcUrl.trim(), controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs), start = performance.now()
  let status = 0
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(batch.map((c) => ({ jsonrpc: '2.0', id: c.id, method: c.method, params: c.params }))), signal: controller.signal })
    status = res.status
    if (res.status === 429) throw new Error(`HTTP 429 Rate limited (${url})`)
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`)
    const json = (await res.json()) as unknown, items = Array.isArray(json) ? json : [json], map = new Map<number, string>()
    for (const item of items as Array<{ id?: number; result?: string; error?: { message?: string } }>) {
      if (item.error) throw new Error(item.error.message || 'JSON-RPC error')
      if (typeof item.id === 'number' && typeof item.result === 'string') map.set(item.id, item.result)
    }
    return { map, latencyMs: Math.round(performance.now() - start) }
  } finally {
    clearTimeout(timer)
    recordRpcHttpRequest({ url, httpMethod: 'POST', rpcMethods: batch.map((b) => b.method), batchSize: batch.length, status, latencyMs: Math.round(performance.now() - start) })
  }
}

export const executeHardenedRpcCall = async (params: { chain: string; method: string; rpcParams: unknown[]; rpcUrl?: string; userRpcMap?: ChainRpcMap; expectedChainId?: number; timeoutMs?: number }): Promise<{ resultHex: string; blockNumber: number; endpointUsed: string; latencyMs: number }> => {
  const slug = normalizeChainSlug(params.chain), meta = getChainRegistryEntry(slug), expChainId = params.expectedChainId ?? meta.chainId
  const urls = params.rpcUrl?.trim() ? [params.rpcUrl.trim(), ...getChainRpcUrls(slug, params.userRpcMap).filter((u) => u !== params.rpcUrl?.trim())] : getChainRpcUrls(slug, params.userRpcMap)
  const cd = checkEndpointsCooldown(urls)
  if (cd.allCoolingDown) throw new Error(`HTTP 429 Rate limited: All ${meta.name} endpoints in cooldown (${cd.secondsLeft}s).`)
  const errors: string[] = []
  for (const url of urls) {
    if (isEndpointCoolingDown(url)) continue
    try {
      const cachedId = getSessionCachedChainId(url)
      const batch: Array<{ id: number; method: string; params: unknown[] }> = [{ id: 1, method: params.method, params: params.rpcParams }, { id: 2, method: 'eth_blockNumber', params: [] }]
      if (cachedId === null && expChainId > 0) batch.push({ id: 3, method: 'eth_chainId', params: [] })
      const { map, latencyMs } = await rpcBatchHttp(url, batch, params.timeoutMs)
      if (map.has(3)) {
        const netId = Number(BigInt(map.get(3)!))
        setSessionCachedChainId(url, netId)
        if (expChainId > 0 && netId !== expChainId) throw new Error(`ChainId mismatch (${netId} !== ${expChainId})`)
      }
      recordEndpointSuccess(url)
      return { resultHex: map.get(1) ?? '0x0', blockNumber: map.has(2) ? Number(BigInt(map.get(2)!)) : 0, endpointUsed: url, latencyMs }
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
  if (entry.family === 'bitcoin' || isBitcoinChain(slug)) return fetchBitcoinEsploraBalance({ address: params.address, timeoutMs: params.timeoutMs })
  if (entry.family === 'solana') return fetchSolanaNativeBalance({ address: params.address, endpoints: entry.rpcUrls, timeoutMs: params.timeoutMs })
  if (entry.family === 'tron') return fetchTronNativeBalance({ address: params.address, endpoints: entry.rpcUrls, timeoutMs: params.timeoutMs })
  const cleanAddr = params.address.trim()
  if (!isPublicEvmAddress(cleanAddr)) throw new Error('Invalid 0x40-hex EVM address')
  const { resultHex, blockNumber, endpointUsed, latencyMs } = await executeHardenedRpcCall({
    chain: slug, method: 'eth_getBalance', rpcParams: [cleanAddr, 'latest'], rpcUrl: params.rpcUrl ?? params.rpcUrls?.[0], userRpcMap: params.userRpcMap, expectedChainId: entry.chainId, timeoutMs: params.timeoutMs,
  })
  const wei = BigInt(resultHex)
  return { rawWei: wei.toString(10), formatted: formatDecimalAmount(wei, entry.decimals ?? 18), symbol: params.symbol ?? entry.symbol, rpcUrl: endpointUsed, endpointUsed, blockNumber, latencyMs, fetchedAt: new Date().toISOString() }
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
  consumeHourlyChecks(evmChains.length)
  return Promise.all(
    evmChains.map((chain) =>
      enqueueBalanceRequest(async (): Promise<AllChainsCheckRow> => {
        try {
          const res = await fetchNativeBalance({ address: params.address, chain: chain.id, userRpcMap: params.rpcMap, customChains: params.customChains })
          return { chainId: chain.id, chainName: chain.name, symbol: chain.symbol, color: chain.color, formatted: res.formatted, rawWei: res.rawWei, status: res.rawWei === '0' ? 'zero' : 'ok', endpointUsed: res.endpointUsed ?? res.rpcUrl, blockNumber: res.blockNumber ?? 0, checkedAt: res.fetchedAt, error: null }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'RPC failed'
          return { chainId: chain.id, chainName: chain.name, symbol: chain.symbol, color: chain.color, formatted: '0.0000', rawWei: '0', status: isRateLimitError(msg) ? 'rate_limited' : 'error', endpointUsed: chain.defaultRpcUrl, blockNumber: 0, checkedAt: new Date().toISOString(), error: msg }
        }
      })
    )
  )
}

export const fetchErc20TokenBalance = async (params: { walletAddress: string; token: Erc20TokenConfig; rpcUrl?: string; userRpcMap?: ChainRpcMap; timeoutMs?: number }): Promise<TokenBalanceEntry> => {
  const { token, walletAddress } = params
  try {
    const data = encodeFunctionData({ abi: ERC20_BALANCE_ABI, functionName: 'balanceOf', args: [walletAddress.trim() as `0x${string}`] })
    const { resultHex } = await executeHardenedRpcCall({ chain: token.chain, method: 'eth_call', rpcParams: [{ to: token.contractAddress.trim(), data }, 'latest'], rpcUrl: params.rpcUrl, userRpcMap: params.userRpcMap, timeoutMs: params.timeoutMs })
    const raw = resultHex === '0x' ? BigInt(0) : decodeFunctionResult({ abi: ERC20_BALANCE_ABI, functionName: 'balanceOf', data: resultHex as `0x${string}` })
    return { tokenId: token.id, symbol: token.symbol, contractAddress: token.contractAddress, formatted: formatDecimalAmount(raw, token.decimals), error: null }
  } catch (err: unknown) {
    return { tokenId: token.id, symbol: token.symbol, contractAddress: token.contractAddress, formatted: null, error: err instanceof Error ? err.message : 'Token query failed' }
  }
}

export const fetchMulticall3TokenBalances = async (params: { walletAddress: string; chain: string; tokens: Erc20TokenConfig[]; rpcUrl?: string; userRpcMap?: ChainRpcMap; timeoutMs?: number }): Promise<Record<string, { raw: string; formatted: string }>> => {
  const slug = normalizeChainSlug(params.chain), chainTokens = params.tokens.filter((t) => normalizeChainSlug(t.chain) === slug)
  if (chainTokens.length === 0 || !isPublicEvmAddress(params.walletAddress)) return {}
  const calls = chainTokens.map((t) => ({ target: t.contractAddress.trim() as `0x${string}`, allowFailure: true, callData: encodeFunctionData({ abi: ERC20_BALANCE_ABI, functionName: 'balanceOf', args: [params.walletAddress.trim() as `0x${string}`] }) }))
  const callData = encodeFunctionData({ abi: MULTICALL3_ABI, functionName: 'aggregate3', args: [calls] })
  const { resultHex } = await executeHardenedRpcCall({ chain: slug, method: 'eth_call', rpcParams: [{ to: MULTICALL3_ADDRESS, data: callData }, 'latest'], rpcUrl: params.rpcUrl, userRpcMap: params.userRpcMap, timeoutMs: params.timeoutMs })
  const decoded = decodeFunctionResult({ abi: MULTICALL3_ABI, functionName: 'aggregate3', data: resultHex as `0x${string}` })
  const out: Record<string, { raw: string; formatted: string }> = {}
  chainTokens.forEach((tok, idx) => {
    const r = decoded[idx]
    if (r?.success && r.returnData && r.returnData !== '0x') {
      try { const b = decodeFunctionResult({ abi: ERC20_BALANCE_ABI, functionName: 'balanceOf', data: r.returnData }); out[tok.symbol.toUpperCase()] = { raw: b.toString(10), formatted: formatDecimalAmount(b, tok.decimals) } }
      catch { out[tok.symbol.toUpperCase()] = { raw: '0', formatted: '0.0000' } }
    } else out[tok.symbol.toUpperCase()] = { raw: '0', formatted: '0.0000' }
  })
  return out
}

export const fetchErc20BalanceDetails = async (params: { walletAddress: string; token: Erc20TokenConfig; chain?: string }): Promise<{ raw: string; formatted: string }> => {
  const map = await fetchMulticall3TokenBalances({ walletAddress: params.walletAddress, chain: params.chain ?? params.token.chain, tokens: [params.token] })
  return map[params.token.symbol.toUpperCase()] ?? { raw: '0', formatted: '0.0000' }
}

export const fetchMultiAddressBalances = async (params: { targets: Array<{ id: string; label: string; address: string; chain?: string }>; chains: string[]; rpcUrls: ChainRpcMap; customChains: ChainConfig[]; tokens: Erc20TokenConfig[] }): Promise<AddressChainBalanceRow[]> => {
  const tasks: Promise<AddressChainBalanceRow>[] = []
  for (const target of params.targets) {
    for (const rawKey of params.chains) {
      const chainKey = normalizeChainSlug(rawKey, undefined, target.address), cfg = getChainRegistryEntry(chainKey, params.customChains), rowKey = `${target.id}:${chainKey}`
      tasks.push(enqueueBalanceRequest(async (): Promise<AddressChainBalanceRow> => {
        try {
          const nativeRes = await fetchNativeBalance({ address: target.address, chain: chainKey, userRpcMap: params.rpcUrls, customChains: params.customChains, symbol: cfg.symbol })
          return { rowKey, targetId: target.id, label: target.label, address: target.address, chain: chainKey, nativeSymbol: cfg.symbol, nativeFormatted: nativeRes.formatted, tokenBalances: [], status: 'success', error: null, updatedAt: nativeRes.fetchedAt, endpointUsed: nativeRes.endpointUsed ?? null, blockNumber: nativeRes.blockNumber ?? null, latencyMs: nativeRes.latencyMs ?? null }
        } catch (err: unknown) {
          return { rowKey, targetId: target.id, label: target.label, address: target.address, chain: chainKey, nativeSymbol: cfg.symbol, nativeFormatted: null, tokenBalances: [], status: 'error', error: err instanceof Error ? err.message : 'Check failed', updatedAt: new Date().toISOString() }
        }
      }))
    }
  }
  return Promise.all(tasks)
}

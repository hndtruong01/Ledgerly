// lib/rpc.ts — Multi-chain JSON-RPC batch caller, session chainId cache, Multicall3 aggregate3, and localStorage token metadata cache

import { decodeFunctionResult, encodeFunctionData, erc20Abi, formatEther, formatUnits } from 'viem'
import { DEFAULT_RPC_TIMEOUT_MS, getChainRpcUrls, isValidRpcUrl, resolveChainConfig } from '@/lib/rpc-constants'
import {
  checkEndpointsCooldown, getSessionCachedChainId, isEndpointCoolingDown,
  recordEndpoint429, recordEndpointSuccess, recordRpcHttpRequest, setSessionCachedChainId,
} from '@/lib/rpc-queue'
import {
  getCachedTokenMetadata, getEffectiveChainTokens, MULTICALL3_ADDRESS,
  MULTICALL3_AGGREGATE3_ABI, setCachedTokenMetadata,
} from '@/lib/token-metadata'
import type { ChainConnectivityResult, ChainRpcMap, Erc20TokenConfig, FetchBalanceResult } from '@/types/wallet'

export * from '@/lib/rpc-constants'
export * from '@/lib/rpc-queue'
export * from '@/lib/token-metadata'
export * from '@/lib/btc-esplora'

export const isPublicEvmAddress = (val: string): boolean =>
  !val.trim().includes(' ') && /^0x[a-fA-F0-9]{40}$/.test(val.trim())

export const formatDecimalAmount = (raw: bigint, decimals: number = 18): string => {
  const full = decimals === 18 ? formatEther(raw) : formatUnits(raw, decimals)
  const [whole, fraction = ''] = full.split('.')
  return !fraction ? `${whole}.0000` : `${whole}.${fraction.slice(0, 6).replace(/0+$/, '').padEnd(4, '0')}`
}

export const isRateLimitError = (msg: string): boolean => /429|rate limit|too many requests/i.test(msg)

export interface JsonRpcBatchCallItem { id: number; method: string; params: unknown[] }
interface JsonRpcBatchResponseItem { id?: number; result?: string; error?: { code?: number; message?: string } }

export const rpcBatchPost = async (
  rpcUrl: string,
  calls: JsonRpcBatchCallItem[],
  timeoutMs: number = DEFAULT_RPC_TIMEOUT_MS
): Promise<Map<number, string>> => {
  if (!isValidRpcUrl(rpcUrl)) throw new Error('Invalid HTTP/HTTPS RPC URL')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const start = performance.now()
  let status = 0
  try {
    const bodyPayload = calls.map((c) => ({ jsonrpc: '2.0', id: c.id, method: c.method, params: c.params }))
    const res = await fetch(rpcUrl.trim(), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload), signal: controller.signal,
    })
    status = res.status
    if (res.status === 429) throw new Error(`RPC HTTP 429: Too Many Requests (${rpcUrl})`)
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}: ${res.statusText}`)
    const rawJson = (await res.json()) as JsonRpcBatchResponseItem[] | JsonRpcBatchResponseItem
    const list = Array.isArray(rawJson) ? rawJson : [rawJson]
    const resultMap = new Map<number, string>()
    for (const item of list) {
      if (item.error) {
        const errMsg = item.error.message || 'JSON-RPC error'
        if (item.error.code === 429 || isRateLimitError(errMsg)) throw new Error(`RPC HTTP 429: ${errMsg}`)
        throw new Error(errMsg)
      }
      if (typeof item.id === 'number' && typeof item.result === 'string') resultMap.set(item.id, item.result)
    }
    return resultMap
  } finally {
    clearTimeout(timer)
    recordRpcHttpRequest({ url: rpcUrl.trim(), httpMethod: 'POST', rpcMethods: calls.map((c) => c.method), batchSize: calls.length, status, latencyMs: Math.round(performance.now() - start) })
  }
}

export const executeHardenedRpcBatch = async (params: {
  chain: string; calls: JsonRpcBatchCallItem[]; userRpcMap?: ChainRpcMap; timeoutMs?: number
}): Promise<{ results: Map<number, string>; endpointUsed: string; latencyMs: number }> => {
  const chainMeta = resolveChainConfig(params.chain)
  const candidateUrls = getChainRpcUrls(params.chain, params.userRpcMap)
  const timeoutMs = params.timeoutMs ?? DEFAULT_RPC_TIMEOUT_MS
  const cdStatus = checkEndpointsCooldown(candidateUrls)
  if (cdStatus.allCoolingDown) {
    throw new Error(`HTTP 429 Rate limited: All ${chainMeta.name} endpoints in cooldown. Next retry at ${cdStatus.retryTimeFormatted} (${cdStatus.secondsLeft}s).`)
  }

  const errors: string[] = []
  const CHAIN_ID_CALL_ID = 999
  for (const url of candidateUrls) {
    if (isEndpointCoolingDown(url)) continue
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const start = performance.now()
      try {
        const cachedChainId = getSessionCachedChainId(url)
        const hasExplicitChainId = params.calls.some((c) => c.method === 'eth_chainId')
        const batchCalls: JsonRpcBatchCallItem[] =
          cachedChainId === null && !hasExplicitChainId
            ? [...params.calls, { id: CHAIN_ID_CALL_ID, method: 'eth_chainId', params: [] }]
            : params.calls
        const results = await rpcBatchPost(url, batchCalls, timeoutMs)
        const observedChainId = cachedChainId ?? Number(BigInt(results.get(CHAIN_ID_CALL_ID) ?? results.get(params.calls.find((c) => c.method === 'eth_chainId')?.id ?? -1) ?? '0x0'))
        if (observedChainId !== chainMeta.chainId) throw new Error(`Chain ID mismatch: expected ${chainMeta.chainId}, got ${observedChainId}`)
        if (cachedChainId === null) setSessionCachedChainId(url, observedChainId)
        recordEndpointSuccess(url)
        return { results, endpointUsed: url, latencyMs: Math.round(performance.now() - start) }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unknown RPC failure'
        if (isRateLimitError(msg)) {
          const waitMs = recordEndpoint429(url)
          errors.push(`${url}: HTTP 429 (cooldown ${Math.round(waitMs / 1000)}s)`)
          break
        }
        if (attempt === 2) errors.push(`${url}: ${msg}`)
      }
    }
  }
  throw new Error(`All RPC endpoints failed for ${chainMeta.name}. Details: ${errors.join('; ')}`)
}

export interface HardenedRpcResult { resultHex: string; endpointUsed: string; blockNumber: number; latencyMs: number }

export const executeHardenedRpcCall = async (params: {
  chain: string; method: string; rpcParams: unknown[]; userRpcMap?: ChainRpcMap; timeoutMs?: number
}): Promise<HardenedRpcResult> => {
  const { results, endpointUsed, latencyMs } = await executeHardenedRpcBatch({
    chain: params.chain, calls: [{ id: 1, method: params.method, params: params.rpcParams }],
    userRpcMap: params.userRpcMap, timeoutMs: params.timeoutMs,
  })
  const resultHex = results.get(1)
  if (typeof resultHex !== 'string') throw new Error(`Invalid ${params.method} response`)
  return { resultHex, endpointUsed, blockNumber: 0, latencyMs }
}

export const fetchNativeBalance = async (params: {
  address: string; chain: string; rpcUrl?: string; symbol?: string; timeoutMs?: number; userRpcMap?: ChainRpcMap
}): Promise<FetchBalanceResult> => {
  const cleanAddress = params.address.trim()
  if (!isPublicEvmAddress(cleanAddress)) throw new Error('Invalid public EVM address')
  const chainMeta = resolveChainConfig(params.chain)
  const customMap = params.rpcUrl ? { [params.chain]: params.rpcUrl } : params.userRpcMap
  const { results, endpointUsed, latencyMs } = await executeHardenedRpcBatch({
    chain: params.chain,
    calls: [
      { id: 1, method: 'eth_getBalance', params: [cleanAddress, 'latest'] },
      { id: 2, method: 'eth_blockNumber', params: [] },
    ],
    userRpcMap: customMap, timeoutMs: params.timeoutMs,
  })
  const balHex = results.get(1)
  if (typeof balHex !== 'string') throw new Error('Missing eth_getBalance in batch response')
  const blockHex = results.get(2) ?? '0x0', wei = BigInt(balHex)
  return {
    rawWei: wei.toString(10), formatted: formatDecimalAmount(wei, 18), symbol: params.symbol || chainMeta.symbol,
    rpcUrl: endpointUsed, endpointUsed, blockNumber: blockHex !== '0x0' ? Number(BigInt(blockHex)) : 0, latencyMs, fetchedAt: new Date().toISOString(),
  }
}

export const fetchMulticall3TokenBalances = async (params: {
  walletAddress: string; chain: string; tokens?: Erc20TokenConfig[]; rpcUrl?: string; userRpcMap?: ChainRpcMap
}): Promise<Record<string, { raw: string; formatted: string; symbol: string; decimals: number; contractAddress: string }>> => {
  const cleanWallet = params.walletAddress.trim()
  if (!isPublicEvmAddress(cleanWallet)) throw new Error('Invalid wallet address for Multicall3')
  const effectiveTokens = getEffectiveChainTokens(params.chain, params.tokens ?? [])
  if (effectiveTokens.length === 0) return {}
  const calls = effectiveTokens.map((tok) => ({
    target: tok.contractAddress.trim() as `0x${string}`, allowFailure: true,
    callData: encodeFunctionData({ abi: erc20Abi, functionName: 'balanceOf', args: [cleanWallet as `0x${string}`] }),
  }))
  const aggregateCallData = encodeFunctionData({ abi: MULTICALL3_AGGREGATE3_ABI, functionName: 'aggregate3', args: [calls] })
  const customMap = params.rpcUrl ? { [params.chain]: params.rpcUrl } : params.userRpcMap
  const callRes = await executeHardenedRpcCall({
    chain: params.chain, method: 'eth_call', rpcParams: [{ to: MULTICALL3_ADDRESS, data: aggregateCallData }, 'latest'], userRpcMap: customMap,
  })
  const decoded = decodeFunctionResult({ abi: MULTICALL3_AGGREGATE3_ABI, functionName: 'aggregate3', data: callRes.resultHex as `0x${string}` })
  const out: Record<string, { raw: string; formatted: string; symbol: string; decimals: number; contractAddress: string }> = {}
  for (let i = 0; i < effectiveTokens.length; i += 1) {
    const tok = effectiveTokens[i], item = decoded[i]
    let rawBig = BigInt(0)
    if (item?.success && item.returnData && item.returnData !== '0x' && item.returnData.length >= 66) {
      try { rawBig = decodeFunctionResult({ abi: erc20Abi, functionName: 'balanceOf', data: item.returnData }) } catch { rawBig = BigInt(0) }
    }
    const entry = { raw: rawBig.toString(10), formatted: formatDecimalAmount(rawBig, tok.decimals), symbol: tok.symbol, decimals: tok.decimals, contractAddress: tok.contractAddress }
    out[tok.contractAddress.toLowerCase()] = entry
    out[tok.symbol.toUpperCase()] = entry
  }
  return out
}

export const testChainConnectivity = async (rpcUrl: string, timeoutMs: number = DEFAULT_RPC_TIMEOUT_MS): Promise<ChainConnectivityResult> => {
  const start = performance.now()
  try {
    const results = await rpcBatchPost(rpcUrl, [{ id: 1, method: 'eth_chainId', params: [] }, { id: 2, method: 'eth_blockNumber', params: [] }], timeoutMs)
    const chainIdHex = results.get(1) ?? '0x0', blockHex = results.get(2) ?? '0x0', chainIdNumber = Number(BigInt(chainIdHex))
    if (chainIdNumber > 0) setSessionCachedChainId(rpcUrl, chainIdNumber)
    return { chainIdHex, chainIdNumber, blockNumber: Number(BigInt(blockHex)), latencyMs: Math.round(performance.now() - start), ok: true, error: null }
  } catch (err: unknown) {
    return { chainIdHex: '0x0', chainIdNumber: 0, blockNumber: 0, latencyMs: Math.round(performance.now() - start), ok: false, error: err instanceof Error ? err.message : 'Connectivity check failed' }
  }
}

export const fetchErc20BalanceDetails = async (params: {
  walletAddress: string; token: Erc20TokenConfig; rpcUrl?: string; userRpcMap?: ChainRpcMap
}): Promise<{ raw: string; formatted: string }> => {
  const map = await fetchMulticall3TokenBalances({ walletAddress: params.walletAddress, chain: params.token.chain, tokens: [params.token], rpcUrl: params.rpcUrl, userRpcMap: params.userRpcMap })
  const hit = map[params.token.contractAddress.toLowerCase()] ?? map[params.token.symbol.toUpperCase()]
  return hit ? { raw: hit.raw, formatted: hit.formatted } : { raw: '0', formatted: '0.0000' }
}

export const fetchErc20Balance = async (params: {
  walletAddress: string; token: Erc20TokenConfig; rpcUrl?: string; userRpcMap?: ChainRpcMap
}): Promise<string> => (await fetchErc20BalanceDetails(params)).formatted

export const fetchErc20TokenMetadata = async (params: {
  contractAddress: string; chain: string; rpcUrl?: string; userRpcMap?: ChainRpcMap
}): Promise<Omit<Erc20TokenConfig, 'id'>> => {
  const clean = params.contractAddress.trim()
  if (!isPublicEvmAddress(clean)) throw new Error('Invalid ERC-20 contract address')
  const cached = getCachedTokenMetadata(params.chain, clean)
  if (cached) return { chain: params.chain, contractAddress: clean, symbol: cached.symbol, decimals: cached.decimals }

  const symData = encodeFunctionData({ abi: erc20Abi, functionName: 'symbol' }), decData = encodeFunctionData({ abi: erc20Abi, functionName: 'decimals' })
  const aggregateData = encodeFunctionData({
    abi: MULTICALL3_AGGREGATE3_ABI, functionName: 'aggregate3',
    args: [[{ target: clean as `0x${string}`, allowFailure: false, callData: symData }, { target: clean as `0x${string}`, allowFailure: false, callData: decData }]],
  })
  const customMap = params.rpcUrl ? { [params.chain]: params.rpcUrl } : params.userRpcMap
  const callRes = await executeHardenedRpcCall({ chain: params.chain, method: 'eth_call', rpcParams: [{ to: MULTICALL3_ADDRESS, data: aggregateData }, 'latest'], userRpcMap: customMap })
  const decoded = decodeFunctionResult({ abi: MULTICALL3_AGGREGATE3_ABI, functionName: 'aggregate3', data: callRes.resultHex as `0x${string}` })
  const symbol = decodeFunctionResult({ abi: erc20Abi, functionName: 'symbol', data: decoded[0].returnData })
  const decimals = Number(decodeFunctionResult({ abi: erc20Abi, functionName: 'decimals', data: decoded[1].returnData }))
  setCachedTokenMetadata({ chain: params.chain, contractAddress: clean, symbol, decimals })
  return { chain: params.chain, contractAddress: clean, symbol, decimals }
}

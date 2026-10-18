// lib/rpc.ts — Hardened multi-chain RPC caller with chainId validation, failover, and retry

import { decodeFunctionResult, encodeFunctionData, erc20Abi, formatEther, formatUnits } from 'viem'
import {
  DEFAULT_RPC_TIMEOUT_MS,
  getChainRpcUrls,
  isValidRpcUrl,
  resolveChainConfig,
} from '@/lib/rpc-constants'
import type {
  ChainConnectivityResult,
  ChainRpcMap,
  Erc20TokenConfig,
  FetchBalanceResult,
} from '@/types/wallet'

export * from '@/lib/rpc-constants'

export const isPublicEvmAddress = (value: string): boolean => {
  const trimmed = value.trim()
  return !trimmed.includes(' ') && /^0x[a-fA-F0-9]{40}$/.test(trimmed)
}

export const formatDecimalAmount = (raw: bigint, decimals: number = 18): string => {
  const full = decimals === 18 ? formatEther(raw) : formatUnits(raw, decimals)
  const [whole, fraction = ''] = full.split('.')
  if (!fraction) return `${whole}.0000`
  const trimmed = fraction.slice(0, 6).replace(/0+$/, '')
  return `${whole}.${trimmed.padEnd(4, '0')}`
}

const rpcPost = async (
  rpcUrl: string,
  method: string,
  params: unknown[],
  timeoutMs: number = DEFAULT_RPC_TIMEOUT_MS
): Promise<string> => {
  if (!isValidRpcUrl(rpcUrl)) throw new Error('Invalid HTTP/HTTPS RPC URL')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(rpcUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}: ${res.statusText}`)
    const json = (await res.json()) as { result?: string; error?: { message?: string } }
    if (json.error) throw new Error(json.error.message || 'JSON-RPC error')
    if (typeof json.result !== 'string') throw new Error(`Invalid ${method} response`)
    return json.result
  } finally {
    clearTimeout(timer)
  }
}

export interface HardenedRpcResult {
  resultHex: string
  endpointUsed: string
  blockNumber: number
  latencyMs: number
}

export const executeHardenedRpcCall = async (params: {
  chain: string
  method: string
  rpcParams: unknown[]
  userRpcMap?: ChainRpcMap
  timeoutMs?: number
}): Promise<HardenedRpcResult> => {
  const chainMeta = resolveChainConfig(params.chain)
  const candidateUrls = getChainRpcUrls(params.chain, params.userRpcMap)
  const timeoutMs = params.timeoutMs ?? DEFAULT_RPC_TIMEOUT_MS
  const errors: string[] = []

  for (const url of candidateUrls) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const start = performance.now()
      try {
        const chainIdHex = await rpcPost(url, 'eth_chainId', [], timeoutMs)
        const observedChainId = Number(BigInt(chainIdHex))
        if (observedChainId !== chainMeta.chainId) {
          throw new Error(`Chain ID mismatch: expected ${chainMeta.chainId}, got ${observedChainId}`)
        }

        const [resultHex, blockHex] = await Promise.all([
          rpcPost(url, params.method, params.rpcParams, timeoutMs),
          rpcPost(url, 'eth_blockNumber', [], timeoutMs).catch(() => '0x0'),
        ])

        const latencyMs = Math.round(performance.now() - start)
        const blockNumber = blockHex !== '0x0' ? Number(BigInt(blockHex)) : 0

        return { resultHex, endpointUsed: url, blockNumber, latencyMs }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unknown RPC failure'
        if (attempt === 2) {
          errors.push(`${url}: ${msg}`)
        }
      }
    }
  }

  throw new Error(`All RPC endpoints failed for ${chainMeta.name}. Details: ${errors.join('; ')}`)
}

export const fetchNativeBalance = async (params: {
  address: string
  chain: string
  rpcUrl?: string
  symbol?: string
  timeoutMs?: number
  userRpcMap?: ChainRpcMap
}): Promise<FetchBalanceResult> => {
  const cleanAddress = params.address.trim()
  if (!isPublicEvmAddress(cleanAddress)) {
    throw new Error('Security Violation: Only a 42-character public EVM address may be sent to an RPC.')
  }
  const chainMeta = resolveChainConfig(params.chain)
  const customMap = params.rpcUrl ? { [params.chain]: params.rpcUrl } : params.userRpcMap

  const callResult = await executeHardenedRpcCall({
    chain: params.chain,
    method: 'eth_getBalance',
    rpcParams: [cleanAddress, 'latest'],
    userRpcMap: customMap,
    timeoutMs: params.timeoutMs,
  })

  const wei = BigInt(callResult.resultHex)
  return {
    rawWei: wei.toString(10),
    formatted: formatDecimalAmount(wei, 18),
    symbol: params.symbol || chainMeta.symbol,
    rpcUrl: callResult.endpointUsed,
    endpointUsed: callResult.endpointUsed,
    blockNumber: callResult.blockNumber,
    latencyMs: callResult.latencyMs,
    fetchedAt: new Date().toISOString(),
  }
}

export const testChainConnectivity = async (
  rpcUrl: string,
  timeoutMs: number = DEFAULT_RPC_TIMEOUT_MS
): Promise<ChainConnectivityResult> => {
  const start = performance.now()
  try {
    const [chainIdHex, blockHex] = await Promise.all([
      rpcPost(rpcUrl, 'eth_chainId', [], timeoutMs),
      rpcPost(rpcUrl, 'eth_blockNumber', [], timeoutMs),
    ])
    return {
      chainIdHex,
      chainIdNumber: Number(BigInt(chainIdHex)),
      blockNumber: Number(BigInt(blockHex)),
      latencyMs: Math.round(performance.now() - start),
      ok: true,
      error: null,
    }
  } catch (err: unknown) {
    return {
      chainIdHex: '0x0',
      chainIdNumber: 0,
      blockNumber: 0,
      latencyMs: Math.round(performance.now() - start),
      ok: false,
      error: err instanceof Error ? err.message : 'Connectivity check failed',
    }
  }
}

export const fetchErc20Balance = async (params: {
  walletAddress: string
  token: Erc20TokenConfig
  rpcUrl?: string
  userRpcMap?: ChainRpcMap
}): Promise<string> => {
  if (!isPublicEvmAddress(params.walletAddress) || !isPublicEvmAddress(params.token.contractAddress)) {
    throw new Error('Invalid public address for ERC-20 balanceOf')
  }
  const callData = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [params.walletAddress.trim() as `0x${string}`],
  })
  const customMap = params.rpcUrl ? { [params.token.chain]: params.rpcUrl } : params.userRpcMap
  const callResult = await executeHardenedRpcCall({
    chain: params.token.chain,
    method: 'eth_call',
    rpcParams: [{ to: params.token.contractAddress.trim(), data: callData }, 'latest'],
    userRpcMap: customMap,
  })
  const rawBalance = decodeFunctionResult({
    abi: erc20Abi,
    functionName: 'balanceOf',
    data: callResult.resultHex as `0x${string}`,
  })
  return formatDecimalAmount(rawBalance, params.token.decimals)
}

export const fetchErc20TokenMetadata = async (params: {
  contractAddress: string
  chain: string
  rpcUrl?: string
  userRpcMap?: ChainRpcMap
}): Promise<Omit<Erc20TokenConfig, 'id'>> => {
  const clean = params.contractAddress.trim()
  if (!isPublicEvmAddress(clean)) throw new Error('Invalid ERC-20 contract address')
  const symData = encodeFunctionData({ abi: erc20Abi, functionName: 'symbol' })
  const decData = encodeFunctionData({ abi: erc20Abi, functionName: 'decimals' })
  const customMap = params.rpcUrl ? { [params.chain]: params.rpcUrl } : params.userRpcMap
  const [symRes, decRes] = await Promise.all([
    executeHardenedRpcCall({ chain: params.chain, method: 'eth_call', rpcParams: [{ to: clean, data: symData }, 'latest'], userRpcMap: customMap }),
    executeHardenedRpcCall({ chain: params.chain, method: 'eth_call', rpcParams: [{ to: clean, data: decData }, 'latest'], userRpcMap: customMap }),
  ])
  const symbol = decodeFunctionResult({ abi: erc20Abi, functionName: 'symbol', data: symRes.resultHex as `0x${string}` })
  const decimals = Number(decodeFunctionResult({ abi: erc20Abi, functionName: 'decimals', data: decRes.resultHex as `0x${string}` }))
  return { chain: params.chain, contractAddress: clean, symbol, decimals }
}

// lib/rpc.ts — Multi-chain RPC config, connectivity testing, native eth_getBalance, and ERC-20 queries

import {
  decodeFunctionResult,
  encodeFunctionData,
  erc20Abi,
  formatEther,
  formatUnits,
} from 'viem'
import type {
  ChainConfig,
  ChainConnectivityResult,
  ChainRpcMap,
  Erc20TokenConfig,
  FetchBalanceResult,
} from '@/types/wallet'

export const DEFAULT_RPC_TIMEOUT_MS = 8000

export const CHAIN_REGISTRY: Record<string, ChainConfig> = {
  ethereum: {
    id: 'ethereum',
    name: 'Ethereum',
    chainId: 1,
    symbol: 'ETH',
    defaultRpcUrl: 'https://eth.llamarpc.com',
  },
  bnb: {
    id: 'bnb',
    name: 'BNB Chain',
    chainId: 56,
    symbol: 'BNB',
    defaultRpcUrl: 'https://bsc-dataseed.binance.org',
  },
  polygon: {
    id: 'polygon',
    name: 'Polygon',
    chainId: 137,
    symbol: 'POL',
    defaultRpcUrl: 'https://polygon-rpc.com',
  },
  arbitrum: {
    id: 'arbitrum',
    name: 'Arbitrum',
    chainId: 42161,
    symbol: 'ETH',
    defaultRpcUrl: 'https://arb1.arbitrum.io/rpc',
  },
  base: {
    id: 'base',
    name: 'Base',
    chainId: 8453,
    symbol: 'ETH',
    defaultRpcUrl: 'https://mainnet.base.org',
  },
}

export const SUPPORTED_CHAINS: ChainConfig[] = Object.values(CHAIN_REGISTRY)

export const getAllChains = (customChains: ChainConfig[] = []): ChainConfig[] => [
  ...SUPPORTED_CHAINS,
  ...customChains,
]

export const resolveChainConfig = (
  chainIdKey: string,
  customChains: ChainConfig[] = []
): ChainConfig => {
  return (
    CHAIN_REGISTRY[chainIdKey] ??
    customChains.find((c) => c.id === chainIdKey) ??
    CHAIN_REGISTRY.ethereum
  )
}

export const getDefaultRpcUrls = (): ChainRpcMap => ({
  ethereum: CHAIN_REGISTRY.ethereum.defaultRpcUrl,
  bnb: CHAIN_REGISTRY.bnb.defaultRpcUrl,
  polygon: CHAIN_REGISTRY.polygon.defaultRpcUrl,
  arbitrum: CHAIN_REGISTRY.arbitrum.defaultRpcUrl,
  base: CHAIN_REGISTRY.base.defaultRpcUrl,
})

// Strict security guard: only standard 42-char hex public EVM addresses may be sent to an RPC
export const isPublicEvmAddress = (value: string): boolean => {
  const trimmed: string = value.trim()
  return !trimmed.includes(' ') && /^0x[a-fA-F0-9]{40}$/.test(trimmed)
}

export const isValidRpcUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

interface JsonRpcResponse {
  result?: string
  error?: { code?: number; message?: string }
}

const rpcCall = async (
  rpcUrl: string,
  method: string,
  params: unknown[],
  timeoutMs: number = DEFAULT_RPC_TIMEOUT_MS
): Promise<string> => {
  if (!isValidRpcUrl(rpcUrl)) {
    throw new Error('Invalid HTTP/HTTPS RPC URL')
  }
  const controller = new AbortController()
  const timerId: ReturnType<typeof setTimeout> = setTimeout(
    () => controller.abort(),
    timeoutMs
  )
  try {
    const response: Response = await fetch(rpcUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new Error(`RPC HTTP ${response.status}: ${response.statusText}`)
    }
    const payload: JsonRpcResponse = (await response.json()) as JsonRpcResponse
    if (payload.error) {
      throw new Error(payload.error.message || 'JSON-RPC error')
    }
    if (typeof payload.result !== 'string') {
      throw new Error(`Invalid ${method} response from RPC`)
    }
    return payload.result
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`RPC timed out after ${timeoutMs}ms`)
    }
    throw err instanceof Error ? err : new Error('RPC request failed')
  } finally {
    clearTimeout(timerId)
  }
}

export const formatDecimalAmount = (
  raw: bigint,
  decimals: number = 18
): string => {
  const full: string =
    decimals === 18 ? formatEther(raw) : formatUnits(raw, decimals)
  const [whole, fraction = ''] = full.split('.')
  if (!fraction) {
    return `${whole}.0000`
  }
  const trimmed: string = fraction.slice(0, 6).replace(/0+$/, '')
  return `${whole}.${trimmed.padEnd(4, '0')}`
}

export const testChainConnectivity = async (
  rpcUrl: string,
  timeoutMs: number = DEFAULT_RPC_TIMEOUT_MS
): Promise<ChainConnectivityResult> => {
  const start: number = performance.now()
  try {
    const [chainIdHex, blockHex] = await Promise.all([
      rpcCall(rpcUrl, 'eth_chainId', [], timeoutMs),
      rpcCall(rpcUrl, 'eth_blockNumber', [], timeoutMs),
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

export const fetchNativeBalance = async (params: {
  address: string
  chain: string
  rpcUrl?: string
  symbol?: string
  timeoutMs?: number
}): Promise<FetchBalanceResult> => {
  const cleanAddress: string = params.address.trim()
  if (!isPublicEvmAddress(cleanAddress)) {
    throw new Error(
      'Security Violation: Only a 42-character public EVM address may be sent to an RPC.'
    )
  }
  const chainMeta: ChainConfig = resolveChainConfig(params.chain)
  const targetRpcUrl: string = (
    params.rpcUrl?.trim() || chainMeta.defaultRpcUrl
  ).trim()
  const hexResult: string = await rpcCall(
    targetRpcUrl,
    'eth_getBalance',
    [cleanAddress, 'latest'],
    params.timeoutMs
  )
  const wei: bigint = BigInt(hexResult)
  return {
    rawWei: wei.toString(10),
    formatted: formatDecimalAmount(wei, 18),
    symbol: params.symbol || chainMeta.symbol,
    rpcUrl: targetRpcUrl,
    fetchedAt: new Date().toISOString(),
  }
}

export const fetchErc20TokenMetadata = async (params: {
  contractAddress: string
  chain: string
  rpcUrl: string
}): Promise<Omit<Erc20TokenConfig, 'id'>> => {
  const cleanContract: string = params.contractAddress.trim()
  if (!isPublicEvmAddress(cleanContract)) {
    throw new Error('Invalid ERC-20 contract address')
  }
  const symbolData: string = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'symbol',
  })
  const decimalsData: string = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'decimals',
  })
  const [symbolHex, decimalsHex] = await Promise.all([
    rpcCall(params.rpcUrl, 'eth_call', [
      { to: cleanContract, data: symbolData },
      'latest',
    ]),
    rpcCall(params.rpcUrl, 'eth_call', [
      { to: cleanContract, data: decimalsData },
      'latest',
    ]),
  ])
  const symbol: string = decodeFunctionResult({
    abi: erc20Abi,
    functionName: 'symbol',
    data: symbolHex as `0x${string}`,
  })
  const decimals: number = Number(
    decodeFunctionResult({
      abi: erc20Abi,
      functionName: 'decimals',
      data: decimalsHex as `0x${string}`,
    })
  )
  return {
    chain: params.chain,
    contractAddress: cleanContract,
    symbol,
    decimals,
  }
}

export const fetchErc20Balance = async (params: {
  walletAddress: string
  token: Erc20TokenConfig
  rpcUrl: string
}): Promise<string> => {
  if (
    !isPublicEvmAddress(params.walletAddress) ||
    !isPublicEvmAddress(params.token.contractAddress)
  ) {
    throw new Error('Invalid public address for ERC-20 balanceOf')
  }
  const callData: string = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [params.walletAddress.trim() as `0x${string}`],
  })
  const resultHex: string = await rpcCall(params.rpcUrl, 'eth_call', [
    { to: params.token.contractAddress.trim(), data: callData },
    'latest',
  ])
  const rawBalance: bigint = decodeFunctionResult({
    abi: erc20Abi,
    functionName: 'balanceOf',
    data: resultHex as `0x${string}`,
  })
  return formatDecimalAmount(rawBalance, params.token.decimals)
}

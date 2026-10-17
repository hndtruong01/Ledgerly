// lib/rpc.ts — Public EVM address balance fetching with timeout and strict address-only guard

import { formatEther } from 'viem'
import type {
  ChainMetadata,
  ChainRpcMap,
  FetchBalanceResult,
  SupportedChain,
} from '@/types/wallet'

export const DEFAULT_RPC_TIMEOUT_MS = 8000

export const CHAIN_REGISTRY: Record<SupportedChain, ChainMetadata> = {
  ethereum: {
    id: 'ethereum',
    name: 'Ethereum',
    symbol: 'ETH',
    defaultRpcUrl: 'https://eth.llamarpc.com',
  },
  arbitrum: {
    id: 'arbitrum',
    name: 'Arbitrum One',
    symbol: 'ETH',
    defaultRpcUrl: 'https://arb1.arbitrum.io/rpc',
  },
  optimism: {
    id: 'optimism',
    name: 'OP Mainnet',
    symbol: 'ETH',
    defaultRpcUrl: 'https://mainnet.optimism.io',
  },
  base: {
    id: 'base',
    name: 'Base',
    symbol: 'ETH',
    defaultRpcUrl: 'https://mainnet.base.org',
  },
  polygon: {
    id: 'polygon',
    name: 'Polygon POS',
    symbol: 'POL',
    defaultRpcUrl: 'https://polygon-rpc.com',
  },
}

export const SUPPORTED_CHAINS: ChainMetadata[] = Object.values(CHAIN_REGISTRY)

export const getDefaultRpcUrls = (): ChainRpcMap => ({
  ethereum: CHAIN_REGISTRY.ethereum.defaultRpcUrl,
  arbitrum: CHAIN_REGISTRY.arbitrum.defaultRpcUrl,
  optimism: CHAIN_REGISTRY.optimism.defaultRpcUrl,
  base: CHAIN_REGISTRY.base.defaultRpcUrl,
  polygon: CHAIN_REGISTRY.polygon.defaultRpcUrl,
})

// Strict security guard: only standard 20-byte (42-char hex) public EVM addresses may be sent to an RPC
export const isPublicEvmAddress = (value: string): boolean => {
  const trimmed: string = value.trim()
  if (trimmed.includes(' ')) {
    return false
  }
  return /^0x[a-fA-F0-9]{40}$/.test(trimmed)
}

export const isValidRpcUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

interface JsonRpcBalanceResponse {
  jsonrpc?: string
  id?: number
  result?: string
  error?: {
    code?: number
    message?: string
  }
}

export const formatNativeBalance = (weiHexOrDec: bigint): string => {
  const fullEther: string = formatEther(weiHexOrDec)
  const [whole, fraction = ''] = fullEther.split('.')
  if (!fraction) {
    return `${whole}.0000`
  }
  const trimmedFraction: string = fraction.slice(0, 6).replace(/0+$/, '')
  return `${whole}.${trimmedFraction.padEnd(4, '0')}`
}

export const fetchNativeBalance = async (params: {
  address: string
  chain: SupportedChain
  rpcUrl?: string
  timeoutMs?: number
}): Promise<FetchBalanceResult> => {
  const cleanAddress: string = params.address.trim()

  if (!isPublicEvmAddress(cleanAddress)) {
    throw new Error(
      'Security Violation: Only a valid 42-character public EVM address may be sent to an RPC.'
    )
  }

  const chainMeta: ChainMetadata =
    CHAIN_REGISTRY[params.chain] ?? CHAIN_REGISTRY.ethereum
  const targetRpcUrl: string = (
    params.rpcUrl?.trim() || chainMeta.defaultRpcUrl
  ).trim()

  if (!isValidRpcUrl(targetRpcUrl)) {
    throw new Error(`Invalid RPC URL configured for ${chainMeta.name}`)
  }

  const timeoutMs: number = params.timeoutMs ?? DEFAULT_RPC_TIMEOUT_MS
  const controller = new AbortController()
  const timerId: ReturnType<typeof setTimeout> = setTimeout(() => {
    controller.abort()
  }, timeoutMs)

  try {
    const response: Response = await fetch(targetRpcUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getBalance',
        params: [cleanAddress, 'latest'],
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`RPC HTTP ${response.status}: ${response.statusText}`)
    }

    const payload: JsonRpcBalanceResponse =
      (await response.json()) as JsonRpcBalanceResponse

    if (payload.error) {
      throw new Error(
        payload.error.message || `RPC error (${payload.error.code ?? 'unknown'})`
      )
    }

    if (typeof payload.result !== 'string' || !payload.result.startsWith('0x')) {
      throw new Error('Malformed eth_getBalance result from RPC endpoint')
    }

    const weiBigInt: bigint = BigInt(payload.result)
    const rawWei: string = weiBigInt.toString(10)
    const formatted: string = formatNativeBalance(weiBigInt)

    return {
      rawWei,
      formatted,
      symbol: chainMeta.symbol,
      rpcUrl: targetRpcUrl,
      fetchedAt: new Date().toISOString(),
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`RPC request timed out after ${timeoutMs}ms`)
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`RPC request timed out after ${timeoutMs}ms`)
    }
    if (err instanceof Error) {
      throw new Error(err.message)
    }
    throw new Error('Failed to fetch native balance from RPC')
  } finally {
    clearTimeout(timerId)
  }
}

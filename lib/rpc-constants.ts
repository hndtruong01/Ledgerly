// lib/rpc-constants.ts — Multi-chain registry, default RPC URLs, and stored list merging
import type { ChainConfig, ChainRpcMap } from '@/types/wallet'

export const DEFAULT_RPC_TIMEOUT_MS = 8000

export const DEFAULT_CHAIN_RPC_URLS: Record<string, string[]> = {
  ethereum: [
    'https://ethereum-rpc.publicnode.com',
    'https://eth.drpc.org',
  ],
  bnb: [
    'https://bsc-dataseed.binance.org',
    'https://bsc-dataseed1.defibit.io',
    'https://binance.llamarpc.com',
  ],
  polygon: [
    'https://polygon-rpc.com',
    'https://polygon-bor-rpc.publicnode.com',
    'https://polygon.llamarpc.com',
  ],
  arbitrum: [
    'https://arb1.arbitrum.io/rpc',
    'https://arbitrum-one-rpc.publicnode.com',
    'https://arbitrum.llamarpc.com',
  ],
  base: [
    'https://mainnet.base.org',
    'https://base-rpc.publicnode.com',
    'https://base.llamarpc.com',
  ],
}

export const CHAIN_REGISTRY: Record<string, ChainConfig> = {
  ethereum: { id: 'ethereum', name: 'Ethereum', chainId: 1, symbol: 'ETH', defaultRpcUrl: DEFAULT_CHAIN_RPC_URLS.ethereum[0] },
  bnb: { id: 'bnb', name: 'BNB Chain', chainId: 56, symbol: 'BNB', defaultRpcUrl: DEFAULT_CHAIN_RPC_URLS.bnb[0] },
  polygon: { id: 'polygon', name: 'Polygon', chainId: 137, symbol: 'POL', defaultRpcUrl: DEFAULT_CHAIN_RPC_URLS.polygon[0] },
  arbitrum: { id: 'arbitrum', name: 'Arbitrum', chainId: 42161, symbol: 'ETH', defaultRpcUrl: DEFAULT_CHAIN_RPC_URLS.arbitrum[0] },
  base: { id: 'base', name: 'Base', chainId: 8453, symbol: 'ETH', defaultRpcUrl: DEFAULT_CHAIN_RPC_URLS.base[0] },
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
  ethereum: DEFAULT_CHAIN_RPC_URLS.ethereum.join('\n'),
  bnb: DEFAULT_CHAIN_RPC_URLS.bnb.join('\n'),
  polygon: DEFAULT_CHAIN_RPC_URLS.polygon.join('\n'),
  arbitrum: DEFAULT_CHAIN_RPC_URLS.arbitrum.join('\n'),
  base: DEFAULT_CHAIN_RPC_URLS.base.join('\n'),
})

export const isValidRpcUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

const REJECTED_ETH_ENDPOINTS = new Set([
  'https://rpc.flashbots.net',
  'https://eth.merkle.io',
  'https://endpoints.omniatech.io/v1/eth/mainnet/public',
  'https://cloudflare-eth.com',
  'https://eth.llamarpc.com',
  'https://rpc.ankr.com/eth',
])

export const mergeRpcUrlsWithDefaults = (
  chainKey: string,
  storedUrlsRaw?: string | string[]
): string[] => {
  const defaults = DEFAULT_CHAIN_RPC_URLS[chainKey] ?? [
    resolveChainConfig(chainKey).defaultRpcUrl,
  ]
  if (!storedUrlsRaw) return [...defaults]
  const parsed = Array.isArray(storedUrlsRaw)
    ? storedUrlsRaw
    : storedUrlsRaw.split(/[\n,]+/)

  const cleanList = parsed
    .map((u) => u.trim())
    .filter((u) => isValidRpcUrl(u) && !REJECTED_ETH_ENDPOINTS.has(u.replace(/\/+$/, '')))

  const seen = new Set(cleanList.map((u) => u.replace(/\/+$/, '').toLowerCase()))
  const merged = [...cleanList]
  for (const def of defaults) {
    const norm = def.replace(/\/+$/, '').toLowerCase()
    if (!seen.has(norm)) {
      seen.add(norm)
      merged.push(def)
    }
  }
  return merged.length > 0 ? merged : [...defaults]
}

export const mergeAllStoredRpcMapWithDefaults = (
  storedMap?: Partial<ChainRpcMap>
): ChainRpcMap => {
  const result: ChainRpcMap = getDefaultRpcUrls()
  const allKeys = new Set([
    ...Object.keys(DEFAULT_CHAIN_RPC_URLS),
    ...Object.keys(storedMap ?? {}),
  ])
  for (const key of allKeys) {
    const stored = storedMap?.[key]
    result[key] = mergeRpcUrlsWithDefaults(key, stored).join('\n')
  }
  return result
}

export const getChainRpcUrls = (
  chainKey: string,
  userRpcMap?: ChainRpcMap
): string[] => {
  return mergeRpcUrlsWithDefaults(chainKey, userRpcMap?.[chainKey])
}

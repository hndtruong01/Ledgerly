// lib/rpc-constants.ts — Registry-backed RPC URL lists, default RPC map, and custom URL merging

import {
  getChainRegistryEntry,
  getEvmRegistryChains,
  normalizeChainSlug,
  SEEDED_EVM_RPC_URLS,
  UNIFIED_CHAIN_REGISTRY,
} from '@/lib/chains/registry'
import type { ChainConfig, ChainRpcMap } from '@/types/wallet'

export const DEFAULT_RPC_TIMEOUT_MS = 8000

export const DEFAULT_CHAIN_RPC_URLS: Record<string, string[]> = {
  ...SEEDED_EVM_RPC_URLS,
  bitcoin: [...UNIFIED_CHAIN_REGISTRY.bitcoin.rpcUrls],
  solana: [...UNIFIED_CHAIN_REGISTRY.solana.rpcUrls],
  tron: [...UNIFIED_CHAIN_REGISTRY.tron.rpcUrls],
}

export const CHAIN_REGISTRY: Record<string, ChainConfig> = Object.fromEntries(
  Object.values(UNIFIED_CHAIN_REGISTRY)
    .filter((entry) => entry.family === 'evm')
    .map((entry) => [
      entry.id,
      {
        id: entry.id,
        name: entry.name,
        family: entry.family,
        chainId: entry.chainId,
        symbol: entry.symbol,
        decimals: entry.decimals,
        defaultRpcUrl: entry.defaultRpcUrl,
        rpcUrls: entry.rpcUrls,
        explorerUrl: entry.explorerUrl,
        color: entry.color,
      },
    ])
)

export const SUPPORTED_CHAINS: ChainConfig[] = Object.values(CHAIN_REGISTRY)

export const getAllChains = (customChains: ChainConfig[] = []): ChainConfig[] =>
  getEvmRegistryChains(customChains)

export const resolveChainConfig = (
  chainIdKey: string,
  customChains: ChainConfig[] = []
): ChainConfig => getChainRegistryEntry(chainIdKey, customChains)

export const getDefaultRpcUrls = (): ChainRpcMap =>
  Object.fromEntries(
    Object.entries(SEEDED_EVM_RPC_URLS).map(([slug, urls]) => [slug, urls.join('\n')])
  )

export const isValidRpcUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

const REJECTED_RPC_ENDPOINTS = new Set([
  'https://rpc.flashbots.net',
  'https://eth.merkle.io',
  'https://endpoints.omniatech.io/v1/eth/mainnet/public',
  'https://cloudflare-eth.com',
  'https://eth.llamarpc.com',
  'https://rpc.ankr.com/eth',
  'https://polygon-rpc.com',
])

export const mergeRpcUrlsWithDefaults = (
  chainKey: string,
  storedUrlsRaw?: string | string[],
  customChains: ChainConfig[] = []
): string[] => {
  const slug = normalizeChainSlug(chainKey)
  const defaults = DEFAULT_CHAIN_RPC_URLS[slug] ?? [
    resolveChainConfig(slug, customChains).defaultRpcUrl,
  ]
  if (!storedUrlsRaw) return [...defaults]
  const parsed = Array.isArray(storedUrlsRaw)
    ? storedUrlsRaw
    : storedUrlsRaw.split(/[\n,]+/)

  const cleanList = parsed
    .map((u) => u.trim())
    .filter((u) => isValidRpcUrl(u) && !REJECTED_RPC_ENDPOINTS.has(u.replace(/\/+$/, '')))

  const seen = new Set(cleanList.map((u) => u.replace(/\/+$/, '').toLowerCase()))
  const merged = [...cleanList]
  for (const def of defaults) {
    if (!def) continue
    const norm = def.replace(/\/+$/, '').toLowerCase()
    if (!seen.has(norm)) {
      seen.add(norm)
      merged.push(def)
    }
  }
  return merged.length > 0 ? merged : [...defaults]
}

export const mergeAllStoredRpcMapWithDefaults = (
  storedMap?: Partial<ChainRpcMap>,
  customChains: ChainConfig[] = []
): ChainRpcMap => {
  const result: ChainRpcMap = getDefaultRpcUrls()
  const allKeys = new Set([
    ...Object.keys(SEEDED_EVM_RPC_URLS),
    ...Object.keys(storedMap ?? {}),
  ])
  for (const rawKey of allKeys) {
    const slug = normalizeChainSlug(rawKey)
    const stored = storedMap?.[slug] ?? storedMap?.[rawKey]
    result[slug] = mergeRpcUrlsWithDefaults(slug, stored, customChains).join('\n')
  }
  return result
}

export const getChainRpcUrls = (
  chainKey: string,
  userRpcMap?: ChainRpcMap,
  customChains: ChainConfig[] = []
): string[] => {
  const slug = normalizeChainSlug(chainKey)
  return mergeRpcUrlsWithDefaults(slug, userRpcMap?.[slug] ?? userRpcMap?.[chainKey], customChains)
}

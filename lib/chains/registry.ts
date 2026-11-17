// lib/chains/registry.ts — Canonical multi-chain registry with EVM, UTXO, ed25519, Tron, Cosmos, and XRP chains
import {
  type ChainExplorerLinks,
  type ChainRegistryEntry,
  isValidEvmAddress,
  SEEDED_CHAIN_ENTRIES,
} from '@/lib/chains/registry-data'
import { isValidBitcoinAddress } from '@/lib/btc'
import { isValidUtxoAddress } from '@/lib/chains/utxo'
import { isValidSolanaAddress } from '@/lib/chains/solana'
import { isValidTronAddress } from '@/lib/chains/tron'
import { isValidEd25519Address } from '@/lib/chains/ed25519-family'
import { isValidCosmosAddress, isValidXrpAddress } from '@/lib/chains/cosmos-xrp'
import type { ChainConfig, ChainFamily } from '@/types/wallet'

export type { ChainExplorerLinks, ChainRegistryEntry }
export { isValidEvmAddress }

export const UNIFIED_CHAIN_REGISTRY: Record<string, ChainRegistryEntry> = SEEDED_CHAIN_ENTRIES

const LEGACY_CHAIN_SLUG_ALIASES: Record<string, string> = {
  eth: 'ethereum', evm: 'ethereum', mainnet: 'ethereum', '1': 'ethereum',
  bsc: 'bnb', binance: 'bnb', 'bnb-chain': 'bnb', '56': 'bnb',
  matic: 'polygon', 'polygon-pos': 'polygon', '137': 'polygon', pol: 'polygon',
  arb: 'arbitrum', 'arbitrum-one': 'arbitrum', '42161': 'arbitrum',
  '8453': 'base', op: 'optimism', '10': 'optimism',
  avax: 'avalanche', 'avalanche-c': 'avalanche', '43114': 'avalanche',
  btc: 'bitcoin', ltc: 'litecoin', doge: 'dogecoin', bch: 'bitcoincash',
  sol: 'solana', trx: 'tron', xlm: 'stellar', atom: 'cosmos', ripple: 'xrp',
}

const CHAIN_BADGE_SHORT_LABELS: Record<string, string> = {
  ethereum: 'ETH',
  bnb: 'BNB',
  polygon: 'POL',
  arbitrum: 'ARB',
  base: 'BASE',
  optimism: 'OP',
  avalanche: 'AVAX',
  monad: 'MON',
  gnosis: 'GNO',
  celo: 'CELO',
  linea: 'LINEA',
  scroll: 'SCROLL',
  zksync: 'ZKS',
  blast: 'BLAST',
  berachain: 'BERA',
  sonic: 'S',
  unichain: 'UNI',
  worldchain: 'WLD',
  mantle: 'MNT',
}

const CANONICAL_CHAIN_ORDER: string[] = Object.keys(SEEDED_CHAIN_ENTRIES)

export const normalizeChainSlug = (
  rawChain?: string,
  family?: ChainFamily,
  address?: string
): string => {
  if (family === 'bitcoin' && !rawChain) return 'bitcoin'
  if (family === 'solana') return 'solana'
  if (family === 'tron') return 'tron'
  if (family === 'cosmos') return 'cosmos'
  if (family === 'xrp') return 'xrp'

  const clean = (rawChain ?? '').trim().toLowerCase()
  if (UNIFIED_CHAIN_REGISTRY[clean]) return clean
  if (LEGACY_CHAIN_SLUG_ALIASES[clean]) return LEGACY_CHAIN_SLUG_ALIASES[clean]

  if (address) {
    if (isValidEvmAddress(address)) return 'ethereum'
    if (isValidBitcoinAddress(address)) return 'bitcoin'
    if (isValidUtxoAddress('litecoin', address)) return 'litecoin'
    if (isValidUtxoAddress('dogecoin', address)) return 'dogecoin'
    if (isValidUtxoAddress('bitcoincash', address)) return 'bitcoincash'
    if (isValidTronAddress(address)) return 'tron'
    if (isValidSolanaAddress(address)) return 'solana'
    if (isValidEd25519Address('near', address)) return 'near'
    if (isValidEd25519Address('stellar', address)) return 'stellar'
    if (isValidEd25519Address('aptos', address)) return 'aptos'
    if (isValidEd25519Address('sui', address)) return 'sui'
    if (isValidEd25519Address('ton', address)) return 'ton'
    if (isValidCosmosAddress(address)) return 'cosmos'
    if (isValidXrpAddress(address)) return 'xrp'
  }
  return clean || 'ethereum'
}

export const normalizeChainId = normalizeChainSlug

export const sortAndDedupeChainSlugs = (rawChains: Iterable<string | undefined | null>): string[] => {
  const unique = new Set<string>()
  for (const raw of rawChains) {
    if (!raw || !raw.trim()) continue
    const normalized = normalizeChainSlug(raw)
    if (normalized) unique.add(normalized)
  }
  return Array.from(unique).sort((a, b) => {
    const idxA = CANONICAL_CHAIN_ORDER.indexOf(a)
    const idxB = CANONICAL_CHAIN_ORDER.indexOf(b)
    if (idxA !== -1 && idxB !== -1) return idxA - idxB
    if (idxA !== -1) return -1
    if (idxB !== -1) return 1
    return a.localeCompare(b)
  })
}

export const toCustomRegistryEntry = (c: ChainConfig): ChainRegistryEntry => {
  const explorerUrl = (c.explorerUrl ?? 'https://etherscan.io').trim()
  const urls = c.rpcUrls?.length ? c.rpcUrls : [c.defaultRpcUrl]
  const base = explorerUrl.replace(/\/+$/, '')
  return {
    id: c.id,
    family: c.family ?? 'evm',
    chainId: c.chainId,
    name: c.name,
    symbol: c.symbol || 'ETH',
    decimals: c.decimals ?? 18,
    rpcUrls: urls,
    defaultRpcUrl: c.defaultRpcUrl || urls[0] || '',
    explorerUrl,
    explorer: {
      baseUrl: base,
      address: (a: string) => `${base}/address/${encodeURIComponent(a.trim())}`,
      tx: (h: string) => `${base}/tx/${encodeURIComponent(h.trim())}`,
      block: (b: number | string) => `${base}/block/${encodeURIComponent(String(b))}`,
    },
    validateAddress: isValidEvmAddress,
    color: c.color ?? '#10B981',
    isCustom: true,
    capabilities: {
      feed: (c.family ?? 'evm') === 'evm',
      history: false,
      lookup: true,
    },
  }
}

export const getEvmRegistryChains = (customChains: ChainConfig[] = []): ChainRegistryEntry[] => [
  ...Object.values(UNIFIED_CHAIN_REGISTRY).filter((c) => c.family === 'evm'),
  ...customChains.map(toCustomRegistryEntry),
]

export const getAllRegistryChains = (customChains: ChainConfig[] = []): ChainRegistryEntry[] => [
  ...Object.values(UNIFIED_CHAIN_REGISTRY),
  ...customChains.map(toCustomRegistryEntry),
]

export const getActivityCapableChains = (customChains: ChainConfig[] = []): ChainRegistryEntry[] =>
  getAllRegistryChains(customChains).filter(
    (c) => c.capabilities.feed || c.capabilities.history || c.capabilities.lookup
  )

export const getChainRegistryEntry = (
  chainSlug: string,
  customChains: ChainConfig[] = []
): ChainRegistryEntry => {
  const slug = normalizeChainSlug(chainSlug)
  if (UNIFIED_CHAIN_REGISTRY[slug]) return UNIFIED_CHAIN_REGISTRY[slug]
  const foundCustom = customChains.find((c) => c.id.toLowerCase() === slug)
  if (foundCustom) return toCustomRegistryEntry(foundCustom)
  return UNIFIED_CHAIN_REGISTRY.ethereum
}

export const getChainBadgeLabel = (
  chainSlug: string,
  customChains: ChainConfig[] = []
): string => {
  const slug = normalizeChainSlug(chainSlug)
  if (CHAIN_BADGE_SHORT_LABELS[slug]) return CHAIN_BADGE_SHORT_LABELS[slug]
  const entry = getChainRegistryEntry(slug, customChains)
  return entry.symbol
}

export const EVM_REGISTRY_CHAINS = getEvmRegistryChains()

export const SEEDED_EVM_RPC_URLS: Record<string, string[]> = Object.fromEntries(
  Object.values(UNIFIED_CHAIN_REGISTRY)
    .filter((entry) => entry.family === 'evm')
    .map((entry) => [entry.id, [...entry.rpcUrls]])
)

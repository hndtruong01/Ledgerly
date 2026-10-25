// lib/chains/registry.ts — Canonical multi-chain registry for EVM (7 seeded chains), Bitcoin, Solana, and Tron with verified RPCs, explorers, and validators

import { isAddress } from 'viem'
import { BITCOIN_ESPLORA_ENDPOINTS } from '@/lib/btc-esplora'
import { isValidBitcoinAddress } from '@/lib/btc'
import { DEFAULT_SOLANA_RPC_URLS, isValidSolanaAddress } from '@/lib/chains/solana'
import { DEFAULT_TRON_RPC_URLS, isValidTronAddress } from '@/lib/chains/tron'
import type { ChainConfig, ChainFamily } from '@/types/wallet'

export interface ChainExplorerLinks {
  baseUrl: string
  address: (address: string) => string
  tx: (hash: string) => string
  block: (blockNumberOrHash: number | string) => string
}

export interface ChainRegistryEntry extends ChainConfig {
  id: string
  family: ChainFamily
  chainId: number
  name: string
  symbol: string
  decimals: number
  rpcUrls: string[]
  defaultRpcUrl: string
  explorerUrl: string
  explorer: ChainExplorerLinks
  validateAddress: (address: string) => boolean
  color: string
  isCustom?: boolean
}

const makeExplorer = (
  baseUrl: string,
  paths?: { address?: string; tx?: string; block?: string }
): ChainExplorerLinks => {
  const base = baseUrl.replace(/\/+$/, '')
  const addrSeg = paths?.address ?? 'address'
  const txSeg = paths?.tx ?? 'tx'
  const blkSeg = paths?.block ?? 'block'
  return {
    baseUrl: base,
    address: (a: string) => `${base}/${addrSeg}/${encodeURIComponent(a.trim())}`,
    tx: (h: string) => `${base}/${txSeg}/${encodeURIComponent(h.trim())}`,
    block: (b: number | string) => `${base}/${blkSeg}/${encodeURIComponent(String(b))}`,
  }
}

export const isValidEvmAddress = (address: string): boolean =>
  isAddress(address.trim(), { strict: false })

export const SEEDED_EVM_RPC_URLS: Record<string, string[]> = {
  ethereum: [
    'https://ethereum-rpc.publicnode.com',
    'https://eth.drpc.org',
    'https://1rpc.io/eth',
    'https://rpc.mevblocker.io',
  ],
  bnb: [
    'https://bsc-rpc.publicnode.com',
    'https://bsc.drpc.org',
    'https://bsc-dataseed.binance.org',
    'https://1rpc.io/bnb',
  ],
  polygon: [
    'https://polygon-bor-rpc.publicnode.com',
    'https://polygon.drpc.org',
    'https://1rpc.io/matic',
  ],
  arbitrum: [
    'https://arbitrum-one-rpc.publicnode.com',
    'https://arbitrum.drpc.org',
    'https://arb1.arbitrum.io/rpc',
    'https://1rpc.io/arb',
  ],
  base: [
    'https://base-rpc.publicnode.com',
    'https://base.drpc.org',
    'https://mainnet.base.org',
    'https://1rpc.io/base',
  ],
  optimism: [
    'https://optimism-rpc.publicnode.com',
    'https://optimism.drpc.org',
    'https://mainnet.optimism.io',
    'https://1rpc.io/op',
  ],
  avalanche: [
    'https://avalanche-c-chain-rpc.publicnode.com',
    'https://avalanche.drpc.org',
    'https://api.avax.network/ext/bc/C/rpc',
    'https://1rpc.io/avax/c',
  ],
}

export const UNIFIED_CHAIN_REGISTRY: Record<string, ChainRegistryEntry> = {
  ethereum: {
    id: 'ethereum',
    family: 'evm',
    chainId: 1,
    name: 'Ethereum',
    symbol: 'ETH',
    decimals: 18,
    rpcUrls: SEEDED_EVM_RPC_URLS.ethereum,
    defaultRpcUrl: SEEDED_EVM_RPC_URLS.ethereum[0],
    explorerUrl: 'https://etherscan.io',
    explorer: makeExplorer('https://etherscan.io'),
    validateAddress: isValidEvmAddress,
    color: '#627EEA',
  },
  bnb: {
    id: 'bnb',
    family: 'evm',
    chainId: 56,
    name: 'BNB Chain',
    symbol: 'BNB',
    decimals: 18,
    rpcUrls: SEEDED_EVM_RPC_URLS.bnb,
    defaultRpcUrl: SEEDED_EVM_RPC_URLS.bnb[0],
    explorerUrl: 'https://bscscan.com',
    explorer: makeExplorer('https://bscscan.com'),
    validateAddress: isValidEvmAddress,
    color: '#F3BA2F',
  },
  polygon: {
    id: 'polygon',
    family: 'evm',
    chainId: 137,
    name: 'Polygon',
    symbol: 'POL',
    decimals: 18,
    rpcUrls: SEEDED_EVM_RPC_URLS.polygon,
    defaultRpcUrl: SEEDED_EVM_RPC_URLS.polygon[0],
    explorerUrl: 'https://polygonscan.com',
    explorer: makeExplorer('https://polygonscan.com'),
    validateAddress: isValidEvmAddress,
    color: '#8247E5',
  },
  arbitrum: {
    id: 'arbitrum',
    family: 'evm',
    chainId: 42161,
    name: 'Arbitrum One',
    symbol: 'ETH',
    decimals: 18,
    rpcUrls: SEEDED_EVM_RPC_URLS.arbitrum,
    defaultRpcUrl: SEEDED_EVM_RPC_URLS.arbitrum[0],
    explorerUrl: 'https://arbiscan.io',
    explorer: makeExplorer('https://arbiscan.io'),
    validateAddress: isValidEvmAddress,
    color: '#28A0F0',
  },
  base: {
    id: 'base',
    family: 'evm',
    chainId: 8453,
    name: 'Base',
    symbol: 'ETH',
    decimals: 18,
    rpcUrls: SEEDED_EVM_RPC_URLS.base,
    defaultRpcUrl: SEEDED_EVM_RPC_URLS.base[0],
    explorerUrl: 'https://basescan.org',
    explorer: makeExplorer('https://basescan.org'),
    validateAddress: isValidEvmAddress,
    color: '#0052FF',
  },
  optimism: {
    id: 'optimism',
    family: 'evm',
    chainId: 10,
    name: 'Optimism',
    symbol: 'ETH',
    decimals: 18,
    rpcUrls: SEEDED_EVM_RPC_URLS.optimism,
    defaultRpcUrl: SEEDED_EVM_RPC_URLS.optimism[0],
    explorerUrl: 'https://optimistic.etherscan.io',
    explorer: makeExplorer('https://optimistic.etherscan.io'),
    validateAddress: isValidEvmAddress,
    color: '#FF0420',
  },
  avalanche: {
    id: 'avalanche',
    family: 'evm',
    chainId: 43114,
    name: 'Avalanche C-Chain',
    symbol: 'AVAX',
    decimals: 18,
    rpcUrls: SEEDED_EVM_RPC_URLS.avalanche,
    defaultRpcUrl: SEEDED_EVM_RPC_URLS.avalanche[0],
    explorerUrl: 'https://snowtrace.io',
    explorer: makeExplorer('https://snowtrace.io'),
    validateAddress: isValidEvmAddress,
    color: '#E84142',
  },
  bitcoin: {
    id: 'bitcoin',
    family: 'bitcoin',
    chainId: 0,
    name: 'Bitcoin',
    symbol: 'BTC',
    decimals: 8,
    rpcUrls: [...BITCOIN_ESPLORA_ENDPOINTS],
    defaultRpcUrl: BITCOIN_ESPLORA_ENDPOINTS[0],
    explorerUrl: 'https://mempool.space',
    explorer: makeExplorer('https://mempool.space'),
    validateAddress: isValidBitcoinAddress,
    color: '#F7931A',
  },
  solana: {
    id: 'solana',
    family: 'solana',
    chainId: 501,
    name: 'Solana',
    symbol: 'SOL',
    decimals: 9,
    rpcUrls: [...DEFAULT_SOLANA_RPC_URLS],
    defaultRpcUrl: DEFAULT_SOLANA_RPC_URLS[0],
    explorerUrl: 'https://solscan.io',
    explorer: makeExplorer('https://solscan.io', { address: 'account', tx: 'tx', block: 'block' }),
    validateAddress: isValidSolanaAddress,
    color: '#14F195',
  },
  tron: {
    id: 'tron',
    family: 'tron',
    chainId: 195,
    name: 'Tron',
    symbol: 'TRX',
    decimals: 6,
    rpcUrls: [...DEFAULT_TRON_RPC_URLS],
    defaultRpcUrl: DEFAULT_TRON_RPC_URLS[0],
    explorerUrl: 'https://tronscan.org',
    explorer: makeExplorer('https://tronscan.org/#', { address: 'address', tx: 'transaction', block: 'block' }),
    validateAddress: isValidTronAddress,
    color: '#FF0013',
  },
}

const LEGACY_CHAIN_SLUG_ALIASES: Record<string, string> = {
  eth: 'ethereum',
  mainnet: 'ethereum',
  '1': 'ethereum',
  bsc: 'bnb',
  binance: 'bnb',
  'bnb-chain': 'bnb',
  '56': 'bnb',
  matic: 'polygon',
  'polygon-pos': 'polygon',
  '137': 'polygon',
  arb: 'arbitrum',
  'arbitrum-one': 'arbitrum',
  '42161': 'arbitrum',
  '8453': 'base',
  op: 'optimism',
  '10': 'optimism',
  avax: 'avalanche',
  'avalanche-c': 'avalanche',
  '43114': 'avalanche',
  btc: 'bitcoin',
  sol: 'solana',
  trx: 'tron',
}

export const normalizeChainSlug = (
  rawChain?: string,
  family?: ChainFamily,
  address?: string
): string => {
  if (family === 'bitcoin') return 'bitcoin'
  if (family === 'solana') return 'solana'
  if (family === 'tron') return 'tron'
  const clean = (rawChain ?? '').trim().toLowerCase()
  if (UNIFIED_CHAIN_REGISTRY[clean]) return clean
  if (LEGACY_CHAIN_SLUG_ALIASES[clean]) return LEGACY_CHAIN_SLUG_ALIASES[clean]
  if (address) {
    if (isValidBitcoinAddress(address)) return 'bitcoin'
    if (isValidTronAddress(address)) return 'tron'
    if (isValidSolanaAddress(address)) return 'solana'
  }
  return clean || 'ethereum'
}

export const normalizeChainId = normalizeChainSlug

export const toCustomRegistryEntry = (c: ChainConfig): ChainRegistryEntry => {
  const explorerUrl = (c.explorerUrl ?? 'https://etherscan.io').trim()
  const urls = c.rpcUrls?.length ? c.rpcUrls : [c.defaultRpcUrl]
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
    explorer: makeExplorer(explorerUrl),
    validateAddress: isValidEvmAddress,
    color: c.color ?? '#10B981',
    isCustom: true,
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

export const EVM_REGISTRY_CHAINS = getEvmRegistryChains()

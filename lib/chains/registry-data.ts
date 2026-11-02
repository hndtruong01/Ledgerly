// lib/chains/registry-data.ts — Seeded chain configurations, explorers, address validators, and capabilities
import { isAddress } from 'viem'
import { isValidBitcoinAddress } from '@/lib/btc'
import { isValidUtxoAddress } from '@/lib/chains/utxo'
import { isValidSolanaAddress } from '@/lib/chains/solana'
import { isValidTronAddress } from '@/lib/chains/tron'
import { isValidEd25519Address } from '@/lib/chains/ed25519-family'
import { isValidCosmosAddress, isValidXrpAddress } from '@/lib/chains/cosmos-xrp'
import type { ChainConfig, ChainFamily } from '@/types/wallet'

export interface ChainCapabilities {
  feed: boolean
  history: boolean
  lookup: boolean
}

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
  capabilities: ChainCapabilities
}

export const makeExplorer = (
  baseUrl: string,
  paths?: { address?: string; tx?: string; block?: string }
): ChainExplorerLinks => {
  const base = baseUrl.replace(/\/+$/, '')
  const aSeg = paths?.address ?? 'address'
  const tSeg = paths?.tx ?? 'tx'
  const bSeg = paths?.block ?? 'block'
  return {
    baseUrl: base,
    address: (a: string) => `${base}/${aSeg}/${encodeURIComponent(a.trim())}`,
    tx: (h: string) => `${base}/${tSeg}/${encodeURIComponent(h.trim())}`,
    block: (b: number | string) => `${base}/${bSeg}/${encodeURIComponent(String(b))}`,
  }
}

export const isValidEvmAddress = (a: string): boolean => isAddress(a.trim(), { strict: false })

export const SEEDED_CHAIN_ENTRIES: Record<string, ChainRegistryEntry> = {
  ethereum: { id: 'ethereum', family: 'evm', chainId: 1, name: 'Ethereum', symbol: 'ETH', decimals: 18, rpcUrls: ['https://ethereum-rpc.publicnode.com'], defaultRpcUrl: 'https://ethereum-rpc.publicnode.com', explorerUrl: 'https://etherscan.io', explorer: makeExplorer('https://etherscan.io'), validateAddress: isValidEvmAddress, color: '#627EEA', capabilities: { feed: true, history: true, lookup: true } },
  bnb: { id: 'bnb', family: 'evm', chainId: 56, name: 'BNB Chain', symbol: 'BNB', decimals: 18, rpcUrls: ['https://bsc-rpc.publicnode.com'], defaultRpcUrl: 'https://bsc-rpc.publicnode.com', explorerUrl: 'https://bscscan.com', explorer: makeExplorer('https://bscscan.com'), validateAddress: isValidEvmAddress, color: '#F3BA2F', capabilities: { feed: true, history: false, lookup: true } },
  polygon: { id: 'polygon', family: 'evm', chainId: 137, name: 'Polygon', symbol: 'POL', decimals: 18, rpcUrls: ['https://polygon-bor-rpc.publicnode.com'], defaultRpcUrl: 'https://polygon-bor-rpc.publicnode.com', explorerUrl: 'https://polygonscan.com', explorer: makeExplorer('https://polygonscan.com'), validateAddress: isValidEvmAddress, color: '#8247E5', capabilities: { feed: true, history: true, lookup: true } },
  arbitrum: { id: 'arbitrum', family: 'evm', chainId: 42161, name: 'Arbitrum', symbol: 'ETH', decimals: 18, rpcUrls: ['https://arbitrum-one-rpc.publicnode.com'], defaultRpcUrl: 'https://arbitrum-one-rpc.publicnode.com', explorerUrl: 'https://arbiscan.io', explorer: makeExplorer('https://arbiscan.io'), validateAddress: isValidEvmAddress, color: '#28A0F0', capabilities: { feed: true, history: true, lookup: true } },
  base: { id: 'base', family: 'evm', chainId: 8453, name: 'Base', symbol: 'ETH', decimals: 18, rpcUrls: ['https://base-rpc.publicnode.com'], defaultRpcUrl: 'https://base-rpc.publicnode.com', explorerUrl: 'https://basescan.org', explorer: makeExplorer('https://basescan.org'), validateAddress: isValidEvmAddress, color: '#0052FF', capabilities: { feed: true, history: false, lookup: true } },
  optimism: { id: 'optimism', family: 'evm', chainId: 10, name: 'Optimism', symbol: 'ETH', decimals: 18, rpcUrls: ['https://optimism-rpc.publicnode.com'], defaultRpcUrl: 'https://optimism-rpc.publicnode.com', explorerUrl: 'https://optimistic.etherscan.io', explorer: makeExplorer('https://optimistic.etherscan.io'), validateAddress: isValidEvmAddress, color: '#FF0420', capabilities: { feed: true, history: true, lookup: true } },
  avalanche: { id: 'avalanche', family: 'evm', chainId: 43114, name: 'Avalanche', symbol: 'AVAX', decimals: 18, rpcUrls: ['https://avalanche-c-chain-rpc.publicnode.com'], defaultRpcUrl: 'https://avalanche-c-chain-rpc.publicnode.com', explorerUrl: 'https://snowtrace.io', explorer: makeExplorer('https://snowtrace.io'), validateAddress: isValidEvmAddress, color: '#E84142', capabilities: { feed: true, history: true, lookup: true } },
  bitcoin: { id: 'bitcoin', family: 'bitcoin', chainId: 0, name: 'Bitcoin', symbol: 'BTC', decimals: 8, rpcUrls: ['https://mempool.space/api'], defaultRpcUrl: 'https://mempool.space/api', explorerUrl: 'https://mempool.space', explorer: makeExplorer('https://mempool.space'), validateAddress: isValidBitcoinAddress, color: '#F7931A', capabilities: { feed: true, history: true, lookup: true } },
  litecoin: { id: 'litecoin', family: 'bitcoin', chainId: 2, name: 'Litecoin', symbol: 'LTC', decimals: 8, rpcUrls: ['https://litecoinspace.org/api'], defaultRpcUrl: 'https://litecoinspace.org/api', explorerUrl: 'https://litecoinspace.org', explorer: makeExplorer('https://litecoinspace.org'), validateAddress: (a) => isValidUtxoAddress('litecoin', a), color: '#345D9D', capabilities: { feed: false, history: false, lookup: false } },
  dogecoin: { id: 'dogecoin', family: 'bitcoin', chainId: 3, name: 'Dogecoin', symbol: 'DOGE', decimals: 8, rpcUrls: ['https://dogechain.info/api/v1'], defaultRpcUrl: 'https://dogechain.info/api/v1', explorerUrl: 'https://dogechain.info', explorer: makeExplorer('https://dogechain.info'), validateAddress: (a) => isValidUtxoAddress('dogecoin', a), color: '#C2A633', capabilities: { feed: false, history: false, lookup: false } },
  bitcoincash: { id: 'bitcoincash', family: 'bitcoin', chainId: 145, name: 'Bitcoin Cash', symbol: 'BCH', decimals: 8, rpcUrls: ['https://api.haskoin.com/bch'], defaultRpcUrl: 'https://api.haskoin.com/bch', explorerUrl: 'https://blockchair.com/bitcoin-cash', explorer: makeExplorer('https://blockchair.com/bitcoin-cash'), validateAddress: (a) => isValidUtxoAddress('bitcoincash', a), color: '#8DC351', capabilities: { feed: false, history: false, lookup: false } },
  solana: { id: 'solana', family: 'solana', chainId: 501, name: 'Solana', symbol: 'SOL', decimals: 9, rpcUrls: ['https://api.mainnet-beta.solana.com'], defaultRpcUrl: 'https://api.mainnet-beta.solana.com', explorerUrl: 'https://solscan.io', explorer: makeExplorer('https://solscan.io', { address: 'account', tx: 'tx', block: 'block' }), validateAddress: isValidSolanaAddress, color: '#14F195', capabilities: { feed: false, history: false, lookup: false } },
  near: { id: 'near', family: 'ed25519', chainId: 397, name: 'NEAR Protocol', symbol: 'NEAR', decimals: 24, rpcUrls: ['https://rpc.mainnet.near.org'], defaultRpcUrl: 'https://rpc.mainnet.near.org', explorerUrl: 'https://nearblocks.io', explorer: makeExplorer('https://nearblocks.io'), validateAddress: (a) => isValidEd25519Address('near', a), color: '#000000', capabilities: { feed: false, history: false, lookup: false } },
  aptos: { id: 'aptos', family: 'ed25519', chainId: 637, name: 'Aptos', symbol: 'APT', decimals: 8, rpcUrls: ['https://fullnode.mainnet.aptoslabs.com'], defaultRpcUrl: 'https://fullnode.mainnet.aptoslabs.com', explorerUrl: 'https://explorer.aptoslabs.com', explorer: makeExplorer('https://explorer.aptoslabs.com', { address: 'account', tx: 'txn', block: 'block' }), validateAddress: (a) => isValidEd25519Address('aptos', a), color: '#2ED8A7', capabilities: { feed: false, history: false, lookup: false } },
  sui: { id: 'sui', family: 'ed25519', chainId: 784, name: 'Sui', symbol: 'SUI', decimals: 9, rpcUrls: ['https://fullnode.mainnet.sui.io'], defaultRpcUrl: 'https://fullnode.mainnet.sui.io', explorerUrl: 'https://suiscan.xyz', explorer: makeExplorer('https://suiscan.xyz/mainnet'), validateAddress: (a) => isValidEd25519Address('sui', a), color: '#4DA2FF', capabilities: { feed: false, history: false, lookup: false } },
  ton: { id: 'ton', family: 'ed25519', chainId: 607, name: 'The Open Network', symbol: 'TON', decimals: 9, rpcUrls: ['https://toncenter.com/api/v2'], defaultRpcUrl: 'https://toncenter.com/api/v2', explorerUrl: 'https://tonviewer.com', explorer: makeExplorer('https://tonviewer.com'), validateAddress: (a) => isValidEd25519Address('ton', a), color: '#0098EA', capabilities: { feed: false, history: false, lookup: false } },
  stellar: { id: 'stellar', family: 'ed25519', chainId: 148, name: 'Stellar', symbol: 'XLM', decimals: 7, rpcUrls: ['https://horizon.stellar.org'], defaultRpcUrl: 'https://horizon.stellar.org', explorerUrl: 'https://stellar.expert/explorer/public', explorer: makeExplorer('https://stellar.expert/explorer/public', { address: 'account', tx: 'tx', block: 'ledger' }), validateAddress: (a) => isValidEd25519Address('stellar', a), color: '#08B5E5', capabilities: { feed: false, history: false, lookup: false } },
  tron: { id: 'tron', family: 'tron', chainId: 195, name: 'Tron', symbol: 'TRX', decimals: 6, rpcUrls: ['https://api.trongrid.io'], defaultRpcUrl: 'https://api.trongrid.io', explorerUrl: 'https://tronscan.org', explorer: makeExplorer('https://tronscan.org/#', { address: 'address', tx: 'transaction', block: 'block' }), validateAddress: isValidTronAddress, color: '#FF0013', capabilities: { feed: false, history: false, lookup: false } },
  cosmos: { id: 'cosmos', family: 'cosmos', chainId: 118, name: 'Cosmos Hub', symbol: 'ATOM', decimals: 6, rpcUrls: ['https://rest.cosmos.directory/cosmoshub'], defaultRpcUrl: 'https://rest.cosmos.directory/cosmoshub', explorerUrl: 'https://www.mintscan.io/cosmos', explorer: makeExplorer('https://www.mintscan.io/cosmos'), validateAddress: isValidCosmosAddress, color: '#2E3148', capabilities: { feed: false, history: false, lookup: false } },
  xrp: { id: 'xrp', family: 'xrp', chainId: 144, name: 'XRP Ledger', symbol: 'XRP', decimals: 6, rpcUrls: ['https://s1.ripple.com:51234'], defaultRpcUrl: 'https://s1.ripple.com:51234', explorerUrl: 'https://xrpscan.com', explorer: makeExplorer('https://xrpscan.com', { address: 'account', tx: 'tx', block: 'ledger' }), validateAddress: isValidXrpAddress, color: '#23292F', capabilities: { feed: false, history: false, lookup: false } },
}

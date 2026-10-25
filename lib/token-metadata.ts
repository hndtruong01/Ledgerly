// lib/token-metadata.ts — Hardcoded USDT/USDC metadata, permanent localStorage token metadata cache, and Multicall3 ABI

import type { Erc20TokenConfig } from '@/types/wallet'

export const MULTICALL3_ADDRESS = '0xcA11bde05977b3631167028862bE2a173976CA11' as const
export const TOKEN_METADATA_STORAGE_KEY = 'ledgerly.token_meta.v1'

export const MULTICALL3_AGGREGATE3_ABI = [
  {
    inputs: [
      {
        components: [
          { name: 'target', type: 'address' },
          { name: 'allowFailure', type: 'bool' },
          { name: 'callData', type: 'bytes' },
        ],
        name: 'calls',
        type: 'tuple[]',
      },
    ],
    name: 'aggregate3',
    outputs: [
      {
        components: [
          { name: 'success', type: 'bool' },
          { name: 'returnData', type: 'bytes' },
        ],
        name: 'returnData',
        type: 'tuple[]',
      },
    ],
    stateMutability: 'payable',
    type: 'function',
  },
] as const

export interface CachedTokenMeta {
  chain: string
  contractAddress: string
  symbol: string
  decimals: number
  name?: string
}

export const HARDCODED_CHAIN_TOKENS: Record<string, Erc20TokenConfig[]> = {
  ethereum: [
    { id: 'tok_usdt_ethereum', chain: 'ethereum', contractAddress: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT', decimals: 6, name: 'Tether USD' },
    { id: 'tok_usdc_ethereum', chain: 'ethereum', contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', decimals: 6, name: 'USD Coin' },
  ],
  bnb: [
    { id: 'tok_usdt_bnb', chain: 'bnb', contractAddress: '0x55d398326f99059fF775485246999027B3197955', symbol: 'USDT', decimals: 18, name: 'Tether USD (BSC)' },
    { id: 'tok_usdc_bnb', chain: 'bnb', contractAddress: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', symbol: 'USDC', decimals: 18, name: 'USD Coin (BSC)' },
  ],
  polygon: [
    { id: 'tok_usdt_polygon', chain: 'polygon', contractAddress: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', symbol: 'USDT', decimals: 6, name: 'Tether USD (PoS)' },
    { id: 'tok_usdc_polygon', chain: 'polygon', contractAddress: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', symbol: 'USDC', decimals: 6, name: 'USD Coin' },
  ],
  arbitrum: [
    { id: 'tok_usdt_arbitrum', chain: 'arbitrum', contractAddress: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', symbol: 'USDT', decimals: 6, name: 'Tether USD' },
    { id: 'tok_usdc_arbitrum', chain: 'arbitrum', contractAddress: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', symbol: 'USDC', decimals: 6, name: 'USD Coin' },
  ],
  base: [
    { id: 'tok_usdt_base', chain: 'base', contractAddress: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2', symbol: 'USDT', decimals: 6, name: 'Tether USD' },
    { id: 'tok_usdc_base', chain: 'base', contractAddress: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', symbol: 'USDC', decimals: 6, name: 'USD Coin' },
  ],
}

const memoryTokenMetaCache = new Map<string, CachedTokenMeta>()
let hydratedFromStorage = false

const makeMetaKey = (chain: string, contractAddress: string): string =>
  `${chain.trim().toLowerCase()}:${contractAddress.trim().toLowerCase()}`

for (const [chainKey, list] of Object.entries(HARDCODED_CHAIN_TOKENS)) {
  for (const tok of list) {
    memoryTokenMetaCache.set(makeMetaKey(chainKey, tok.contractAddress), {
      chain: chainKey,
      contractAddress: tok.contractAddress,
      symbol: tok.symbol,
      decimals: tok.decimals,
      name: tok.name,
    })
  }
}

const ensureHydrated = (): void => {
  if (hydratedFromStorage || typeof window === 'undefined') return
  hydratedFromStorage = true
  try {
    const raw = window.localStorage.getItem(TOKEN_METADATA_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, CachedTokenMeta>
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v.symbol === 'string' && typeof v.decimals === 'number') {
          memoryTokenMetaCache.set(k.toLowerCase(), v)
        }
      }
    }
  } catch {
    // Ignore storage read failures
  }
}

const persistMetaMapToStorage = (): void => {
  if (typeof window === 'undefined') return
  try {
    const obj: Record<string, CachedTokenMeta> = {}
    for (const [k, v] of memoryTokenMetaCache.entries()) obj[k] = v
    window.localStorage.setItem(TOKEN_METADATA_STORAGE_KEY, JSON.stringify(obj))
  } catch {
    // Ignore quota/storage failures
  }
}

export const getCachedTokenMetadata = (chain: string, contractAddress: string): CachedTokenMeta | null => {
  ensureHydrated()
  return memoryTokenMetaCache.get(makeMetaKey(chain, contractAddress)) ?? null
}

export const setCachedTokenMetadata = (meta: CachedTokenMeta): void => {
  ensureHydrated()
  const key = makeMetaKey(meta.chain, meta.contractAddress)
  memoryTokenMetaCache.set(key, {
    chain: meta.chain.trim().toLowerCase(),
    contractAddress: meta.contractAddress.trim(),
    symbol: meta.symbol.trim(),
    decimals: meta.decimals,
    ...(meta.name ? { name: meta.name } : {}),
  })
  persistMetaMapToStorage()
}

export const getEffectiveChainTokens = (chain: string, configuredTokens: Erc20TokenConfig[]): Erc20TokenConfig[] => {
  ensureHydrated()
  const cleanChain = chain.trim().toLowerCase()
  const hardcoded = HARDCODED_CHAIN_TOKENS[cleanChain] ?? []
  const byAddr = new Map<string, Erc20TokenConfig>()

  for (const h of hardcoded) {
    byAddr.set(h.contractAddress.toLowerCase(), h)
  }
  for (const t of configuredTokens) {
    if (t.chain.trim().toLowerCase() !== cleanChain) continue
    const addrKey = t.contractAddress.trim().toLowerCase()
    const cached = getCachedTokenMetadata(cleanChain, t.contractAddress)
    byAddr.set(addrKey, {
      ...t,
      symbol: cached?.symbol ?? t.symbol,
      decimals: cached?.decimals ?? t.decimals,
    })
  }
  return Array.from(byAddr.values())
}

export const fetchErc20TokenMetadata = async (params: {
  contractAddress: string
  chain: string
  rpcUrl: string
}): Promise<Erc20TokenConfig> => {
  const cleanAddr = params.contractAddress.trim()
  const rpcUrl = params.rpcUrl.trim()
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([
      { jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: cleanAddr, data: '0x95d89b41' }, 'latest'] },
      { jsonrpc: '2.0', id: 2, method: 'eth_call', params: [{ to: cleanAddr, data: '0x313ce567' }, 'latest'] },
    ]),
  })
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`)
  const items = await res.json()
  const symItem = Array.isArray(items) ? items.find((x: { id: number }) => x.id === 1) : null
  const decItem = Array.isArray(items) ? items.find((x: { id: number }) => x.id === 2) : null
  let symbol = 'TOKEN'
  if (symItem?.result) {
    const raw = symItem.result.replace(/^0x/, '')
    if (raw.length >= 128) {
      const len = parseInt(raw.slice(64, 128), 16)
      const hexStr = raw.slice(128, 128 + len * 2)
      symbol = Buffer.from(hexStr, 'hex').toString('utf8').replace(/\0/g, '').trim() || 'TOKEN'
    } else if (raw.length > 0) {
      symbol = Buffer.from(raw, 'hex').toString('utf8').replace(/\0/g, '').trim() || 'TOKEN'
    }
  }
  let decimals = 18
  if (decItem?.result) {
    try { decimals = Number(BigInt(decItem.result)) || 18 } catch {}
  }
  return {
    id: `tok_${symbol.toLowerCase()}_${params.chain}`,
    chain: params.chain,
    contractAddress: cleanAddr,
    symbol,
    decimals,
  }
}

// lib/explorer-proxy.ts — Etherscan V2 chain coverage, validation, 3 req/s rate queue, 60s cache, and RPC-only fallback

import { EVM_REGISTRY_CHAINS, getChainRegistryEntry, normalizeChainId } from '@/lib/chains/registry'
import {
  executeHardenedRpcCall,
  fetchNativeBalance,
  formatDecimalAmount,
  isPublicEvmAddress,
} from '@/lib/rpc'

export type AllowedExplorerAction = 'balancemulti' | 'txlist' | 'txlistinternal' | 'tokentx' | 'coverage'

export type ExplorerErrorCode =
  | 'INVALID_ACTION'
  | 'INVALID_CHAIN'
  | 'INVALID_ADDRESS'
  | 'TOO_MANY_ADDRESSES'
  | 'RATE_LIMITED'
  | 'UPSTREAM_ERROR'
  | 'RPC_FALLBACK_ERROR'

export interface ExplorerChainCoverageItem {
  id: string
  name: string
  chainId: number
  v2Supported: boolean
  freeTierSupported: boolean
  mode: 'Etherscan V2' | 'RPC-only'
  note: string
}

export interface ValidatedExplorerQuery {
  action: AllowedExplorerAction
  chainKey: string
  chainId: number
  addresses: string[]
  page: number
  offset: number
  sort: 'asc' | 'desc'
}

export interface ExplorerTransactionItem {
  hash: string
  blockNumber: string
  timeStamp: string
  from: string
  to: string
  value: string
  formattedValue: string
  isError: string
  gasUsed?: string
  gasPrice?: string
  input?: string
  methodId?: string
  functionName?: string
  tokenSymbol?: string
  tokenDecimal?: string
  contractAddress?: string
}

export interface ExplorerProxyResponse {
  ok: boolean
  action?: AllowedExplorerAction
  chainKey?: string
  chainId?: number
  source?: 'etherscan-v2' | 'rpc-fallback' | 'rpc-only'
  coveredByKey?: boolean
  coverageMode?: 'Etherscan V2' | 'RPC-only'
  coverageNote?: string
  supportedChains?: ExplorerChainCoverageItem[]
  cached?: boolean
  errorCode?: ExplorerErrorCode
  message?: string
  result?: unknown
}

export const ETHERSCAN_V2_FREE_TIER_CHAIN_IDS = new Set<number>([1, 137, 42161, 10, 43114])
export const ETHERSCAN_V2_PAID_TIER_CHAIN_IDS = new Set<number>([56, 8453])

const ALLOWED_ACTIONS = new Set<AllowedExplorerAction>(['balancemulti', 'txlist', 'txlistinternal', 'tokentx', 'coverage'])
const MAX_BALANCEMULTI_ADDRESSES = 20
const MIN_CALL_SPACING_MS = Math.ceil(1000 / 3)
const EXPLORER_CACHE_TTL_MS = 60_000
const ERC20_TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

const KNOWN_TOKEN_MAP: Record<string, { symbol: string; decimals: number }> = {
  '0xdac17f958d2ee523a2206206994597c13d831ec7': { symbol: 'USDT', decimals: 6 },
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': { symbol: 'USDC', decimals: 6 },
}

const explorerCache = new Map<string, { expiresAt: number; payload: ExplorerProxyResponse }>()
const rateQueue: Array<{ run: () => Promise<unknown>; resolve: (v: unknown) => void; reject: (e: unknown) => void }> = []
let isQueueDraining = false
let lastUpstreamCallMs = 0

export const getExplorerChainCoverage = (chainIdOrSlug: string | number, hasApiKey = true): ExplorerChainCoverageItem => {
  const entry =
    typeof chainIdOrSlug === 'number'
      ? EVM_REGISTRY_CHAINS.find((c) => c.chainId === chainIdOrSlug) ?? getChainRegistryEntry('ethereum')
      : getChainRegistryEntry(normalizeChainId(chainIdOrSlug))
  const cid = entry.chainId ?? 0
  if (entry.family !== 'evm' || cid <= 0) {
    return { id: entry.id, name: entry.name, chainId: cid, v2Supported: false, freeTierSupported: false, mode: 'RPC-only', note: 'Non-EVM chain (RPC-only)' }
  }
  if (ETHERSCAN_V2_FREE_TIER_CHAIN_IDS.has(cid)) {
    return {
      id: entry.id,
      name: entry.name,
      chainId: cid,
      v2Supported: true,
      freeTierSupported: true,
      mode: hasApiKey ? 'Etherscan V2' : 'RPC-only',
      note: hasApiKey ? `Covered by Etherscan V2 (chainid=${cid})` : `No ETHERSCAN_API_KEY configured; using RPC-only fallback`,
    }
  }
  if (ETHERSCAN_V2_PAID_TIER_CHAIN_IDS.has(cid)) {
    return {
      id: entry.id,
      name: entry.name,
      chainId: cid,
      v2Supported: true,
      freeTierSupported: false,
      mode: 'RPC-only',
      note: `Etherscan V2 requires paid API plan for ${entry.name} (chainid=${cid}); operating in RPC-only mode`,
    }
  }
  return {
    id: entry.id,
    name: entry.name,
    chainId: cid,
    v2Supported: false,
    freeTierSupported: false,
    mode: 'RPC-only',
    note: `Custom EVM chain (chainid=${cid}) not covered by Etherscan V2; operating in RPC-only mode`,
  }
}

export const listAllExplorerChainCoverage = (hasApiKey = true): ExplorerChainCoverageItem[] =>
  EVM_REGISTRY_CHAINS.map((c) => getExplorerChainCoverage(c.id, hasApiKey))

export const enqueueExplorerCall = <T>(run: () => Promise<T>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    rateQueue.push({ run: run as () => Promise<unknown>, resolve: resolve as (v: unknown) => void, reject })
    void drainExplorerQueue()
  })

const drainExplorerQueue = async (): Promise<void> => {
  if (isQueueDraining) return
  isQueueDraining = true
  try {
    while (rateQueue.length > 0) {
      const waitMs = Math.max(0, MIN_CALL_SPACING_MS - (Date.now() - lastUpstreamCallMs))
      if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs))
      const next = rateQueue.shift()
      if (!next) break
      lastUpstreamCallMs = Date.now()
      try { next.resolve(await next.run()) } catch (err: unknown) { next.reject(err) }
    }
  } finally { isQueueDraining = false }
}

export const resolveExplorerChain = (chainParam: string | null, chainIdParam: string | null): { chainKey: string; chainId: number } | null => {
  if (chainParam) {
    const clean = normalizeChainId(chainParam)
    const entry = getChainRegistryEntry(clean)
    if (entry.family === 'evm' && entry.chainId) return { chainKey: entry.id, chainId: entry.chainId }
    const byNum = EVM_REGISTRY_CHAINS.find((c) => String(c.chainId) === chainParam.trim())
    if (byNum && byNum.chainId) return { chainKey: byNum.id, chainId: byNum.chainId }
  }
  if (chainIdParam) {
    const num = Number(chainIdParam.trim())
    if (Number.isInteger(num) && num > 0) {
      const found = EVM_REGISTRY_CHAINS.find((c) => c.chainId === num)
      return { chainKey: found?.id ?? `evm-${num}`, chainId: num }
    }
  }
  return null
}

export const validateExplorerParams = (searchParams: URLSearchParams): { ok: true; data: ValidatedExplorerQuery } | { ok: false; status: number; errorCode: ExplorerErrorCode; message: string } => {
  const actionRaw = (searchParams.get('action') ?? '').trim() as AllowedExplorerAction
  if (!ALLOWED_ACTIONS.has(actionRaw)) {
    return { ok: false, status: 400, errorCode: 'INVALID_ACTION', message: 'Allowlisted actions only: balancemulti, txlist, txlistinternal, tokentx, coverage' }
  }
  if (actionRaw === 'coverage') {
    const chainInfo = resolveExplorerChain(searchParams.get('chain') ?? 'ethereum', searchParams.get('chainid')) ?? { chainKey: 'ethereum', chainId: 1 }
    return { ok: true, data: { action: 'coverage', chainKey: chainInfo.chainKey, chainId: chainInfo.chainId, addresses: [], page: 1, offset: 50, sort: 'desc' } }
  }
  const chainInfo = resolveExplorerChain(searchParams.get('chain'), searchParams.get('chainid'))
  if (!chainInfo) {
    return { ok: false, status: 400, errorCode: 'INVALID_CHAIN', message: 'Invalid or unsupported EVM chain / chainid' }
  }
  const addressRaw = (searchParams.get('address') ?? '').trim()
  if (!addressRaw) {
    return { ok: false, status: 400, errorCode: 'INVALID_ADDRESS', message: 'Missing address parameter' }
  }
  const addresses = addressRaw.split(',').map((a) => a.trim()).filter(Boolean)
  if (actionRaw === 'balancemulti' && addresses.length > MAX_BALANCEMULTI_ADDRESSES) {
    return { ok: false, status: 400, errorCode: 'TOO_MANY_ADDRESSES', message: `Max ${MAX_BALANCEMULTI_ADDRESSES} addresses allowed for balancemulti` }
  }
  if (actionRaw !== 'balancemulti' && addresses.length !== 1) {
    return { ok: false, status: 400, errorCode: 'INVALID_ADDRESS', message: `${actionRaw} requires a single EVM address` }
  }
  if (addresses.length === 0 || addresses.some((a) => !isPublicEvmAddress(a))) {
    return { ok: false, status: 400, errorCode: 'INVALID_ADDRESS', message: 'One or more addresses failed 0x40-hex validation' }
  }
  const page = Math.max(1, Math.min(100, Number(searchParams.get('page') ?? '1') || 1))
  const offset = Math.max(1, Math.min(200, Number(searchParams.get('offset') ?? '50') || 50))
  const sort: 'asc' | 'desc' = (searchParams.get('sort') ?? 'desc').trim().toLowerCase() === 'asc' ? 'asc' : 'desc'

  return { ok: true, data: { action: actionRaw, chainKey: chainInfo.chainKey, chainId: chainInfo.chainId, addresses, page, offset, sort } }
}

export const getCachedExplorerResult = (key: string): ExplorerProxyResponse | null => {
  const hit = explorerCache.get(key)
  if (!hit) return null
  if (Date.now() > hit.expiresAt) { explorerCache.delete(key); return null }
  return { ...hit.payload, cached: true }
}

export const setCachedExplorerResult = (key: string, payload: ExplorerProxyResponse): void => {
  explorerCache.set(key, { expiresAt: Date.now() + EXPLORER_CACHE_TTL_MS, payload })
}

export const executeRpcFallbackForAction = async (q: ValidatedExplorerQuery): Promise<unknown> => {
  if (q.action === 'balancemulti') {
    return Promise.all(
      q.addresses.map(async (account) => {
        const res = await fetchNativeBalance({ address: account, chain: q.chainKey })
        return { account, balance: res.rawWei, formatted: res.formatted, blockNumber: res.blockNumber ?? null, endpoint: res.endpointUsed ?? res.rpcUrl }
      })
    )
  }
  if (q.action === 'txlistinternal') return []
  const targetAddr = q.addresses[0].toLowerCase()
  const paddedTopic = `0x000000000000000000000000${targetAddr.slice(2)}`
  const blockCall = await executeHardenedRpcCall({ chain: q.chainKey, method: 'eth_blockNumber', rpcParams: [] })
  const latestBlock = Number(BigInt(blockCall.resultHex))
  const fromBlockHex = `0x${Math.max(0, latestBlock - 1000).toString(16)}`
  const rpcUrl = blockCall.endpointUsed

  const fetchLogsByTopic = async (topics: Array<string | null>): Promise<Array<{ transactionHash: string; blockNumber: string; address: string; data: string; topics: string[] }>> => {
    const res = await fetch(rpcUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getLogs', params: [{ fromBlock: fromBlockHex, toBlock: 'latest', topics }] }),
    })
    const json = (await res.json()) as { result?: Array<{ transactionHash: string; blockNumber: string; address: string; data: string; topics: string[] }> }
    return Array.isArray(json.result) ? json.result : []
  }

  const [sentLogs, recvLogs] = await Promise.all([
    fetchLogsByTopic([ERC20_TRANSFER_TOPIC, paddedTopic]).catch(() => []),
    fetchLogsByTopic([ERC20_TRANSFER_TOPIC, null, paddedTopic]).catch(() => []),
  ])
  const merged = [...sentLogs, ...recvLogs].slice(0, q.offset)
  const nowSec = Math.floor(Date.now() / 1000)

  return merged.map((log): ExplorerTransactionItem => {
    const blockNum = Number(BigInt(log.blockNumber || '0x0'))
    const approxTime = String(Math.max(0, nowSec - Math.max(0, latestBlock - blockNum) * 12))
    const from = log.topics[1] ? `0x${log.topics[1].slice(26)}` : targetAddr
    const to = log.topics[2] ? `0x${log.topics[2].slice(26)}` : targetAddr
    const rawVal = log.data && log.data !== '0x' ? BigInt(log.data) : BigInt(0)
    const tokMeta = KNOWN_TOKEN_MAP[log.address.toLowerCase()] ?? { symbol: 'ERC20', decimals: 18 }
    return {
      hash: log.transactionHash, blockNumber: String(blockNum), timeStamp: approxTime, from, to,
      value: rawVal.toString(10), formattedValue: formatDecimalAmount(rawVal, tokMeta.decimals), isError: '0',
      tokenSymbol: tokMeta.symbol, tokenDecimal: String(tokMeta.decimals), contractAddress: log.address,
    }
  })
}

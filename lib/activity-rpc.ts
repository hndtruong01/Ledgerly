// lib/activity-rpc.ts — Hardened RPC helpers for Activity Address Lookup (eth_getCode, txlist/tokentx) and Network Feed (latest 10 blocks & largest transfers)

import type { ExplorerProxyResponse, ExplorerTransactionItem } from '@/lib/explorer-proxy'
import {
  checkEndpointsCooldown, DEFAULT_RPC_TIMEOUT_MS, enqueueBalanceRequest, executeHardenedRpcCall,
  fetchErc20BalanceDetails, fetchNativeBalance, formatDecimalAmount, getChainRpcUrls,
  isEndpointCoolingDown, isPublicEvmAddress, isRateLimitError, recordEndpoint429, recordEndpointSuccess, resolveChainConfig,
} from '@/lib/rpc'
import type { ChainRpcMap, Erc20TokenConfig, PersistedBalanceSnapshot } from '@/types/wallet'

export interface AddressLookupReport {
  address: string; chain: string; symbol: string; nativeFormatted: string; usdtFormatted: string; usdcFormatted: string
  isContract: boolean; bytecodeBytes: number; txNonce: number; firstTxTime: string | null; lastTxTime: string | null
  endpointUsed: string; blockNumber: number | null; explorerSource: 'etherscan-v2' | 'rpc-fallback'
  transactions: ExplorerTransactionItem[]; tokenTransfers: ExplorerTransactionItem[]; balanceSnapshot: PersistedBalanceSnapshot
}

export interface NetworkBlockSummary {
  number: number; hash: string; timestampSec: number; txCount: number; gasUsedM: string; baseFeeGwei: string
}

export interface LargestBlockTransfer {
  hash: string; from: string; to: string; valueFormatted: string; symbol: string; gasPriceGwei: string
}

export interface NetworkFeedSnapshot {
  chain: string; symbol: string; endpointUsed: string; fetchedAt: string; newestBlockNumber: number
  blocks: NetworkBlockSummary[]; largestTransfers: LargestBlockTransfer[]
}

interface RawRpcTransaction {
  hash?: string; from?: string; to?: string | null; value?: string; gasPrice?: string
}

interface RawRpcBlock {
  number?: string; hash?: string; timestamp?: string; gasUsed?: string; baseFeePerGas?: string
  transactions?: Array<string | RawRpcTransaction>
}

const rpcJsonCall = async <T>(rpcUrl: string, method: string, params: unknown[], timeoutMs = DEFAULT_RPC_TIMEOUT_MS): Promise<T> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(rpcUrl.trim(), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: controller.signal,
    })
    if (res.status === 429) throw new Error(`RPC HTTP 429 (${rpcUrl})`)
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}`)
    const json = (await res.json()) as { result?: T; error?: { code?: number; message?: string } }
    if (json.error) throw new Error(json.error.message || 'JSON-RPC error')
    if (json.result === undefined || json.result === null) throw new Error(`Empty ${method} result`)
    return json.result
  } finally { clearTimeout(timer) }
}

export const executeHardenedBlockRpc = async <T>(chain: string, method: string, rpcParams: unknown[], userRpcMap?: ChainRpcMap): Promise<{ data: T; endpointUsed: string }> => {
  const chainMeta = resolveChainConfig(chain)
  const urls = getChainRpcUrls(chain, userRpcMap)
  const cd = checkEndpointsCooldown(urls)
  if (cd.allCoolingDown) throw new Error(`All ${chainMeta.name} RPC endpoints in cooldown (${cd.secondsLeft}s left)`)

  for (const url of urls) {
    if (isEndpointCoolingDown(url)) continue
    try {
      const data = await rpcJsonCall<T>(url, method, rpcParams)
      recordEndpointSuccess(url)
      return { data, endpointUsed: url }
    } catch (err: unknown) {
      if (isRateLimitError(err instanceof Error ? err.message : 'RPC error')) recordEndpoint429(url)
    }
  }
  throw new Error(`All ${chainMeta.name} RPC endpoints failed for ${method}`)
}

const normalizeTxItems = (raw: unknown, decimals = 18): ExplorerTransactionItem[] => {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 25).map((item: Record<string, unknown>): ExplorerTransactionItem => {
    const valStr = String(item.value ?? '0'), dec = Number(item.tokenDecimal ?? decimals) || 18
    let formattedValue = String(item.formattedValue ?? '')
    if (!formattedValue) { try { formattedValue = formatDecimalAmount(BigInt(valStr), dec) } catch { formattedValue = '0.0000' } }
    return {
      hash: String(item.hash ?? ''), blockNumber: String(item.blockNumber ?? '0'), timeStamp: String(item.timeStamp ?? '0'),
      from: String(item.from ?? ''), to: String(item.to ?? ''), value: valStr, formattedValue, isError: String(item.isError ?? '0'),
      ...(item.tokenSymbol ? { tokenSymbol: String(item.tokenSymbol) } : {}), ...(item.contractAddress ? { contractAddress: String(item.contractAddress) } : {}),
    }
  })
}

export const inspectAddressOnChain = async (params: {
  address: string; chain: string; userRpcMap?: ChainRpcMap; tokens: Erc20TokenConfig[]
}): Promise<AddressLookupReport> => {
  const cleanAddr = params.address.trim()
  if (!isPublicEvmAddress(cleanAddr)) throw new Error('Enter a valid 0x40-hex EVM address')
  const chainMeta = resolveChainConfig(params.chain)
  const chainTokens = params.tokens.filter((t) => t.chain.toLowerCase() === params.chain.toLowerCase())
  const usdtTok = chainTokens.find((t) => t.symbol.toUpperCase() === 'USDT'), usdcTok = chainTokens.find((t) => t.symbol.toUpperCase() === 'USDC')

  const [nativeRes, usdtRes, usdcRes, codeRes, nonceRes, txListResp, tokenTxResp, firstTxResp] = await Promise.all([
    enqueueBalanceRequest(() => fetchNativeBalance({ address: cleanAddr, chain: params.chain, userRpcMap: params.userRpcMap, symbol: chainMeta.symbol })),
    usdtTok ? enqueueBalanceRequest(() => fetchErc20BalanceDetails({ walletAddress: cleanAddr, token: usdtTok, userRpcMap: params.userRpcMap })).catch(() => ({ raw: '0', formatted: '0.0000' })) : Promise.resolve({ raw: '0', formatted: '0.0000' }),
    usdcTok ? enqueueBalanceRequest(() => fetchErc20BalanceDetails({ walletAddress: cleanAddr, token: usdcTok, userRpcMap: params.userRpcMap })).catch(() => ({ raw: '0', formatted: '0.0000' })) : Promise.resolve({ raw: '0', formatted: '0.0000' }),
    enqueueBalanceRequest(() => executeHardenedRpcCall({ chain: params.chain, method: 'eth_getCode', rpcParams: [cleanAddr, 'latest'], userRpcMap: params.userRpcMap })),
    enqueueBalanceRequest(() => executeHardenedRpcCall({ chain: params.chain, method: 'eth_getTransactionCount', rpcParams: [cleanAddr, 'latest'], userRpcMap: params.userRpcMap })),
    fetch(`/api/explorer?action=txlist&chain=${encodeURIComponent(params.chain)}&address=${encodeURIComponent(cleanAddr)}&offset=25&sort=desc`).then((r) => r.json() as Promise<ExplorerProxyResponse>).catch(() => ({ ok: false } as ExplorerProxyResponse)),
    fetch(`/api/explorer?action=tokentx&chain=${encodeURIComponent(params.chain)}&address=${encodeURIComponent(cleanAddr)}&offset=25&sort=desc`).then((r) => r.json() as Promise<ExplorerProxyResponse>).catch(() => ({ ok: false } as ExplorerProxyResponse)),
    fetch(`/api/explorer?action=txlist&chain=${encodeURIComponent(params.chain)}&address=${encodeURIComponent(cleanAddr)}&offset=1&sort=asc`).then((r) => r.json() as Promise<ExplorerProxyResponse>).catch(() => ({ ok: false } as ExplorerProxyResponse)),
  ])

  const codeClean = codeRes.resultHex.replace(/^0x/, ''), isContract = codeClean.length > 0 && !/^0+$/.test(codeClean)
  const bytecodeBytes = isContract ? Math.floor(codeClean.length / 2) : 0, txNonce = Number(BigInt(nonceRes.resultHex || '0x0'))
  const transactions = normalizeTxItems(txListResp.result, 18), tokenTransfers = normalizeTxItems(tokenTxResp.result, 6), firstAsc = normalizeTxItems(firstTxResp.result, 18)
  const allTimestamps = [...transactions, ...tokenTransfers, ...firstAsc].map((t) => Number(t.timeStamp) || 0).filter((ts) => ts > 0).sort((a, b) => a - b)
  const firstTxTime = allTimestamps.length > 0 ? new Date(allTimestamps[0] * 1000).toISOString() : null
  const lastTxTime = allTimestamps.length > 0 ? new Date(allTimestamps[allTimestamps.length - 1] * 1000).toISOString() : null
  const isFunded = (parseFloat(nativeRes.formatted) || 0) > 0 || (parseFloat(usdtRes.formatted) || 0) > 0 || (parseFloat(usdcRes.formatted) || 0) > 0

  return {
    address: cleanAddr, chain: params.chain, symbol: chainMeta.symbol,
    nativeFormatted: nativeRes.formatted, usdtFormatted: usdtRes.formatted, usdcFormatted: usdcRes.formatted,
    isContract, bytecodeBytes, txNonce, firstTxTime, lastTxTime,
    endpointUsed: nativeRes.endpointUsed ?? nativeRes.rpcUrl, blockNumber: nativeRes.blockNumber ?? null,
    explorerSource: txListResp.source ?? tokenTxResp.source ?? 'rpc-fallback', transactions, tokenTransfers,
    balanceSnapshot: {
      eth: { raw: nativeRes.rawWei, formatted: nativeRes.formatted }, usdt: { raw: usdtRes.raw, formatted: usdtRes.formatted },
      usdc: { raw: usdcRes.raw, formatted: usdcRes.formatted }, status: isFunded ? 'ok' : 'zero',
      endpoint: nativeRes.endpointUsed ?? nativeRes.rpcUrl, blockNumber: nativeRes.blockNumber ?? null, checkedAt: nativeRes.fetchedAt,
    },
  }
}

export const fetchNetworkFeedSnapshot = async (params: { chain: string; userRpcMap?: ChainRpcMap }): Promise<NetworkFeedSnapshot> => {
  const chainMeta = resolveChainConfig(params.chain)
  const headCall = await enqueueBalanceRequest(() => executeHardenedRpcCall({ chain: params.chain, method: 'eth_blockNumber', rpcParams: [], userRpcMap: params.userRpcMap }))
  const newestNum = Number(BigInt(headCall.resultHex)), blockNumbers = Array.from({ length: 10 }, (_, idx) => Math.max(0, newestNum - idx))

  const [newestFull, ...olderBlocks] = await Promise.all([
    enqueueBalanceRequest(() => executeHardenedBlockRpc<RawRpcBlock>(params.chain, 'eth_getBlockByNumber', [`0x${blockNumbers[0].toString(16)}`, true], params.userRpcMap)),
    ...blockNumbers.slice(1).map((num) => enqueueBalanceRequest(() => executeHardenedBlockRpc<RawRpcBlock>(params.chain, 'eth_getBlockByNumber', [`0x${num.toString(16)}`, false], params.userRpcMap))),
  ])

  const allRawBlocks = [newestFull.data, ...olderBlocks.map((b) => b.data)]
  const blocks: NetworkBlockSummary[] = allRawBlocks.map((b, i) => {
    const num = b.number ? Number(BigInt(b.number)) : blockNumbers[i], ts = b.timestamp ? Number(BigInt(b.timestamp)) : Math.floor(Date.now() / 1000)
    const gasUsed = b.gasUsed ? Number(BigInt(b.gasUsed)) / 1e6 : 0, baseFee = b.baseFeePerGas ? Number(BigInt(b.baseFeePerGas)) / 1e9 : 0
    return { number: num, hash: b.hash ?? '0x', timestampSec: ts, txCount: Array.isArray(b.transactions) ? b.transactions.length : 0, gasUsedM: `${gasUsed.toFixed(2)}M`, baseFeeGwei: baseFee > 0 ? `${baseFee.toFixed(2)} Gwei` : '—' }
  })

  const rawTxs = (Array.isArray(newestFull.data.transactions) ? newestFull.data.transactions : []).filter((tx): tx is RawRpcTransaction => typeof tx === 'object' && tx !== null)
  const sortedTxs = [...rawTxs].sort((a, b) => { const va = BigInt(a.value || '0x0'), vb = BigInt(b.value || '0x0'); return vb > va ? 1 : vb < va ? -1 : 0 }).slice(0, 12)
  const largestTransfers: LargestBlockTransfer[] = sortedTxs.map((tx) => {
    const valWei = BigInt(tx.value || '0x0'), gpGwei = tx.gasPrice ? Number(BigInt(tx.gasPrice)) / 1e9 : 0
    return { hash: tx.hash ?? '0x', from: tx.from ?? '0x', to: tx.to ?? 'Contract Creation', valueFormatted: formatDecimalAmount(valWei, 18), symbol: chainMeta.symbol, gasPriceGwei: gpGwei > 0 ? `${gpGwei.toFixed(1)} Gwei` : '—' }
  })

  return { chain: params.chain, symbol: chainMeta.symbol, endpointUsed: newestFull.endpointUsed, fetchedAt: new Date().toISOString(), newestBlockNumber: newestNum, blocks, largestTransfers }
}

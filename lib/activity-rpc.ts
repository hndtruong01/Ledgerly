// lib/activity-rpc.ts — Hardened RPC helpers for Activity Address Lookup and N-block Transfers Feed backed by ChainRegistry

import { fetchBitcoinNetworkFeedSnapshot, inspectBitcoinAddressOnChain } from '@/lib/btc-activity'
import { isBitcoinChain } from '@/lib/btc-esplora'
import { getChainRegistryEntry } from '@/lib/chains/registry'
import { type ExplorerProxyResponse, type ExplorerTransactionItem, getExplorerChainCoverage } from '@/lib/explorer-proxy'
import {
  checkEndpointsCooldown, DEFAULT_RPC_TIMEOUT_MS, enqueueBalanceRequest, executeHardenedRpcCall,
  fetchMulticall3TokenBalances, fetchNativeBalance, formatDecimalAmount, getChainRpcUrls,
  isEndpointCoolingDown, isPublicEvmAddress, isRateLimitError, recordEndpoint429, recordEndpointSuccess, resolveChainConfig,
} from '@/lib/rpc'
import type { ChainRpcMap, Erc20TokenConfig, PersistedBalanceSnapshot } from '@/types/wallet'

export type ActivityBlockDepth = 1 | 5 | 10 | 25
export const ACTIVITY_BLOCK_DEPTHS: readonly ActivityBlockDepth[] = [1, 5, 10, 25]

export const validateActivityBlockDepth = (value: number): ActivityBlockDepth => {
  if (value === 1 || value === 5 || value === 10 || value === 25) return value
  return 5
}

export type ActivityTransferType = 'eth_transfer' | 'contract_call'

export interface AddressLookupReport {
  address: string; chain: string; symbol: string; nativeFormatted: string; usdtFormatted: string; usdcFormatted: string
  isContract: boolean; bytecodeBytes: number; txNonce: number; firstTxTime: string | null; lastTxTime: string | null
  endpointUsed: string; blockNumber: number | null; explorerSource: 'etherscan-v2' | 'rpc-fallback' | 'rpc-only'
  coverageNote: string
  transactions: ExplorerTransactionItem[]; tokenTransfers: ExplorerTransactionItem[]; balanceSnapshot: PersistedBalanceSnapshot
}

export interface ActivityTransferItem {
  hash: string; blockNumber: number; timestampSec: number; from: string; to: string
  valueWei: string; valueEthNumeric: number; valueFormatted: string; symbol: string
  txType: ActivityTransferType; gasPriceGwei: string
}

export interface NetworkFeedSnapshot {
  chain: string; symbol: string; endpointUsed: string; fetchedAt: string
  newestBlockNumber: number; scannedBlockCount: number; requestCount: number; transfers: ActivityTransferItem[]
}

interface RawRpcTransaction {
  hash?: string; from?: string; to?: string | null; value?: string; gasPrice?: string; maxFeePerGas?: string; input?: string
}

interface RawRpcBlock {
  number?: string; hash?: string; timestamp?: string; transactions?: Array<string | RawRpcTransaction>
}

export const getExplorerTxUrl = (chain: string, hash: string): string => getChainRegistryEntry(chain).explorer.tx(hash)
export const getExplorerAddressUrl = (chain: string, address: string): string => getChainRegistryEntry(chain).explorer.address(address)
export const getExplorerBlockUrl = (chain: string, blockNumber: number | string): string => getChainRegistryEntry(chain).explorer.block(blockNumber)

export const formatRelativeAge = (timestampSec: number, nowSec = Math.floor(Date.now() / 1000)): string => {
  const diff = Math.max(0, nowSec - timestampSec)
  if (diff < 60) return `${diff}s ago`
  if (diff < 3600) return `${Math.floor(diff / 60)}m ${diff % 60}s ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

const rpcJsonCall = async <T>(rpcUrl: string, method: string, params: unknown[], timeoutMs = DEFAULT_RPC_TIMEOUT_MS): Promise<T> => {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs)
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
  const chainMeta = resolveChainConfig(chain), urls = getChainRpcUrls(chain, userRpcMap), cd = checkEndpointsCooldown(urls)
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
  return raw.slice(0, 50).map((item: Record<string, unknown>): ExplorerTransactionItem => {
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
  if (isBitcoinChain(params.chain)) return inspectBitcoinAddressOnChain({ address: cleanAddr, userRpcMap: params.userRpcMap })
  if (!isPublicEvmAddress(cleanAddr)) throw new Error('Enter a valid 0x40-hex EVM address')
  const chainMeta = resolveChainConfig(params.chain), chainParam = `chain=${encodeURIComponent(chainMeta.id)}&chainid=${chainMeta.chainId}`

  const [nativeRes, tokenMap, codeRes, nonceRes, txListResp, tokenTxResp, firstTxResp] = await Promise.all([
    enqueueBalanceRequest(() => fetchNativeBalance({ address: cleanAddr, chain: chainMeta.id, userRpcMap: params.userRpcMap, symbol: chainMeta.symbol })),
    enqueueBalanceRequest(() => fetchMulticall3TokenBalances({ walletAddress: cleanAddr, chain: chainMeta.id, tokens: params.tokens, userRpcMap: params.userRpcMap })).catch(() => ({} as Record<string, { raw: string; formatted: string }>)),
    enqueueBalanceRequest(() => executeHardenedRpcCall({ chain: chainMeta.id, method: 'eth_getCode', rpcParams: [cleanAddr, 'latest'], userRpcMap: params.userRpcMap })),
    enqueueBalanceRequest(() => executeHardenedRpcCall({ chain: chainMeta.id, method: 'eth_getTransactionCount', rpcParams: [cleanAddr, 'latest'], userRpcMap: params.userRpcMap })),
    fetch(`/api/explorer?action=txlist&${chainParam}&address=${encodeURIComponent(cleanAddr)}&offset=50&sort=desc`).then((r) => r.json() as Promise<ExplorerProxyResponse>).catch(() => ({ ok: false } as ExplorerProxyResponse)),
    fetch(`/api/explorer?action=tokentx&${chainParam}&address=${encodeURIComponent(cleanAddr)}&offset=50&sort=desc`).then((r) => r.json() as Promise<ExplorerProxyResponse>).catch(() => ({ ok: false } as ExplorerProxyResponse)),
    fetch(`/api/explorer?action=txlist&${chainParam}&address=${encodeURIComponent(cleanAddr)}&offset=1&sort=asc`).then((r) => r.json() as Promise<ExplorerProxyResponse>).catch(() => ({ ok: false } as ExplorerProxyResponse)),
  ])

  const usdtRes = tokenMap.USDT ?? { raw: '0', formatted: '0.0000' }, usdcRes = tokenMap.USDC ?? { raw: '0', formatted: '0.0000' }
  const codeClean = codeRes.resultHex.replace(/^0x/, ''), isContract = codeClean.length > 0 && !/^0+$/.test(codeClean)
  const bytecodeBytes = isContract ? Math.floor(codeClean.length / 2) : 0, txNonce = Number(BigInt(nonceRes.resultHex || '0x0'))
  const transactions = normalizeTxItems(txListResp.result, 18), tokenTransfers = normalizeTxItems(tokenTxResp.result, 6), firstAsc = normalizeTxItems(firstTxResp.result, 18)
  const allTimestamps = [...transactions, ...tokenTransfers, ...firstAsc].map((t) => Number(t.timeStamp) || 0).filter((ts) => ts > 0).sort((a, b) => a - b)
  const firstTxTime = allTimestamps.length > 0 ? new Date(allTimestamps[0] * 1000).toISOString() : null
  const lastTxTime = allTimestamps.length > 0 ? new Date(allTimestamps[allTimestamps.length - 1] * 1000).toISOString() : null
  const isFunded = (parseFloat(nativeRes.formatted) || 0) > 0 || (parseFloat(usdtRes.formatted) || 0) > 0 || (parseFloat(usdcRes.formatted) || 0) > 0
  const fallbackCov = getExplorerChainCoverage(chainMeta.id, false)

  return {
    address: cleanAddr, chain: chainMeta.id, symbol: chainMeta.symbol,
    nativeFormatted: nativeRes.formatted, usdtFormatted: usdtRes.formatted, usdcFormatted: usdcRes.formatted,
    isContract, bytecodeBytes, txNonce, firstTxTime, lastTxTime,
    endpointUsed: nativeRes.endpointUsed ?? nativeRes.rpcUrl, blockNumber: nativeRes.blockNumber ?? null,
    explorerSource: txListResp.source ?? tokenTxResp.source ?? 'rpc-only', coverageNote: txListResp.coverageNote ?? fallbackCov.note,
    transactions, tokenTransfers,
    balanceSnapshot: {
      eth: { raw: nativeRes.rawWei, formatted: nativeRes.formatted }, usdt: { raw: usdtRes.raw, formatted: usdtRes.formatted },
      usdc: { raw: usdcRes.raw, formatted: usdcRes.formatted }, status: isFunded ? 'ok' : 'zero',
      endpoint: nativeRes.endpointUsed ?? nativeRes.rpcUrl, blockNumber: nativeRes.blockNumber ?? null, checkedAt: nativeRes.fetchedAt,
      chain: chainMeta.id, symbol: chainMeta.symbol,
    },
  }
}

export const fetchNetworkFeedSnapshot = async (params: { chain: string; blockDepth?: ActivityBlockDepth; userRpcMap?: ChainRpcMap }): Promise<NetworkFeedSnapshot> => {
  const depth: ActivityBlockDepth = params.blockDepth ?? 5
  if (isBitcoinChain(params.chain)) return fetchBitcoinNetworkFeedSnapshot({ blockDepth: depth, userRpcMap: params.userRpcMap })
  const chainMeta = resolveChainConfig(params.chain)
  const headCall = await enqueueBalanceRequest(() =>
    executeHardenedRpcCall({ chain: chainMeta.id, method: 'eth_blockNumber', rpcParams: [], userRpcMap: params.userRpcMap })
  )
  const newestNum = Number(BigInt(headCall.resultHex))
  const blockNumbers = Array.from({ length: depth }, (_, idx) => Math.max(0, newestNum - idx))
  const blockResults = await Promise.all(
    blockNumbers.map((num) =>
      enqueueBalanceRequest(() => executeHardenedBlockRpc<RawRpcBlock>(chainMeta.id, 'eth_getBlockByNumber', [`0x${num.toString(16)}`, true], params.userRpcMap))
    )
  )

  const endpointUsed = blockResults[0]?.endpointUsed ?? headCall.endpointUsed, nowSec = Math.floor(Date.now() / 1000)
  const allTransfers: ActivityTransferItem[] = []

  blockResults.forEach((res, idx) => {
    const blk = res.data, blockNum = blk.number ? Number(BigInt(blk.number)) : blockNumbers[idx]
    const ts = blk.timestamp ? Number(BigInt(blk.timestamp)) : nowSec
    const rawTxs = (Array.isArray(blk.transactions) ? blk.transactions : []).filter((tx): tx is RawRpcTransaction => typeof tx === 'object' && tx !== null)
    for (const tx of rawTxs) {
      const valWei = BigInt(tx.value || '0x0'), rawGas = tx.gasPrice || tx.maxFeePerGas || '0x0', gpGwei = Number(BigInt(rawGas)) / 1e9
      const inputClean = (tx.input ?? '0x').trim().toLowerCase()
      const isContractCall = !tx.to || (inputClean !== '0x' && inputClean !== '0x0' && inputClean.length > 2)
      const formatted = formatDecimalAmount(valWei, 18), numericEth = Number(valWei) / 1e18
      allTransfers.push({
        hash: tx.hash ?? '0x', blockNumber: blockNum, timestampSec: ts,
        from: tx.from ?? '0x0000000000000000000000000000000000000000', to: tx.to ?? '',
        valueWei: valWei.toString(10), valueEthNumeric: Number.isFinite(numericEth) ? numericEth : 0,
        valueFormatted: formatted, symbol: chainMeta.symbol,
        txType: isContractCall ? 'contract_call' : 'eth_transfer',
        gasPriceGwei: gpGwei > 0 ? `${gpGwei.toFixed(1)} Gwei` : '—',
      })
    }
  })

  allTransfers.sort((a, b) => {
    const va = BigInt(a.valueWei), vb = BigInt(b.valueWei)
    return vb > va ? 1 : vb < va ? -1 : b.blockNumber - a.blockNumber
  })

  return {
    chain: chainMeta.id, symbol: chainMeta.symbol, endpointUsed, fetchedAt: new Date().toISOString(),
    newestBlockNumber: newestNum, scannedBlockCount: blockNumbers.length, requestCount: 1 + blockNumbers.length, transfers: allTransfers,
  }
}


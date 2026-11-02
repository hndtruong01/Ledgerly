// lib/btc-activity.ts — Bitcoin Esplora client with failover (mempool.space & blockstream.info) for Activity Feed, History, and Address Lookup
import { isValidBitcoinAddress } from '@/lib/btc'
import { BITCOIN_ESPLORA_ENDPOINTS, BITCOIN_ESPLORA_TIMEOUT_MS, fetchBitcoinEsploraBalance, formatSatsToBtc8, SATS_PER_BTC } from '@/lib/btc-esplora'
import type { AddressHistorySnapshot, HistoryDirection, MergedHistoryItem } from '@/lib/activity-history'
import type { ActivityBlockDepth, ActivityTransferItem, AddressLookupReport, NetworkFeedSnapshot } from '@/lib/activity-rpc'
import type { ExplorerTransactionItem } from '@/lib/explorer-proxy'
import { checkEndpointsCooldown, isEndpointCoolingDown, recordEndpoint429, recordEndpointSuccess, recordRpcHttpRequest } from '@/lib/rpc-queue'
import type { ChainRpcMap } from '@/types/wallet'

interface EsploraBlockSummary { id: string; height: number; timestamp: number; tx_count?: number }
interface EsploraVin { is_coinbase?: boolean; prevout?: { scriptpubkey_address?: string; value?: number } }
interface EsploraVout { scriptpubkey_address?: string; value?: number }
interface EsploraTx {
  txid: string; fee?: number; weight?: number
  status?: { confirmed?: boolean; block_height?: number; block_time?: number }
  vin?: EsploraVin[]; vout?: EsploraVout[]
}

const resolveEsploraEndpoints = (userRpcMap?: ChainRpcMap): string[] => {
  const custom = userRpcMap?.bitcoin?.trim()
  if (!custom) return [...BITCOIN_ESPLORA_ENDPOINTS]
  const cleanCustom = custom.replace(/\/+$/, '')
  return [cleanCustom, ...BITCOIN_ESPLORA_ENDPOINTS.filter((e) => e !== cleanCustom)]
}

const fetchEsploraJsonWithFailover = async <T>(path: string, userRpcMap?: ChainRpcMap, timeoutMs = BITCOIN_ESPLORA_TIMEOUT_MS): Promise<{ data: T; endpointUsed: string }> => {
  const endpoints = resolveEsploraEndpoints(userRpcMap)
  const cd = checkEndpointsCooldown(endpoints)
  if (cd.allCoolingDown) throw new Error(`All Bitcoin Esplora endpoints in cooldown (${cd.secondsLeft}s remaining)`)
  const errors: string[] = []
  for (const base of endpoints) {
    if (isEndpointCoolingDown(base)) continue
    const cleanBase = base.replace(/\/+$/, ''), url = `${cleanBase}${path.startsWith('/') ? path : `/${path}`}`
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs), start = performance.now()
    let status = 0
    try {
      const res = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' }, signal: controller.signal })
      status = res.status
      if (res.status === 429) { recordEndpoint429(base); errors.push(`${cleanBase}: HTTP 429`); continue }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as T
      recordEndpointSuccess(base)
      return { data, endpointUsed: cleanBase }
    } catch (err: unknown) {
      errors.push(`${cleanBase}: ${err instanceof Error ? err.message : 'failed'}`)
    } finally {
      clearTimeout(timer)
      recordRpcHttpRequest({ url, httpMethod: 'GET', rpcMethods: ['esplora_activity'], batchSize: 1, status, latencyMs: Math.round(performance.now() - start) })
    }
  }
  throw new Error(`Bitcoin Esplora request failed (${errors.join('; ')})`)
}

export const fetchBitcoinNetworkFeedSnapshot = async (params: { blockDepth?: ActivityBlockDepth; userRpcMap?: ChainRpcMap }): Promise<NetworkFeedSnapshot> => {
  const scanCount = Math.min(params.blockDepth ?? 5, 4)
  const blocksRes = await fetchEsploraJsonWithFailover<EsploraBlockSummary[]>('/blocks', params.userRpcMap)
  const targetBlocks = (Array.isArray(blocksRes.data) ? blocksRes.data : []).slice(0, scanCount)
  if (targetBlocks.length === 0) throw new Error('No Bitcoin blocks returned from Esplora')

  const blockTxLists = await Promise.all(
    targetBlocks.map((b) => fetchEsploraJsonWithFailover<EsploraTx[]>(`/block/${encodeURIComponent(b.id)}/txs`, params.userRpcMap))
  )

  const transfers: ActivityTransferItem[] = []
  targetBlocks.forEach((blk, idx) => {
    const txs = Array.isArray(blockTxLists[idx]?.data) ? blockTxLists[idx]!.data : []
    for (const tx of txs) {
      const vins = Array.isArray(tx.vin) ? tx.vin : [], vouts = Array.isArray(tx.vout) ? tx.vout : []
      const firstSender = vins.find((v) => v.prevout?.scriptpubkey_address)?.prevout?.scriptpubkey_address ?? 'Coinbase'
      const recipientVout = vouts.find((v) => v.scriptpubkey_address && v.scriptpubkey_address !== firstSender) ?? vouts[0]
      const toAddr = recipientVout?.scriptpubkey_address ?? ''
      const totalOutSats = vouts.reduce((acc, v) => acc + (Number(v.value) || 0), 0), feeSats = Number(tx.fee) || 0
      const vsize = tx.weight ? Math.max(1, Math.ceil(tx.weight / 4)) : 140
      transfers.push({
        hash: tx.txid, blockNumber: blk.height, timestampSec: blk.timestamp, from: firstSender, to: toAddr,
        valueWei: String(totalOutSats), valueEthNumeric: totalOutSats / SATS_PER_BTC, valueFormatted: formatSatsToBtc8(totalOutSats),
        symbol: 'BTC', txType: 'eth_transfer', gasPriceGwei: feeSats > 0 ? `${(feeSats / vsize).toFixed(1)} sat/vB` : 'Coinbase',
      })
    }
  })

  transfers.sort((a, b) => b.valueEthNumeric - a.valueEthNumeric || b.blockNumber - a.blockNumber)
  return {
    chain: 'bitcoin', symbol: 'BTC', endpointUsed: blocksRes.endpointUsed, fetchedAt: new Date().toISOString(),
    newestBlockNumber: targetBlocks[0]?.height ?? 0, scannedBlockCount: targetBlocks.length, requestCount: 1 + targetBlocks.length, transfers,
  }
}

export const fetchBitcoinAddressHistory = async (params: { address: string; userRpcMap?: ChainRpcMap }): Promise<AddressHistorySnapshot> => {
  const cleanAddr = params.address.trim()
  if (!isValidBitcoinAddress(cleanAddr)) throw new Error('Enter a valid Bitcoin address (bc1q..., bc1p..., 3..., or 1...)')
  const { data: rawTxs } = await fetchEsploraJsonWithFailover<EsploraTx[]>(`/address/${encodeURIComponent(cleanAddr)}/txs`, params.userRpcMap)
  const list = Array.isArray(rawTxs) ? rawTxs : [], nowSec = Math.floor(Date.now() / 1000)

  const items: MergedHistoryItem[] = list.map((tx, idx): MergedHistoryItem => {
    const vins = Array.isArray(tx.vin) ? tx.vin : [], vouts = Array.isArray(tx.vout) ? tx.vout : []
    const sentFromTarget = vins.filter((v) => v.prevout?.scriptpubkey_address === cleanAddr).reduce((acc, v) => acc + (Number(v.prevout?.value) || 0), 0)
    const receivedByTarget = vouts.filter((v) => v.scriptpubkey_address === cleanAddr).reduce((acc, v) => acc + (Number(v.value) || 0), 0)
    const otherSender = vins.find((v) => v.prevout?.scriptpubkey_address && v.prevout.scriptpubkey_address !== cleanAddr)?.prevout?.scriptpubkey_address
    const otherRecipient = vouts.find((v) => v.scriptpubkey_address && v.scriptpubkey_address !== cleanAddr)?.scriptpubkey_address

    let direction: HistoryDirection = 'IN', from = otherSender ?? cleanAddr, to = cleanAddr, counterparty = otherSender ?? cleanAddr, valueSats = receivedByTarget
    if (sentFromTarget > 0) {
      if (!otherRecipient) {
        direction = 'SELF'; from = cleanAddr; to = cleanAddr; counterparty = cleanAddr; valueSats = receivedByTarget
      } else {
        direction = 'OUT'; from = cleanAddr; to = otherRecipient; counterparty = otherRecipient
        valueSats = Math.max(0, sentFromTarget - receivedByTarget - (Number(tx.fee) || 0))
      }
    }

    const ts = tx.status?.block_time ?? nowSec, feeSats = Number(tx.fee) || 0
    return {
      id: `normal:${tx.txid}:${from}:${to}:${valueSats}:${idx}`, hash: tx.txid, blockNumber: tx.status?.block_height ?? 0,
      timestampSec: ts, timeFormatted: new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 19),
      direction, from, to, counterparty, valueNumeric: valueSats / SATS_PER_BTC, valueFormatted: formatSatsToBtc8(valueSats),
      symbol: 'BTC', feeNumeric: feeSats / SATS_PER_BTC, feeFormatted: formatSatsToBtc8(feeSats),
      status: 'success', methodName: 'UTXO Transfer', category: 'normal',
    }
  })

  return {
    address: cleanAddr, chain: 'bitcoin', nativeSymbol: 'BTC', fetchedAtMs: Date.now(), pagesLoaded: 1,
    hasMore: false, source: 'rpc-fallback', coverageNote: 'Bitcoin Esplora API (mempool.space / blockstream.info failover)', items,
  }
}

export const inspectBitcoinAddressOnChain = async (params: { address: string; userRpcMap?: ChainRpcMap }): Promise<AddressLookupReport> => {
  const cleanAddr = params.address.trim()
  if (!isValidBitcoinAddress(cleanAddr)) throw new Error('Enter a valid Bitcoin address (bc1q..., bc1p..., 3..., or 1...)')
  const [bal, hist] = await Promise.all([
    fetchBitcoinEsploraBalance({ address: cleanAddr }),
    fetchBitcoinAddressHistory({ address: cleanAddr, userRpcMap: params.userRpcMap }),
  ])
  const timestamps = hist.items.map((i) => i.timestampSec).filter((t) => t > 0).sort((a, b) => a - b)
  const transactions: ExplorerTransactionItem[] = hist.items.slice(0, 50).map((item) => ({
    hash: item.hash, blockNumber: String(item.blockNumber), timeStamp: String(item.timestampSec),
    from: item.from, to: item.to, value: String(Math.round(item.valueNumeric * SATS_PER_BTC)),
    formattedValue: item.valueFormatted, isError: '0',
  }))

  return {
    address: cleanAddr, chain: 'bitcoin', symbol: 'BTC', nativeFormatted: bal.formatted, usdtFormatted: '0.0000', usdcFormatted: '0.0000',
    isContract: false, bytecodeBytes: 0, txNonce: bal.txCount,
    firstTxTime: timestamps.length > 0 ? new Date(timestamps[0]! * 1000).toISOString() : null,
    lastTxTime: timestamps.length > 0 ? new Date(timestamps[timestamps.length - 1]! * 1000).toISOString() : null,
    endpointUsed: bal.endpointUsed ?? bal.rpcUrl, blockNumber: hist.items[0]?.blockNumber ?? null,
    explorerSource: 'rpc-fallback', coverageNote: 'Bitcoin Esplora API (mempool.space / blockstream.info failover)',
    transactions, tokenTransfers: [],
    balanceSnapshot: {
      eth: { raw: bal.rawWei, formatted: bal.formatted }, usdt: { raw: '0', formatted: '0.0000' }, usdc: { raw: '0', formatted: '0.0000' },
      status: bal.totalSats > 0 ? 'ok' : 'zero', endpoint: bal.endpointUsed ?? bal.rpcUrl, blockNumber: hist.items[0]?.blockNumber ?? null,
      checkedAt: bal.fetchedAt, chain: 'bitcoin', symbol: 'BTC', confirmedSats: bal.confirmedSats, unconfirmedSats: bal.unconfirmedSats,
      txCount: bal.txCount, nonce: bal.txCount, hasCode: false, activityState: bal.activityState,
    },
  }
}

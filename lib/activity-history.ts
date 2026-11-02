// lib/activity-history.ts — In-memory merged address history (txlist, txlistinternal, tokentx), 2-min manual refresh guard, counterparty ranking, and CSV export

import { fetchBitcoinAddressHistory } from '@/lib/btc-activity'
import { isBitcoinChain } from '@/lib/btc-esplora'
import type { ExplorerProxyResponse } from '@/lib/explorer-proxy'
import { formatDecimalAmount, resolveChainConfig } from '@/lib/rpc'

export type HistoryDirection = 'IN' | 'OUT' | 'SELF'
export type HistoryStatus = 'success' | 'failed'

export interface MergedHistoryItem {
  id: string; hash: string; blockNumber: number; timestampSec: number; timeFormatted: string
  direction: HistoryDirection; from: string; to: string; counterparty: string
  valueNumeric: number; valueFormatted: string; symbol: string
  feeNumeric: number; feeFormatted: string; status: HistoryStatus
  methodName: string; category: 'normal' | 'internal' | 'token'
}

export interface CounterpartySummary {
  address: string; txCount: number; inTotal: number; outTotal: number; totalValue: number; firstTimeSec: number; lastTimeSec: number
}

export interface AddressHistorySnapshot {
  address: string; chain: string; nativeSymbol: string; fetchedAtMs: number; pagesLoaded: number
  hasMore: boolean; source: 'etherscan-v2' | 'rpc-fallback' | 'rpc-only'; coverageNote?: string; items: MergedHistoryItem[]
}

export const HISTORY_REFRESH_COOLDOWN_MS = 120_000
export const HISTORY_PAGE_SIZE = 50

const inMemoryHistoryCache = new Map<string, AddressHistorySnapshot>()

const SELECTOR_METHOD_NAMES: Record<string, string> = {
  '0xa9059cbb': 'transfer', '0x095ea7b3': 'approve', '0x23b872dd': 'transferFrom',
  '0x3593564c': 'execute (UniversalRouter)', '0x5ae401dc': 'multicall', '0xac9650d8': 'multicall',
  '0xd0e30db0': 'deposit', '0x2e1a7d4d': 'withdraw', '0x7ff36ab5': 'swapExactETHForTokens',
  '0x18cbafe5': 'swapExactTokensForETH', '0x38ed1739': 'swapExactTokensForTokens',
}

const makeCacheKey = (chain: string, address: string): string =>
  `${chain.trim().toLowerCase()}:${address.trim().toLowerCase()}`

export const getCachedAddressHistory = (chain: string, address: string): AddressHistorySnapshot | null =>
  inMemoryHistoryCache.get(makeCacheKey(chain, address)) ?? null

export const getRefreshCooldownSeconds = (chain: string, address: string, nowMs = Date.now()): number => {
  const existing = inMemoryHistoryCache.get(makeCacheKey(chain, address))
  if (!existing) return 0
  const elapsed = nowMs - existing.fetchedAtMs
  return elapsed < HISTORY_REFRESH_COOLDOWN_MS ? Math.ceil((HISTORY_REFRESH_COOLDOWN_MS - elapsed) / 1000) : 0
}

const decodeMethodName = (raw: Record<string, unknown>, category: 'normal' | 'internal' | 'token'): string => {
  const fn = String(raw.functionName ?? '').trim()
  if (fn) { const clean = fn.split('(')[0]?.trim(); if (clean) return clean }
  const methodId = String(raw.methodId ?? '').trim().toLowerCase()
  if (methodId && SELECTOR_METHOD_NAMES[methodId]) return SELECTOR_METHOD_NAMES[methodId]
  const input = String(raw.input ?? '').trim().toLowerCase()
  if (input.length >= 10) {
    const sel = input.slice(0, 10)
    if (SELECTOR_METHOD_NAMES[sel]) return SELECTOR_METHOD_NAMES[sel]
    if (sel !== '0x') return sel
  }
  if (category === 'token') return 'ERC-20 Transfer'
  if (category === 'internal') return 'Internal Call'
  return 'Transfer'
}

const computeDirection = (targetLower: string, fromAddr: string, toAddr: string): { direction: HistoryDirection; counterparty: string } => {
  const f = fromAddr.trim().toLowerCase(), t = toAddr.trim().toLowerCase()
  if (f === targetLower && t === targetLower) return { direction: 'SELF', counterparty: fromAddr || toAddr }
  if (f === targetLower) return { direction: 'OUT', counterparty: toAddr || '0x0000000000000000000000000000000000000000' }
  return { direction: 'IN', counterparty: fromAddr || '0x0000000000000000000000000000000000000000' }
}

const parseRawList = (rawResult: unknown, targetAddress: string, nativeSymbol: string, category: 'normal' | 'internal' | 'token'): MergedHistoryItem[] => {
  if (!Array.isArray(rawResult)) return []
  const targetLower = targetAddress.trim().toLowerCase()
  return rawResult.map((item: Record<string, unknown>, idx: number): MergedHistoryItem => {
    const hash = String(item.hash ?? item.transactionHash ?? `0x${idx}`)
    const blockNumber = Number(item.blockNumber ?? 0) || 0, timestampSec = Number(item.timeStamp ?? 0) || 0
    const from = String(item.from ?? '0x0000000000000000000000000000000000000000')
    const to = String(item.to ?? item.contractAddress ?? '0x0000000000000000000000000000000000000000')
    const { direction, counterparty } = computeDirection(targetLower, from, to)
    const decimals = category === 'token' ? Number(item.tokenDecimal ?? 18) || 18 : 18
    const symbol = category === 'token' ? String(item.tokenSymbol || 'TOKEN') : nativeSymbol
    const valRaw = String(item.value ?? '0')
    let valueFormatted = String(item.formattedValue ?? ''), valueNumeric = 0
    try {
      const bi = BigInt(valRaw)
      if (!valueFormatted) valueFormatted = formatDecimalAmount(bi, decimals)
      valueNumeric = Number(bi) / Math.pow(10, decimals)
    } catch { valueFormatted = valueFormatted || '0.0000' }

    let feeNumeric = 0, feeFormatted = '0.000000'
    const gasUsed = String(item.gasUsed ?? '0'), gasPrice = String(item.gasPrice ?? '0')
    if (category === 'normal' && gasUsed !== '0' && gasPrice !== '0') {
      try { const feeWei = BigInt(gasUsed) * BigInt(gasPrice); feeNumeric = Number(feeWei) / 1e18; feeFormatted = feeNumeric.toFixed(6) }
      catch { feeFormatted = '0.000000' }
    }
    const isErr = String(item.isError ?? '0') === '1' || String(item.txreceipt_status ?? '1') === '0'
    const timeFormatted = timestampSec > 0 ? new Date(timestampSec * 1000).toISOString().replace('T', ' ').slice(0, 19) : '—'
    return {
      id: `${category}:${hash}:${from}:${to}:${valRaw}:${idx}`, hash, blockNumber, timestampSec, timeFormatted,
      direction, from, to, counterparty, valueNumeric: Number.isFinite(valueNumeric) ? valueNumeric : 0, valueFormatted,
      symbol, feeNumeric: Number.isFinite(feeNumeric) ? feeNumeric : 0, feeFormatted,
      status: isErr ? 'failed' : 'success', methodName: decodeMethodName(item, category), category,
    }
  })
}

export const fetchAddressFullHistory = async (params: {
  address: string; chain: string; page?: number; forceRefresh?: boolean
}): Promise<AddressHistorySnapshot> => {
  const cleanAddr = params.address.trim()
  if (isBitcoinChain(params.chain)) {
    const btcKey = makeCacheKey('bitcoin', cleanAddr)
    const existingBtc = inMemoryHistoryCache.get(btcKey)
    if (existingBtc && !params.forceRefresh) return existingBtc
    const btcSnap = await fetchBitcoinAddressHistory({ address: cleanAddr })
    inMemoryHistoryCache.set(btcKey, btcSnap)
    return btcSnap
  }
  const chainMeta = resolveChainConfig(params.chain)
  const cleanChain = chainMeta.id
  const page = params.page ?? 1
  const key = makeCacheKey(cleanChain, cleanAddr)
  const existing = inMemoryHistoryCache.get(key)

  if (page === 1 && existing && !params.forceRefresh) return existing
  if (page === 1 && params.forceRefresh && existing) {
    const cooldownSec = getRefreshCooldownSeconds(cleanChain, cleanAddr)
    if (cooldownSec > 0) throw new Error(`Manual refresh cooldown active: wait ${cooldownSec}s before refreshing again (2-minute minimum).`)
  }

  const qBase = `chain=${encodeURIComponent(cleanChain)}&chainid=${chainMeta.chainId}&address=${encodeURIComponent(cleanAddr)}&page=${page}&offset=${HISTORY_PAGE_SIZE}&sort=desc`
  const [normalRes, internalRes, tokenRes] = await Promise.all([
    fetch(`/api/explorer?action=txlist&${qBase}`).then((r) => r.json() as Promise<ExplorerProxyResponse>).catch(() => ({ ok: false } as ExplorerProxyResponse)),
    fetch(`/api/explorer?action=txlistinternal&${qBase}`).then((r) => r.json() as Promise<ExplorerProxyResponse>).catch(() => ({ ok: false } as ExplorerProxyResponse)),
    fetch(`/api/explorer?action=tokentx&${qBase}`).then((r) => r.json() as Promise<ExplorerProxyResponse>).catch(() => ({ ok: false } as ExplorerProxyResponse)),
  ])

  const normalItems = parseRawList(normalRes.result, cleanAddr, chainMeta.symbol, 'normal')
  const internalItems = parseRawList(internalRes.result, cleanAddr, chainMeta.symbol, 'internal')
  const tokenItems = parseRawList(tokenRes.result, cleanAddr, chainMeta.symbol, 'token')
  const combined = [...(page > 1 && existing ? existing.items : []), ...normalItems, ...internalItems, ...tokenItems]

  const seenIds = new Set<string>(), deduped: MergedHistoryItem[] = []
  for (const item of combined) {
    const sig = `${item.category}:${item.hash}:${item.from.toLowerCase()}:${item.to.toLowerCase()}:${item.valueFormatted}:${item.symbol}`
    if (!seenIds.has(sig)) { seenIds.add(sig); deduped.push(item) }
  }
  deduped.sort((a, b) => b.timestampSec - a.timestampSec || b.blockNumber - a.blockNumber)

  const hasMore = normalItems.length >= HISTORY_PAGE_SIZE || internalItems.length >= HISTORY_PAGE_SIZE || tokenItems.length >= HISTORY_PAGE_SIZE
  const snapshot: AddressHistorySnapshot = {
    address: cleanAddr, chain: cleanChain, nativeSymbol: chainMeta.symbol,
    fetchedAtMs: page === 1 ? Date.now() : (existing?.fetchedAtMs ?? Date.now()),
    pagesLoaded: page, hasMore, source: normalRes.source ?? tokenRes.source ?? 'rpc-only',
    coverageNote: normalRes.coverageNote ?? tokenRes.coverageNote, items: deduped,
  }
  inMemoryHistoryCache.set(key, snapshot)
  return snapshot
}

export const buildCounterpartiesRanking = (items: MergedHistoryItem[]): CounterpartySummary[] => {
  const map = new Map<string, CounterpartySummary>()
  for (const tx of items) {
    const cp = tx.counterparty.trim()
    if (!cp || cp === '0x') continue
    const k = cp.toLowerCase()
    const cur = map.get(k) ?? { address: cp, txCount: 0, inTotal: 0, outTotal: 0, totalValue: 0, firstTimeSec: tx.timestampSec, lastTimeSec: tx.timestampSec }
    cur.txCount += 1
    if (tx.direction === 'IN') cur.inTotal += tx.valueNumeric
    else if (tx.direction === 'OUT') cur.outTotal += tx.valueNumeric
    cur.totalValue = cur.inTotal + cur.outTotal
    if (tx.timestampSec > 0) {
      cur.firstTimeSec = cur.firstTimeSec > 0 ? Math.min(cur.firstTimeSec, tx.timestampSec) : tx.timestampSec
      cur.lastTimeSec = Math.max(cur.lastTimeSec, tx.timestampSec)
    }
    map.set(k, cur)
  }
  return Array.from(map.values()).sort((a, b) => b.totalValue - a.totalValue || b.txCount - a.txCount)
}

export const exportHistoryRowsToCsv = (rows: MergedHistoryItem[]): string => {
  const header = 'time,direction,from,to,value,symbol,fee,hash'
  const lines = rows.map((r) =>
    [r.timeFormatted, r.direction, r.from, r.to, r.valueFormatted, r.symbol, r.feeFormatted, r.hash]
      .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
      .join(',')
  )
  return [header, ...lines].join('\n')
}

export interface HistoryTransactionItem extends MergedHistoryItem { formattedValue: string }

export const fetchAccountTransactions = async (chain: string, address: string): Promise<HistoryTransactionItem[]> => {
  const snap = await fetchAddressFullHistory({ chain, address, page: 1 })
  return snap.items.map((item) => ({ ...item, formattedValue: item.valueFormatted }))
}


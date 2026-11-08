// lib/sheets/balance-flow.ts — Sheet-mode balance checking loop over sheetListForCheck(50), RPC queue, sheetUpdateBalances, and sheetSetPrices
import { fetchMarketDataClient, getLatestMarketSnapshot } from '@/lib/market-client'
import { classifyRpcError } from '@/lib/rpc-queue'
import {
  sheetListForCheck,
  sheetSetPrices,
  sheetUpdateBalances,
  type SheetBalanceUpdateItem,
  type SheetCheckItem,
  type SheetCheckStatus,
  type SheetPriceItem,
} from '@/lib/sheets/client'
import type { RowBalanceState } from '@/types/wallet'

export type { SheetBalanceUpdateItem, SheetCheckItem, SheetCheckStatus }

const SYMBOL_TO_CHAINS: Readonly<Record<string, readonly string[]>> = {
  ETH: ['ethereum', 'arbitrum', 'optimism', 'base'],
  BNB: ['bnb'],
  POL: ['polygon'],
  MATIC: ['polygon'],
  AVAX: ['avalanche'],
  BTC: ['bitcoin'],
  SOL: ['solana'],
  TRX: ['tron'],
}

export const defaultFetchSheetPrices = async (): Promise<readonly SheetPriceItem[]> => {
  const snap = getLatestMarketSnapshot() ?? (await fetchMarketDataClient().catch(() => null))
  if (!snap?.coins) return []
  const at = snap.updatedAt || new Date().toISOString()
  const out: SheetPriceItem[] = []
  const seen = new Set<string>()
  for (const c of snap.coins) {
    if (!Number.isFinite(c.price) || c.price <= 0) continue
    const chains = SYMBOL_TO_CHAINS[c.symbol.toUpperCase()] ?? [c.symbol.toLowerCase()]
    for (const ch of chains) {
      if (seen.has(ch)) continue
      seen.add(ch)
      out.push({ chain: ch, price: c.price, at })
    }
  }
  return out
}

export interface SheetBalanceFlowProgress {
  totalChecked: number; batchesRun: number; lastBatchCount: number; lastUpdatedCount: number
  currentBatch: number; funded: number; errors: number; zero: number; statusText: string
  isPaused: boolean; cancelled: boolean; exhausted: boolean; pricesPushed: number
}

export interface RunSheetBalanceFlowOptions {
  batchSize?: number; pauseBetweenBatchesSec?: number; targetChain?: string
  shouldCancel: () => boolean; isPaused: () => boolean
  checkSingleAddress: (item: SheetCheckItem, chain: string) => Promise<RowBalanceState>
  fetchCurrentPrices?: () => Promise<readonly SheetPriceItem[]>
  onProgress?: (progress: SheetBalanceFlowProgress) => void
}

const sleepMs = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export const classifySheetCheckStatus = (
  res: RowBalanceState,
): { status: SheetCheckStatus; message?: string } => {
  const isErr = res.status === 'Rate limited' || res.status === 'Offline'
  if (!isErr) return { status: 'ok' }
  const c = classifyRpcError(res.errorTooltip || res.status)
  if (c.cause === 'rate_limited') return { status: 'rate_limited', message: c.message }
  if (c.cause === 'timeout') return { status: 'timeout', message: c.message }
  return { status: 'bad_rpc', message: c.message }
}

export const runSheetBalanceFlowLoop = async (
  options: RunSheetBalanceFlowOptions,
): Promise<SheetBalanceFlowProgress> => {
  const {
    batchSize = 50, pauseBetweenBatchesSec = 5, targetChain,
    shouldCancel, isPaused, checkSingleAddress, fetchCurrentPrices = defaultFetchSheetPrices, onProgress,
  } = options

  let totalChecked = 0, batchesRun = 0, funded = 0, errors = 0, zero = 0, pricesPushed = 0

  const emit = (
    currentBatch: number, statusText: string,
    extra: { cancelled?: boolean; exhausted?: boolean; lastBatchCount?: number; lastUpdatedCount?: number } = {},
  ): SheetBalanceFlowProgress => {
    const snap: SheetBalanceFlowProgress = {
      totalChecked, batchesRun, lastBatchCount: extra.lastBatchCount ?? 0, lastUpdatedCount: extra.lastUpdatedCount ?? 0,
      currentBatch, funded, errors, zero, statusText, isPaused: Boolean(isPaused()),
      cancelled: Boolean(extra.cancelled || shouldCancel()), exhausted: Boolean(extra.exhausted), pricesPushed,
    }
    onProgress?.(snap)
    return snap
  }

  const waitWhilePaused = async (bNum: number): Promise<boolean> => {
    while (isPaused()) {
      if (shouldCancel()) return true
      emit(bNum, 'Paused')
      await sleepMs(250)
    }
    return shouldCancel()
  }

  while (!shouldCancel()) {
    const batchNum = batchesRun + 1
    if (await waitWhilePaused(batchNum)) break
    emit(batchNum, `Fetching up to ${batchSize} wallets from Sheet...`)
    const items = await sheetListForCheck({ limit: batchSize, ...(targetChain && targetChain !== 'all' ? { chain: targetChain } : {}) })
    if (shouldCancel()) break
    if (items.length === 0) return emit(batchNum, 'Completed — no more wallets to check in Sheet', { exhausted: true })

    const updatePayloads: SheetBalanceUpdateItem[] = []
    for (let i = 0; i < items.length; i += 1) {
      if (await waitWhilePaused(batchNum)) break
      const item = items[i], chainToUse = targetChain && targetChain !== 'all' ? targetChain : item.chain
      emit(batchNum, `Checking [${i + 1}/${items.length}] ${item.address}`)
      const res = await checkSingleAddress(item, chainToUse)
      if (shouldCancel()) break

      const classified = classifySheetCheckStatus(res), isOk = classified.status === 'ok', nowIso = new Date().toISOString(), symbol = res.symbol || 'ETH'
      if (isOk) {
        const ethVal = parseFloat(res.eth || '0') || 0
        if (ethVal > 0) funded += 1; else zero += 1
        updatePayloads.push({ walletId: item.walletId, address: item.address, chain: chainToUse, balance: res.eth ?? '0', symbol, lastCheckedAt: nowIso, checkStatus: 'ok' })
      } else {
        errors += 1
        // Never write 0 for failures: omit balance so existing value remains untouched
        updatePayloads.push({ walletId: item.walletId, address: item.address, chain: chainToUse, symbol, lastCheckedAt: nowIso, checkStatus: classified.status, error: classified.message ?? res.errorTooltip ?? res.status })
      }
      totalChecked += 1
      emit(batchNum, `Checked ${totalChecked} addresses`)
    }

    if (shouldCancel()) break
    if (updatePayloads.length > 0) {
      emit(batchNum, `Saving ${updatePayloads.length} balances to Sheet...`)
      await sheetUpdateBalances(updatePayloads)
    }

    try {
      const prices = await fetchCurrentPrices()
      if (prices && prices.length > 0) {
        emit(batchNum, `Updating ${prices.length} chain prices in Sheet...`)
        const priceRes = await sheetSetPrices(prices)
        if (priceRes.ok) pricesPushed += prices.length
      }
    } catch {}

    batchesRun += 1
    emit(batchNum, `Batch ${batchNum} completed`, { lastBatchCount: items.length, lastUpdatedCount: updatePayloads.length })
    if (shouldCancel()) break
    if (pauseBetweenBatchesSec > 0) {
      let pauseLeft = pauseBetweenBatchesSec
      while (pauseLeft > 0) {
        if (shouldCancel() || (await waitWhilePaused(batchNum))) break
        emit(batchNum, `Next batch in ${pauseLeft}s`)
        await sleepMs(1000)
        pauseLeft -= 1
      }
    }
  }

  return emit(batchesRun, shouldCancel() ? 'Cancelled' : 'Finished', { cancelled: shouldCancel() })
}

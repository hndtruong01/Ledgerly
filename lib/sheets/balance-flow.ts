// lib/sheets/balance-flow.ts — Sheet-mode balance checking loop over sheetListForCheck(50), RPC queue, sheetUpdateBalances, and sheetSetPrices
import { fetchMarketDataClient, getLatestMarketSnapshot } from '@/lib/market-client'
import { classifyRpcError } from '@/lib/rpc-queue'
import { evaluateWalletBalanceState, getBalanceFreshnessHours, type SheetCheckScopeMode } from '@/lib/sheets/balance-state'
import {
  sheetListForCheck,
  sheetSetPrices,
  sheetUpdateBalances,
  type SheetBalanceUpdateItem,
  type SheetCheckItem,
  type SheetCheckStatus,
  type SheetPriceItem,
} from '@/lib/sheets/client'
import { applySheetBalanceUpdateToCache } from '@/lib/sheets/owner-balance-writer'
import { updateWalletBalanceInSheetCache } from '@/lib/sheets/wallets-sync'
import { nowVietnamIsoString, toVietnamIsoString } from '@/lib/time-vn'
import type { RowBalanceState } from '@/types/wallet'
export type { SheetBalanceUpdateItem, SheetCheckItem, SheetCheckScopeMode, SheetCheckStatus }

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
  const at = snap.updatedAt ? toVietnamIsoString(snap.updatedAt) : nowVietnamIsoString()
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
  currentBatch: number; funded: number; dust: number; errors: number; zero: number; notSyncedCount: number; statusText: string
  isPaused: boolean; cancelled: boolean; exhausted: boolean; pricesPushed: number
  mode: SheetCheckScopeMode; olderThanHours: number
}

export interface RunSheetBalanceFlowOptions {
  batchSize?: number; pauseBetweenBatchesSec?: number; targetChain?: string
  mode?: SheetCheckScopeMode; olderThanHours?: number
  includeRunResults?: boolean; allowedMineAddresses?: ReadonlySet<string>
  shouldCancel: () => boolean; isPaused: () => boolean
  checkSingleAddress: (item: SheetCheckItem, chain: string) => Promise<RowBalanceState>
  fetchCurrentPrices?: () => Promise<readonly SheetPriceItem[]>
  onBatchSyncFailures?: (failedItems: readonly SheetBalanceUpdateItem[]) => void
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
    mode = 'unchecked', olderThanHours = getBalanceFreshnessHours(),
    includeRunResults = false, allowedMineAddresses,
    shouldCancel, isPaused, checkSingleAddress, fetchCurrentPrices = defaultFetchSheetPrices, onBatchSyncFailures, onProgress,
  } = options

  let totalChecked = 0, batchesRun = 0, funded = 0, dust = 0, errors = 0, zero = 0, notSyncedCount = 0, pricesPushed = 0
  const checkedWalletIds = new Set<string>()

  const emit = (
    currentBatch: number, statusText: string,
    extra: { cancelled?: boolean; exhausted?: boolean; lastBatchCount?: number; lastUpdatedCount?: number } = {},
  ): SheetBalanceFlowProgress => {
    const snap: SheetBalanceFlowProgress = {
      totalChecked, batchesRun, lastBatchCount: extra.lastBatchCount ?? 0, lastUpdatedCount: extra.lastUpdatedCount ?? 0,
      currentBatch, funded, dust, errors, zero, notSyncedCount, statusText, isPaused: Boolean(isPaused()),
      cancelled: Boolean(extra.cancelled || shouldCancel()), exhausted: Boolean(extra.exhausted), pricesPushed,
      mode, olderThanHours,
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
    emit(batchNum, `Fetching up to ${batchSize} wallets (${mode}, ${includeRunResults ? 'Mine + Run results' : 'Mine only'})...`)
    const rawItems = await sheetListForCheck({
      limit: batchSize, mode, olderThanHours, excludeIds: Array.from(checkedWalletIds),
      ...(targetChain && targetChain !== 'all' ? { chain: targetChain } : {}),
    })
    for (const r of rawItems) {
      if (!includeRunResults && allowedMineAddresses && !allowedMineAddresses.has(r.address.toLowerCase()) && !allowedMineAddresses.has(r.walletId)) {
        checkedWalletIds.add(r.walletId)
      }
    }
    const items = rawItems.filter((it) => !checkedWalletIds.has(it.walletId))
    if (shouldCancel()) break
    if (items.length === 0) return emit(batchNum, `Completed — no more (${mode}) wallets to check in Sheet`, { exhausted: true })

    const updatePayloads: SheetBalanceUpdateItem[] = []
    for (let i = 0; i < items.length; i += 1) {
      if (await waitWhilePaused(batchNum)) break
      const item = items[i], chainToUse = targetChain && targetChain !== 'all' ? targetChain : item.chain
      emit(batchNum, `Checking [${i + 1}/${items.length}] ${item.address}`)
      const res = await checkSingleAddress(item, chainToUse)
      if (shouldCancel()) break
      checkedWalletIds.add(item.walletId)

      const classified = classifySheetCheckStatus(res), isOk = classified.status === 'ok', nowIso = nowVietnamIsoString(), symbol = res.symbol || 'ETH'
      const evaluated = evaluateWalletBalanceState({ ...res, updatedAt: nowIso }, chainToUse, { freshHours: olderThanHours })
      if (isOk) {
        if (evaluated.valueClass === 'funded') funded += 1
        else if (evaluated.valueClass === 'dust') dust += 1
        else zero += 1
        const ethFormatted = res.eth ?? '0', usdtFormatted = res.usdt ?? '0', usdcFormatted = res.usdc ?? '0'
        updatePayloads.push({ walletId: item.walletId, address: item.address, chain: chainToUse, balance: ethFormatted, usdt: usdtFormatted, usdc: usdcFormatted, symbol, lastCheckedAt: nowIso, checkStatus: 'ok' })
        updateWalletBalanceInSheetCache(item.walletId, item.address, { eth: { raw: ethFormatted, formatted: ethFormatted }, usdt: { raw: usdtFormatted, formatted: usdtFormatted }, usdc: { raw: usdcFormatted, formatted: usdcFormatted }, chain: chainToUse, symbol, status: evaluated.valueClass === 'empty' ? 'zero' : 'ok', endpoint: 'sheet', blockNumber: res.blockNumber ?? null, checkedAt: nowIso })
      } else {
        errors += 1
        updatePayloads.push({ walletId: item.walletId, address: item.address, chain: chainToUse, symbol, lastCheckedAt: nowIso, checkStatus: classified.status, error: classified.message ?? res.errorTooltip ?? res.status })
        applySheetBalanceUpdateToCache({
          walletId: item.walletId, address: item.address, chain: chainToUse,
          incoming: { eth: { raw: res.eth ?? '', formatted: res.eth ?? '' }, usdt: { raw: res.usdt ?? '', formatted: res.usdt ?? '' }, usdc: { raw: res.usdc ?? '', formatted: res.usdc ?? '' }, chain: chainToUse, symbol, status: classified.status === 'rate_limited' ? 'rate_limited' : 'error', endpoint: 'sheet', blockNumber: res.blockNumber ?? null, checkedAt: nowIso, lastErrorAt: nowIso },
        })
      }
      totalChecked += 1
      emit(batchNum, `Checked ${totalChecked} addresses`)
    }

    if (shouldCancel()) break
    if (updatePayloads.length > 0) {
      emit(batchNum, `Saving ${updatePayloads.length} balances to Sheet...`)
      const writeRes = await sheetUpdateBalances(updatePayloads)
      if (!writeRes.ok || writeRes.failedCount > 0) {
        const failedKeys = new Set(writeRes.failures.flatMap((f) => [f.walletId?.toLowerCase(), f.address?.toLowerCase()]).filter((x): x is string => Boolean(x)))
        const failedBatchItems = failedKeys.size > 0
          ? updatePayloads.filter((u) => failedKeys.has(u.walletId.toLowerCase()) || (u.address ? failedKeys.has(u.address.toLowerCase()) : false))
          : updatePayloads
        notSyncedCount += failedBatchItems.length
        onBatchSyncFailures?.(failedBatchItems)
      }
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

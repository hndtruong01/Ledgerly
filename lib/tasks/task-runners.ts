// lib/tasks/task-runners.ts — Pure-boundary task batch executors for address-type-check, wallet-balance-check, and explicit Sheet checks
import { fetchAddressBalanceQueued } from '@/lib/balance-fetcher'
import { normalizeChainSlug } from '@/lib/chains/registry'
import { runSheetBalanceFlowLoop, type SheetBalanceFlowProgress, type SheetCheckItem } from '@/lib/sheets/balance-flow'
import type {
  PublicTaskAddressItem,
  SheetTaskRunConfig,
  WalletBalanceBatchPatchItem,
  WalletBalanceBatchResult,
} from '@/lib/tasks/task-manager-types'
import { hasPositiveBalance, type ChainConfig, type ChainRpcMap, type Erc20TokenConfig, type PersistedBalanceSnapshot, type RowBalanceState, type WalletStorageOrigin } from '@/types/wallet'

export type FetchBalanceItemFn = (params: {
  address: string
  chain: string
  customChains: ChainConfig[]
  tokens: Erc20TokenConfig[]
  rpcUrls: ChainRpcMap
  customRpcUrl?: string
  bypassCache?: boolean
  includeTokens?: boolean
  consumeQuota?: boolean
}) => Promise<RowBalanceState>

export type SyncBalanceRecordFn = (params: {
  id?: string | null
  chain: string
  address: string
  label?: string
  storageOrigin?: WalletStorageOrigin
  balance: PersistedBalanceSnapshot
}) => Promise<boolean>

export const runWalletBalanceBatchChunk = async (params: {
  batchIndex: number
  items: readonly PublicTaskAddressItem[]
  customChains?: ChainConfig[]
  tokens?: Erc20TokenConfig[]
  rpcUrls?: ChainRpcMap
  shouldCancel?: () => boolean
  fetchBalanceFn?: FetchBalanceItemFn
  syncBalanceFn?: SyncBalanceRecordFn
}): Promise<WalletBalanceBatchResult> => {
  const {
    batchIndex,
    items,
    customChains = [],
    tokens = [],
    rpcUrls = {},
    shouldCancel,
    fetchBalanceFn = fetchAddressBalanceQueued,
    syncBalanceFn,
  } = params

  const patchItems: WalletBalanceBatchPatchItem[] = []
  let funded = 0
  let zero = 0
  let errors = 0
  let notSyncedCount = 0

  for (const item of items) {
    if (shouldCancel?.()) break
    const normChain = normalizeChainSlug(item.chain, item.chainFamily, item.address)
    const customRpc = item.customRpcUrl?.trim() || undefined
    const effectiveRpcUrls = customRpc ? { ...(rpcUrls ?? {}), [normChain]: customRpc } : rpcUrls
    const state = await fetchBalanceFn({
      address: item.address,
      chain: normChain,
      customChains,
      tokens,
      rpcUrls: effectiveRpcUrls,
      customRpcUrl: customRpc,
      bypassCache: true,
      includeTokens: Boolean(item.includeTokens),
      consumeQuota: true,
    })

    let syncFailed = false
    if (state.snapshot && syncBalanceFn && !item.skipPersist) {
      const ok = await syncBalanceFn({
        id: item.id ?? null,
        chain: normChain,
        address: item.address,
        label: item.label,
        storageOrigin: item.storageOrigin,
        balance: state.snapshot,
      })
      if (!ok) {
        syncFailed = true
        notSyncedCount += 1
      }
    }

    const finalState: RowBalanceState = syncFailed ? { ...state, syncFailed: true } : state
    if (finalState.status === 'Rate limited' || finalState.status === 'Offline') errors += 1
    else if (hasPositiveBalance(finalState)) funded += 1
    else zero += 1

    patchItems.push({
      address: item.address,
      chain: normChain,
      ...(item.id ? { id: item.id } : {}),
      ...(item.label ? { label: item.label } : {}),
      ...(item.storageOrigin ? { storageOrigin: item.storageOrigin } : {}),
      balanceState: finalState,
      ...(syncFailed ? { syncFailed: true } : {}),
    })
  }

  return {
    type: 'wallet-balance-check',
    batchIndex,
    checkedAt: new Date().toISOString(),
    items: patchItems,
    funded,
    zero,
    errors,
    notSyncedCount,
  }
}

export const runExplicitSheetBalanceTask = async (params: {
  config: SheetTaskRunConfig
  pauseBetweenBatchesSec: number
  shouldCancel: () => boolean
  isPaused: () => boolean
  fetchSingle: (item: SheetCheckItem, chain: string) => Promise<RowBalanceState>
  onProgress: (snap: SheetBalanceFlowProgress) => void
  onBatchSyncFailures?: () => void
}): Promise<SheetBalanceFlowProgress> => {
  const { config, pauseBetweenBatchesSec, shouldCancel, isPaused, fetchSingle, onProgress, onBatchSyncFailures } = params
  return runSheetBalanceFlowLoop({
    batchSize: 50,
    pauseBetweenBatchesSec: Math.max(60, pauseBetweenBatchesSec),
    mode: config.mode,
    olderThanHours: config.olderThanHours,
    includeRunResults: config.includeRunResults,
    allowedMineAddresses: new Set(config.allowedMineAddresses),
    ...(config.targetChain && config.targetChain !== 'all' ? { targetChain: config.targetChain } : {}),
    shouldCancel,
    isPaused,
    checkSingleAddress: fetchSingle,
    onProgress,
    onBatchSyncFailures: () => onBatchSyncFailures?.(),
  })
}

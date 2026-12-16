// components/vault/use-task-balance-check.ts — Shared client hook merging live background task balances and enqueueing 50/batch balance checks
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchAddressBalanceQueued, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { getCachedWalletBalance, getHourlyChecksRemaining } from '@/lib/rpc'
import { formatTaskCompletionToast, isTaskActiveStatus } from '@/lib/tasks/task-manager-helpers'
import type { BackgroundTaskBatchResult, BackgroundTaskRecord, PublicTaskAddressItem } from '@/lib/tasks/task-manager-types'
import { useBackgroundTaskStore } from '@/store/background-tasks'
import type { ChainConfig, Erc20TokenConfig, RemoteAddressDto } from '@/types/wallet'

export const mergeLatestTaskBalance = (
  current: RowBalanceState | undefined,
  taskBal: RowBalanceState | undefined,
): RowBalanceState | undefined => {
  if (!taskBal) return current
  if (!current) return taskBal
  const curMs = current.updatedAt ? Date.parse(current.updatedAt) : Number.NaN
  const tkMs = taskBal.updatedAt ? Date.parse(taskBal.updatedAt) : Number.NaN
  if (!Number.isFinite(curMs) || !Number.isFinite(tkMs) || tkMs >= curMs) return taskBal
  return current
}

export const buildRefreshingBalance = (prev: RowBalanceState | undefined): RowBalanceState => ({
  eth: prev?.eth ?? null,
  usdt: prev?.usdt ?? null,
  usdc: prev?.usdc ?? null,
  status: prev?.status ?? 'Not checked',
  isRefreshing: true,
  errorTooltip: 'Checking via hardened RPC queue...',
  updatedAt: prev?.updatedAt ?? null,
  isStale: Boolean(prev?.eth),
  endpointUsed: prev?.endpointUsed ?? null,
  blockNumber: prev?.blockNumber ?? null,
})

export const runQueuedRowBalanceCheck = async (params: {
  rowKey: string
  address: string
  chain: string
  customChains: ChainConfig[]
  tokens: Erc20TokenConfig[]
  rpcUrls: Record<string, string>
  prevBalance: RowBalanceState | undefined
  bypassCache: boolean
  includeTokens: boolean
  setBalances: React.Dispatch<React.SetStateAction<Record<string, RowBalanceState>>>
  setRemainingChecks: React.Dispatch<React.SetStateAction<number>>
  onSnapshot?: (raw: RowBalanceState) => Promise<boolean | RemoteAddressDto | null>
}): Promise<void> => {
  const {
    rowKey, address, chain, customChains, tokens, rpcUrls, prevBalance,
    bypassCache, includeTokens, setBalances, setRemainingChecks, onSnapshot,
  } = params
  setBalances((p) => ({ ...p, [rowKey]: buildRefreshingBalance(p[rowKey]) }))
  const rawState = await fetchAddressBalanceQueued({
    address, chain, customChains, tokens, rpcUrls, prevBalance, bypassCache, includeTokens, consumeQuota: true,
  })
  const syncOk = onSnapshot ? Boolean(await onSnapshot(rawState)) : true
  setBalances((p) => ({ ...p, [rowKey]: syncOk ? rawState : { ...rawState, syncFailed: true } }))
  setRemainingChecks(getHourlyChecksRemaining())
}

export const mergeResolvedTaskBalances = <T>(params: {
  items: readonly T[]
  balances: Record<string, RowBalanceState>
  taskBalanceUpdates: Record<string, RowBalanceState>
  getEntryMeta: (item: T) => { rowKey: string; chain: string; address: string; fallback?: RowBalanceState | null }
  includeActivityMeta?: boolean
}): Record<string, RowBalanceState> => {
  const { items, balances, taskBalanceUpdates, getEntryMeta, includeActivityMeta = true } = params
  const next: Record<string, RowBalanceState> = { ...balances, ...taskBalanceUpdates }
  for (const item of items) {
    const { rowKey, chain, address, fallback } = getEntryMeta(item)
    const mergedTask = mergeLatestTaskBalance(next[rowKey], taskBalanceUpdates[rowKey])
    if (mergedTask) next[rowKey] = mergedTask
    if (!next[rowKey]) {
      const cached = getCachedWalletBalance(chain, address)
      if (cached) {
        next[rowKey] = {
          eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc,
          status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)',
          updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh,
          endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
          ...(includeActivityMeta
            ? {
                nonce: cached.entry.nonce ?? null,
                hasCode: cached.entry.hasCode ?? false,
                txCount: cached.entry.txCount ?? null,
                activityState: cached.entry.activityState,
              }
            : {}),
        }
      } else if (fallback) {
        next[rowKey] = fallback
      }
    }
  }
  return next
}

export const useTaskBalanceCheck = (params: {
  scopePrefix: string
  onBatchComplete?: (task: BackgroundTaskRecord, batch: BackgroundTaskBatchResult, toastText: string | null) => void
}): {
  taskBalanceUpdates: Record<string, RowBalanceState>
  hasActiveTask: boolean
  isEnqueueing: boolean
  enqueueCheck: (o: { label: string; scopeTag?: string; scopeSuffix?: string; addresses: PublicTaskAddressItem[] }) => Promise<boolean>
} => {
  const { scopePrefix, onBatchComplete } = params
  const onBatchRef = useRef(onBatchComplete)
  onBatchRef.current = onBatchComplete
  const taskBalanceUpdates = useBackgroundTaskStore((s) => s.latestBalanceUpdates)
  const tasks = useBackgroundTaskStore((s) => s.tasks)
  const [isEnqueueing, setIsEnqueueing] = useState<boolean>(false)

  const hasActiveTask = useMemo(
    () =>
      tasks.some(
        (t) =>
          t.type === 'wallet-balance-check' &&
          isTaskActiveStatus(t.status) &&
          t.scopeKey.startsWith(`wallet-balance-check:${scopePrefix}`),
      ),
    [tasks, scopePrefix],
  )

  useEffect(
    () =>
      useBackgroundTaskStore.getState().registerBatchCallback((task, batch) => {
        if (task.type !== 'wallet-balance-check' || !task.scopeKey.startsWith(`wallet-balance-check:${scopePrefix}`)) {
          return
        }
        const finished = task.pendingItems.length === 0 || task.status === 'done'
        onBatchRef.current?.(task, batch, finished ? formatTaskCompletionToast(task) : null)
      }),
    [scopePrefix],
  )

  const enqueueCheck = useCallback(
    async (o: { label: string; scopeTag?: string; scopeSuffix?: string; addresses: PublicTaskAddressItem[] }): Promise<boolean> => {
      if (isEnqueueing || hasActiveTask || o.addresses.length === 0) return false
      const addrPart = o.scopeSuffix ?? o.addresses.map((a) => a.address.toLowerCase()).sort().join(',')
      const scopeKey = `${scopePrefix}${o.scopeTag ? `${o.scopeTag}:` : ''}${addrPart}`
      setIsEnqueueing(true)
      try {
        const res = await useBackgroundTaskStore.getState().enqueueWalletBalanceCheck({
          label: o.label,
          scopeKey,
          addresses: o.addresses,
        })
        return res.accepted
      } finally {
        setIsEnqueueing(false)
      }
    },
    [isEnqueueing, hasActiveTask, scopePrefix],
  )

  return { taskBalanceUpdates, hasActiveTask, isEnqueueing, enqueueCheck }
}

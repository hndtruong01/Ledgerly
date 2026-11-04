// lib/addresses/paged-check-runner.ts — Managed sequential 20-item chunked balance check runner with live progress, cancellation, and hourly quota enforcement
import { getCachedWalletBalance, getHourlyChecksRemaining, HOURLY_CHECK_CAP } from '@/lib/rpc-queue'
import { hasPositiveBalance, type RowBalanceState, type UnifiedWalletRow } from '@/types/wallet'

export const MANAGED_CHECK_BATCH_SIZE = 20

export interface ManagedCheckProgress {
  total: number
  completed: number
  funded: number
  zero: number
  errors: number
  currentBatch: number
  totalBatches: number
  hourlyQuotaLeft: number
  hourlyQuotaCap: number
  cancelled?: boolean
  quotaStopped?: boolean
  waitingCooldownSec?: number
}

export interface RunManagedPagedCheckParams {
  rows: readonly UnifiedWalletRow[]
  batchSize?: number
  targetChainOverride?: string
  shouldCancel: () => boolean
  checkSingleRow: (row: UnifiedWalletRow, bypassCache?: boolean, targetChain?: string) => Promise<RowBalanceState>
  onProgress: (progress: ManagedCheckProgress) => void
}

export const executeManagedPagedCheck = async (
  params: RunManagedPagedCheckParams
): Promise<ManagedCheckProgress> => {
  const {
    rows,
    batchSize = MANAGED_CHECK_BATCH_SIZE,
    targetChainOverride,
    shouldCancel,
    checkSingleRow,
    onProgress,
  } = params

  const total = rows.length
  const effectiveBatchSize = Math.max(1, Math.min(MANAGED_CHECK_BATCH_SIZE, batchSize))
  const totalBatches = Math.max(1, Math.ceil(total / effectiveBatchSize))

  let completed = 0
  let funded = 0
  let zero = 0
  let errors = 0
  let cancelled = false
  let quotaStopped = false

  const emit = (currentBatch: number): ManagedCheckProgress => {
    const snap: ManagedCheckProgress = {
      total,
      completed,
      funded,
      zero,
      errors,
      currentBatch,
      totalBatches,
      hourlyQuotaLeft: getHourlyChecksRemaining(),
      hourlyQuotaCap: HOURLY_CHECK_CAP,
      ...(cancelled ? { cancelled: true } : {}),
      ...(quotaStopped ? { quotaStopped: true } : {}),
    }
    onProgress(snap)
    return snap
  }

  if (total === 0) {
    return emit(0)
  }

  emit(1)

  for (let offset = 0; offset < total; offset += effectiveBatchSize) {
    if (shouldCancel()) {
      cancelled = true
      break
    }

    const batchIndex = Math.floor(offset / effectiveBatchSize) + 1
    const chunk = rows.slice(offset, offset + effectiveBatchSize)

    for (const row of chunk) {
      if (shouldCancel()) {
        cancelled = true
        break
      }

      const checkChain = targetChainOverride && targetChainOverride !== 'all' ? targetChainOverride : row.chain
      const cached = getCachedWalletBalance(checkChain, row.address)
      if (!cached?.isFresh && getHourlyChecksRemaining() <= 0) {
        quotaStopped = true
        errors += 1
        completed += 1
        emit(batchIndex)
        break
      }

      const res = await checkSingleRow(row, false, checkChain)
      if (shouldCancel()) {
        cancelled = true
        break
      }

      completed += 1
      const isErr = res.status === 'Rate limited' || res.status === 'Offline'
      const isFun = !isErr && hasPositiveBalance(res)
      if (isErr) errors += 1
      else if (isFun) funded += 1
      else zero += 1

      emit(batchIndex)

      if (res.status === 'Rate limited' && getHourlyChecksRemaining() <= 0) {
        quotaStopped = true
        break
      }
    }

    if (cancelled || quotaStopped) {
      break
    }
  }

  return emit(Math.min(totalBatches, Math.ceil(Math.max(1, completed) / effectiveBatchSize)))
}

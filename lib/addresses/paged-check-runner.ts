// lib/addresses/paged-check-runner.ts — Managed sequential 50-item batch balance check runner with configurable pause (0-600s), Pause/Resume/Cancel, and no total time limit
import { getHourlyChecksRemaining, HOURLY_CHECK_CAP } from '@/lib/rpc-queue'
import { hasPositiveBalance, type RowBalanceState, type UnifiedWalletRow } from '@/types/wallet'

export const MANAGED_CHECK_BATCH_SIZE = 50
export const DEFAULT_BATCH_PAUSE_SEC = 60
export const MIN_BATCH_PAUSE_SEC = 0
export const MAX_BATCH_PAUSE_SEC = 600

export const clampBatchPauseSec = (sec: number | undefined): number => {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return DEFAULT_BATCH_PAUSE_SEC
  return Math.max(MIN_BATCH_PAUSE_SEC, Math.min(MAX_BATCH_PAUSE_SEC, Math.round(sec)))
}

export const formatBatchProgressLine = (
  checked: number,
  total: number,
  nextBatchInSec?: number,
  paused?: boolean,
): string => {
  const base = `checked ${checked} of ${total}`
  if (paused) return `${base}, paused`
  if (typeof nextBatchInSec === 'number' && nextBatchInSec > 0) {
    return `${base}, next batch in ${nextBatchInSec}s`
  }
  return base
}

export interface ManagedCheckProgress {
  total: number
  completed: number
  funded: number
  zero: number
  errors: number
  notSyncedCount: number
  currentBatch: number
  totalBatches: number
  hourlyQuotaLeft: number
  hourlyQuotaCap: number
  progressLine: string
  cancelled?: boolean
  isPaused?: boolean
  paused?: boolean
  quotaStopped?: boolean
  waitingCooldownSec?: number
}

export interface RunManagedPagedCheckParams {
  rows: readonly UnifiedWalletRow[]
  batchSize?: number
  pauseBetweenBatchesSec?: number
  targetChainOverride?: string
  customRpcUrl?: string
  shouldCancel: () => boolean
  isPaused?: () => boolean
  checkSingleRow: (
    row: UnifiedWalletRow,
    bypassCache?: boolean,
    targetChain?: string,
    customRpcUrl?: string,
  ) => Promise<RowBalanceState>
  onProgress: (progress: ManagedCheckProgress) => void
}

const waitNextTick = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

export const executeManagedPagedCheck = async (
  params: RunManagedPagedCheckParams
): Promise<ManagedCheckProgress> => {
  const {
    rows,
    batchSize = MANAGED_CHECK_BATCH_SIZE,
    pauseBetweenBatchesSec = DEFAULT_BATCH_PAUSE_SEC,
    targetChainOverride,
    customRpcUrl,
    shouldCancel,
    isPaused,
    checkSingleRow,
    onProgress,
  } = params

  const total = rows.length
  const effectiveBatchSize = Math.max(1, Math.min(MANAGED_CHECK_BATCH_SIZE, batchSize))
  const effectivePauseSec = clampBatchPauseSec(pauseBetweenBatchesSec)
  const totalBatches = Math.max(1, Math.ceil(total / effectiveBatchSize))

  let completed = 0
  let funded = 0
  let zero = 0
  let errors = 0
  let notSyncedCount = 0
  let cancelled = false

  const emit = (currentBatch: number, waitingCooldownSec?: number, paused?: boolean): ManagedCheckProgress => {
    const snap: ManagedCheckProgress = {
      total,
      completed,
      funded,
      zero,
      errors,
      notSyncedCount,
      currentBatch,
      totalBatches,
      hourlyQuotaLeft: getHourlyChecksRemaining(),
      hourlyQuotaCap: HOURLY_CHECK_CAP,
      progressLine: formatBatchProgressLine(completed, total, waitingCooldownSec, paused),
      ...(cancelled ? { cancelled: true } : {}),
      ...(paused ? { paused: true } : {}),
      ...(waitingCooldownSec !== undefined ? { waitingCooldownSec } : {}),
    }
    onProgress(snap)
    return snap
  }

  const waitWhilePaused = async (batchIndex: number, waitingCooldownSec?: number): Promise<boolean> => {
    while (isPaused && isPaused()) {
      if (shouldCancel()) {
        cancelled = true
        return true
      }
      emit(batchIndex, waitingCooldownSec, true)
      await waitNextTick(250)
    }
    return shouldCancel()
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
      if (await waitWhilePaused(batchIndex)) {
        cancelled = true
        break
      }

      const checkChain = targetChainOverride && targetChainOverride !== 'all' ? targetChainOverride : row.chain
      const res = await checkSingleRow(row, false, checkChain, customRpcUrl)
      if (shouldCancel()) {
        cancelled = true
        break
      }

      completed += 1
      if (res.syncFailed) {
        notSyncedCount += 1
      }
      const isErr = res.status === 'Rate limited' || res.status === 'Offline'
      const isFun = !isErr && hasPositiveBalance(res)
      if (isErr) errors += 1
      else if (isFun) funded += 1
      else zero += 1

      emit(batchIndex)
    }

    if (cancelled) {
      break
    }

    const hasMoreBatches = offset + effectiveBatchSize < total
    if (hasMoreBatches && effectivePauseSec > 0) {
      let remainingSec = effectivePauseSec
      while (remainingSec > 0) {
        if (shouldCancel()) {
          cancelled = true
          break
        }
        if (isPaused && isPaused()) {
          if (await waitWhilePaused(batchIndex, remainingSec)) {
            cancelled = true
            break
          }
        }
        emit(batchIndex, remainingSec, false)
        await waitNextTick(1000)
        remainingSec -= 1
      }
    }
  }

  return emit(Math.min(totalBatches, Math.ceil(Math.max(1, completed) / effectiveBatchSize)))
}

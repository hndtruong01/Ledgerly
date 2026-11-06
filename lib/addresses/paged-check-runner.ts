// lib/addresses/paged-check-runner.ts — Managed sequential 50-item batch balance check runner with configurable pause (0-600s), auto-pause + retry on rate limit, and grouped error details
import {
  classifyRpcError,
  clearAllRpcCooldowns,
  getHourlyChecksRemaining,
  HOURLY_CHECK_CAP,
  type HourlyQuotaConfig,
  resolveEffectiveHourlyCap,
  type RpcErrorCause,
} from '@/lib/rpc-queue'
import { hasPositiveBalance, type RowBalanceState, type UnifiedWalletRow } from '@/types/wallet'

export const MANAGED_CHECK_BATCH_SIZE = 50
export const DEFAULT_BATCH_PAUSE_SEC = 60
export const MIN_BATCH_PAUSE_SEC = 0
export const MAX_BATCH_PAUSE_SEC = 600
const MAX_RATE_LIMIT_BATCH_RETRIES = 3

export interface FailedAddressCheckItem {
  address: string
  label: string
  chain: string
  cause: RpcErrorCause
  statusCode: number | null
  message: string
}

export const clampBatchPauseSec = (sec: number | undefined): number => {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return DEFAULT_BATCH_PAUSE_SEC
  return Math.max(MIN_BATCH_PAUSE_SEC, Math.min(MAX_BATCH_PAUSE_SEC, Math.round(sec)))
}

export const formatBatchProgressLine = (
  checked: number,
  total: number,
  nextBatchInSec?: number,
  paused?: boolean,
  autoPausedForRateLimit?: boolean,
): string => {
  const base = `checked ${checked} of ${total}`
  if (paused) return `${base}, paused`
  if (autoPausedForRateLimit && typeof nextBatchInSec === 'number' && nextBatchInSec > 0) {
    return `${base}, rate limited — auto-paused, retrying batch in ${nextBatchInSec}s`
  }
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
  hourlyQuotaUnlimited?: boolean
  progressLine: string
  cancelled?: boolean
  isPaused?: boolean
  paused?: boolean
  quotaStopped?: boolean
  waitingCooldownSec?: number
  autoPausedForRateLimit?: boolean
  failedItems?: FailedAddressCheckItem[]
  errorsByCause?: Record<RpcErrorCause, FailedAddressCheckItem[]>
}

export interface RunManagedPagedCheckParams {
  rows: readonly UnifiedWalletRow[]
  batchSize?: number
  pauseBetweenBatchesSec?: number
  targetChainOverride?: string
  customRpcUrl?: string
  hourlyQuotaCapOverride?: HourlyQuotaConfig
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
    hourlyQuotaCapOverride,
    shouldCancel,
    isPaused,
    checkSingleRow,
    onProgress,
  } = params

  const total = rows.length
  const effectiveBatchSize = Math.max(1, Math.min(MANAGED_CHECK_BATCH_SIZE, batchSize))
  const effectivePauseSec = clampBatchPauseSec(pauseBetweenBatchesSec)
  const totalBatches = Math.max(1, Math.ceil(total / effectiveBatchSize))
  const quotaOpts = { customRpcUrl, customCap: hourlyQuotaCapOverride }

  let completed = 0, funded = 0, zero = 0, errors = 0, notSyncedCount = 0, cancelled = false
  const failedItems: FailedAddressCheckItem[] = []
  const errorsByCause: Record<RpcErrorCause, FailedAddressCheckItem[]> = { rate_limited: [], timeout: [], bad_rpc: [] }

  const emit = (currentBatch: number, waitingCooldownSec?: number, paused?: boolean, autoPausedForRateLimit?: boolean): ManagedCheckProgress => {
    const resolvedCap = resolveEffectiveHourlyCap(quotaOpts)
    const isUnlimited = resolvedCap === 'unlimited'
    const snap: ManagedCheckProgress = {
      total, completed, funded, zero, errors, notSyncedCount, currentBatch, totalBatches,
      hourlyQuotaLeft: getHourlyChecksRemaining(quotaOpts),
      hourlyQuotaCap: isUnlimited ? HOURLY_CHECK_CAP : resolvedCap,
      hourlyQuotaUnlimited: isUnlimited,
      progressLine: formatBatchProgressLine(completed, total, waitingCooldownSec, paused, autoPausedForRateLimit),
      failedItems: [...failedItems],
      errorsByCause: {
        rate_limited: [...errorsByCause.rate_limited],
        timeout: [...errorsByCause.timeout],
        bad_rpc: [...errorsByCause.bad_rpc],
      },
      ...(cancelled ? { cancelled: true } : {}),
      ...(paused ? { paused: true, isPaused: true } : {}),
      ...(autoPausedForRateLimit ? { autoPausedForRateLimit: true } : {}),
      ...(waitingCooldownSec !== undefined ? { waitingCooldownSec } : {}),
    }
    onProgress(snap)
    return snap
  }

  const waitWhilePaused = async (batchIndex: number, waitingCooldownSec?: number): Promise<boolean> => {
    while (isPaused && isPaused()) {
      if (shouldCancel()) { cancelled = true; return true }
      emit(batchIndex, waitingCooldownSec, true)
      await waitNextTick(250)
    }
    return shouldCancel()
  }

  if (total === 0) return emit(0)
  emit(1)

  for (let offset = 0; offset < total; offset += effectiveBatchSize) {
    if (shouldCancel()) { cancelled = true; break }
    const batchIndex = Math.floor(offset / effectiveBatchSize) + 1
    const chunk = rows.slice(offset, offset + effectiveBatchSize)
    let rowIdx = 0
    let batchRateLimitRetries = 0

    while (rowIdx < chunk.length) {
      if (await waitWhilePaused(batchIndex)) { cancelled = true; break }
      const row = chunk[rowIdx]
      const checkChain = targetChainOverride && targetChainOverride !== 'all' ? targetChainOverride : row.chain
      const res = await checkSingleRow(row, batchRateLimitRetries > 0, checkChain, customRpcUrl)
      if (shouldCancel()) { cancelled = true; break }

      const errDetails = classifyRpcError(res.errorTooltip ?? '')
      const isRateLimited = res.status === 'Rate limited' || (res.status === 'Offline' && errDetails.cause === 'rate_limited')

      if (isRateLimited && batchRateLimitRetries < MAX_RATE_LIMIT_BATCH_RETRIES) {
        batchRateLimitRetries += 1
        let remSec = effectivePauseSec > 0 ? effectivePauseSec : DEFAULT_BATCH_PAUSE_SEC
        while (remSec > 0) {
          if (shouldCancel()) { cancelled = true; break }
          if (isPaused && isPaused() && (await waitWhilePaused(batchIndex, remSec))) { cancelled = true; break }
          emit(batchIndex, remSec, false, true)
          await waitNextTick(1000)
          remSec -= 1
        }
        clearAllRpcCooldowns()
        if (cancelled) break
        continue
      }

      rowIdx += 1
      completed += 1
      if (res.syncFailed) notSyncedCount += 1
      const isErr = res.status === 'Rate limited' || res.status === 'Offline'
      const isFun = !isErr && hasPositiveBalance(res)
      if (isErr) {
        errors += 1
        const item: FailedAddressCheckItem = {
          address: row.address, label: row.label, chain: checkChain,
          cause: isRateLimited ? 'rate_limited' : errDetails.cause,
          statusCode: errDetails.statusCode, message: errDetails.message,
        }
        failedItems.push(item)
        errorsByCause[item.cause].push(item)
      } else if (isFun) funded += 1
      else zero += 1
      emit(batchIndex)
    }

    if (cancelled) break
    if (offset + effectiveBatchSize < total && effectivePauseSec > 0) {
      let remSec = effectivePauseSec
      while (remSec > 0) {
        if (shouldCancel()) { cancelled = true; break }
        if (isPaused && isPaused() && (await waitWhilePaused(batchIndex, remSec))) { cancelled = true; break }
        emit(batchIndex, remSec, false)
        await waitNextTick(1000)
        remSec -= 1
      }
    }
  }

  return emit(Math.min(totalBatches, Math.ceil(Math.max(1, completed) / effectiveBatchSize)))
}

// lib/addresses/type-check-while-adding.ts — Per-batch-50 address type checker using the hardened RPC queue and inter-batch pause; never blocks add (saves "Unchecked" on failure)
import { classify, isActionableChainAddress } from '@/lib/address-type'
import {
  clampBatchPauseSec,
  DEFAULT_BATCH_PAUSE_SEC,
  formatBatchProgressLine,
  MANAGED_CHECK_BATCH_SIZE,
} from '@/lib/addresses/paged-check-runner'
import { normalizeChainSlug } from '@/lib/chains/registry'
import { enqueueBalanceRequest } from '@/lib/rpc-queue'
import type { ChainRpcMap, StoredContractType } from '@/types/wallet'

export interface TypeCheckWhileAddingProgress {
  completed: number
  total: number
  currentBatch: number
  totalBatches: number
  waitingSec: number
  progressLine: string
}

export interface TypeCheckItemResult {
  address: string
  chain: string
  contractType: StoredContractType
  chainTypes: Record<string, StoredContractType>
}

const waitMs = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

export const checkSingleAddressTypeQueued = async (
  address: string,
  chain: string,
  userRpcMap?: ChainRpcMap,
): Promise<TypeCheckItemResult> => {
  const normChain = normalizeChainSlug(chain, undefined, address)
  if (!isActionableChainAddress(address, normChain)) {
    return {
      address,
      chain: normChain,
      contractType: 'Unchecked',
      chainTypes: { [normChain]: 'Unchecked' },
    }
  }
  try {
    const res = await enqueueBalanceRequest(() =>
      classify(address, normChain, { userRpcMap }),
    )
    const contractType: StoredContractType = res.kind
    return {
      address,
      chain: normChain,
      contractType,
      chainTypes: { [normChain]: contractType },
    }
  } catch {
    return {
      address,
      chain: normChain,
      contractType: 'Unchecked',
      chainTypes: { [normChain]: 'Unchecked' },
    }
  }
}

export const runTypeCheckWhileAdding = async (params: {
  items: ReadonlyArray<{ address: string; chain: string }>
  pauseBetweenBatchesSec?: number
  userRpcMap?: ChainRpcMap
  shouldCancel?: () => boolean
  onProgress?: (progress: TypeCheckWhileAddingProgress) => void
}): Promise<Map<string, TypeCheckItemResult>> => {
  const { pauseBetweenBatchesSec = DEFAULT_BATCH_PAUSE_SEC, userRpcMap, shouldCancel, onProgress } = params
  const items = params.items.filter((item) => isActionableChainAddress(item.address, item.chain))
  const total = items.length
  const batchSize = MANAGED_CHECK_BATCH_SIZE
  const totalBatches = Math.max(1, Math.ceil(total / batchSize))
  const effectivePauseSec = clampBatchPauseSec(pauseBetweenBatchesSec)
  const resultMap = new Map<string, TypeCheckItemResult>()

  let completed = 0
  const emit = (currentBatch: number, waitingSec: number): void => {
    onProgress?.({
      completed,
      total,
      currentBatch,
      totalBatches,
      waitingSec,
      progressLine: formatBatchProgressLine(completed, total, waitingSec),
    })
  }

  if (total === 0) {
    emit(0, 0)
    return resultMap
  }

  emit(1, 0)

  for (let offset = 0; offset < total; offset += batchSize) {
    if (shouldCancel?.()) break
    const batchIdx = Math.floor(offset / batchSize) + 1
    const chunk = items.slice(offset, offset + batchSize)

    for (const item of chunk) {
      if (shouldCancel?.()) break
      const res = await checkSingleAddressTypeQueued(item.address, item.chain, userRpcMap)
      const key = `${item.chain.toLowerCase()}:${item.address.trim().toLowerCase()}`
      resultMap.set(key, res)
      completed += 1
      emit(batchIdx, 0)
    }

    const hasNextBatch = offset + batchSize < total
    if (hasNextBatch && effectivePauseSec > 0 && !shouldCancel?.()) {
      let rem = effectivePauseSec
      while (rem > 0) {
        if (shouldCancel?.()) break
        emit(batchIdx, rem)
        await waitMs(1000)
        rem -= 1
      }
    }
  }

  return resultMap
}

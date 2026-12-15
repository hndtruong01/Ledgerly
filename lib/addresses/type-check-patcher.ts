// lib/addresses/type-check-patcher.ts — Batch classification runner + PATCH /api/addresses updater (never calls Google Sheets)
import { classifyBatch, type AddressClassification } from '@/lib/address-type'
import type {
  PublicTaskAddressItem,
  TypeCheckBatchPatchItem,
  TypeCheckBatchResult,
} from '@/lib/tasks/task-manager-types'
import { normalizeChainSlug } from '@/lib/chains/registry'
import type { ChainRpcMap } from '@/types/wallet'

export interface PatchBatchOptions {
  customFetch?: typeof fetch
  concurrency?: number
}

export interface PatchBatchSummary {
  attempted: number
  patched: number
  failed: number
}

const DEFAULT_PATCH_CONCURRENCY = 5

export const runTypeCheckBatchChunk = async (params: {
  batchIndex: number
  chain: string
  items: readonly PublicTaskAddressItem[]
  userRpcMap?: ChainRpcMap
  classifyFn?: typeof classifyBatch
}): Promise<TypeCheckBatchResult> => {
  const { batchIndex, chain, items, userRpcMap, classifyFn = classifyBatch } = params
  const classifications: Record<string, AddressClassification> = await classifyFn(
    items.map((it) => it.address),
    chain,
    { max: 50, userRpcMap },
  )
  const patchItems: TypeCheckBatchPatchItem[] = items.map((item) => {
    const found = classifications[item.address.trim().toLowerCase()]
    return {
      address: item.address,
      chain,
      ...(item.id ? { id: item.id } : {}),
      contractType: found?.kind ?? 'Unchecked',
      displayLabel: found?.displayLabel ?? 'Unchecked',
    }
  })
  return {
    type: 'address-type-check',
    batchIndex,
    chain,
    checkedAt: new Date().toISOString(),
    items: patchItems,
    classifications,
  }
}

export const patchSavedAddressTypesBatch = async (
  items: readonly TypeCheckBatchPatchItem[],
  options?: PatchBatchOptions,
): Promise<PatchBatchSummary> => {
  if (items.length === 0) return { attempted: 0, patched: 0, failed: 0 }
  const fetchFn = options?.customFetch ?? (typeof fetch === 'function' ? fetch : undefined)
  if (!fetchFn) return { attempted: items.length, patched: 0, failed: items.length }

  const concurrency = Math.max(1, Math.min(10, options?.concurrency ?? DEFAULT_PATCH_CONCURRENCY))
  let patched = 0
  let failed = 0
  let cursor = 0

  const worker = async (): Promise<void> => {
    while (cursor < items.length) {
      const idx = cursor
      cursor += 1
      const item = items[idx]
      if (!item) continue
      const normChain = normalizeChainSlug(item.chain, undefined, item.address)
      try {
        const res = await fetchFn('/api/addresses', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(item.id ? { id: item.id } : {}),
            address: item.address.trim(),
            chain: normChain,
            contractType: item.contractType,
            chainTypes: { [normChain]: item.contractType },
          }),
        })
        if (res.ok) patched += 1
        else failed += 1
      } catch {
        failed += 1
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()))
  return { attempted: items.length, patched, failed }
}

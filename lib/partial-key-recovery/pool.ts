// lib/partial-key-recovery/pool.ts — Dedicated worker pool orchestrator for parallel sharded Partial Key Recovery searches
import { saveCanonicalWalletRecord } from '../canonical-wallet-save'
import { writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
import { createRecoveryShards } from './sharding'
import type { KeyGranularity, KeyRecoveryShard } from './types'
import { runPartialKeyRecoverySearch } from './worker-runner'
import type { PartialKeyRecoveryWorkerMessage } from './worker-types'

export interface PartialKeyRecoveryPoolOptions {
  readonly template: string
  readonly granularity: KeyGranularity
  readonly workerCount: number
  readonly targetAddress?: string
  readonly savedOffsets?: readonly bigint[]
  readonly onProgress?: (shardIndex: number, tested: number, offset: bigint, rate: number) => void
  readonly onMatch?: (shardIndex: number, foundKey: string, derivedAddress: string, index: bigint) => void
  readonly onFinished?: (allFound: boolean, totalTested: number) => void
  readonly onError?: (message: string) => void
}

export interface PartialKeyRecoveryPoolHandle {
  readonly shards: readonly KeyRecoveryShard[]
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
  readonly getCurrentOffsets: () => bigint[]
}

export const startPartialKeyRecoveryPool = (
  options: PartialKeyRecoveryPoolOptions,
): PartialKeyRecoveryPoolHandle => {
  const {
    template,
    granularity,
    workerCount,
    targetAddress,
    savedOffsets,
    onProgress,
    onMatch,
    onFinished,
    onError,
  } = options

  // For pure verification & synchronous simulation (or fallback when Workers are restricted),
  // we use concurrent async execution over shards.
  const tempParsed = runPartialKeyRecoverySearch as unknown
  void tempParsed

  let isStopped = false
  let isPaused = false
  const activeOffsets: bigint[] = []

  // Create shards
  // We need total combinations first
  import('./template').then(({ parseKeyTemplate }) => {
    const parsed = parseKeyTemplate(template, granularity)
    if (!parsed.isValid) {
      onError?.(parsed.error ?? 'Invalid template')
      return
    }

    const shards = createRecoveryShards(parsed.totalCombinations, Math.max(1, workerCount))
    for (let i = 0; i < shards.length; i += 1) {
      const sh = shards[i]
      activeOffsets[i] = savedOffsets?.[i] ?? sh?.startIndex ?? BigInt(0)
    }

    let finishedCount = 0
    let totalTested = 0
    let anyFound = false
    let hasFinished = false

    const handleCompletion = (tested: number, found: boolean): void => {
      if (hasFinished) return
      finishedCount += 1
      totalTested += tested
      if (found) anyFound = true
      if (finishedCount === shards.length || anyFound) {
        hasFinished = true
        isStopped = true
        onFinished?.(anyFound, totalTested)
      }
    }

    shards.forEach((shard, idx) => {
      const startOff = activeOffsets[idx] ?? shard.startIndex
      const postMsg = (msg: PartialKeyRecoveryWorkerMessage): void => {
        if (isStopped && msg.type !== 'match') return
        if (msg.type === 'progress') {
          activeOffsets[idx] = BigInt(msg.currentOffset)
          onProgress?.(msg.shardIndex, msg.testedCount, BigInt(msg.currentOffset), msg.ratePerSec)
        } else if (msg.type === 'match') {
          anyFound = true
          activeOffsets[idx] = BigInt(msg.index)
          try {
            void saveCanonicalWalletRecord({
              label: `Recovered Shard #${shard.shardIndex + 1}`,
              chain: 'ethereum',
              chainFamily: 'evm',
              address: msg.derivedAddress,
              type: 'key',
              privateKey: msg.foundKey,
              derivationPath: 'partial-key-recovery',
              actionType: 'manual-save',
              skipRemoteSync: false,
            })
          } catch { /* ignore */ }
          onMatch?.(msg.shardIndex, msg.foundKey, msg.derivedAddress, BigInt(msg.index))
          handleCompletion(msg.testedCount, true)
        } else if (msg.type === 'finished') {
          activeOffsets[idx] = BigInt(msg.finalOffset)
          handleCompletion(msg.testedCount, msg.found)
        } else if (msg.type === 'error') {
          onError?.(msg.message)
        }
      }

      // Run asynchronously without blocking event loop
      setTimeout(() => {
        if (isStopped) return
        runPartialKeyRecoverySearch(
          {
            template,
            granularity,
            shard,
            startOffset: startOff,
            targetAddress,
          },
          postMsg,
        )
      }, 10)
    })
  })

  return {
    shards: [],
    pause: () => { isPaused = true },
    resume: () => { isPaused = false },
    stop: () => { isStopped = true },
    getCurrentOffsets: () => [...activeOffsets],
  }
}

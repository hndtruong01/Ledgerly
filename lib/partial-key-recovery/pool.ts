// lib/partial-key-recovery/pool.ts — Web Worker pool orchestrator for both Batched-Affine Linear and Pollard's Kangaroo solvers
import { createKangarooSession, type KangarooSessionHandle } from './kangaroo-coordinator'
import { findContiguousBlankRange } from './kangaroo-math'
import { parseKeyTemplate } from './key-template'
import type { KeyGranularity, KeyRecoveryShard } from './recovery-types'
import { createRecoveryShards } from './sharding'
import type { PartialKeyWorkerCommand } from './worker'
import { runPartialKeyRecoverySearch } from './worker-runner'
import type { PartialKeyRecoveryLogSample, PartialKeyRecoveryWorkerMessage } from './worker-types'

export interface PartialKeyRecoveryPoolOptions {
  readonly template: string
  readonly granularity: KeyGranularity
  readonly workerCount: number
  readonly targetAddress?: string
  readonly targetPublicKey?: string
  readonly matchAddresses?: readonly string[]
  readonly savedOffsets?: readonly bigint[]
  readonly spawnWorker?: () => Worker
  readonly onProgress?: (
    shardIndex: number,
    tested: number,
    offset: bigint,
    rate: number,
    latestSample?: PartialKeyRecoveryLogSample,
  ) => void
  readonly onKangarooProgress?: (totalJumps: number, ratePerSec: number, dpCount: number) => void
  readonly onMatch?: (shardIndex: number, foundKey: string, derivedAddress: string, index: bigint) => void
  readonly onFinished?: (allFound: boolean, totalTested: number) => void
  readonly onError?: (message: string) => void
}

export interface PartialKeyRecoveryPoolHandle {
  readonly shards: readonly KeyRecoveryShard[]
  readonly isKangaroo: boolean
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
  readonly getCurrentOffsets: () => bigint[]
}

const createDefaultWorker = (): Worker | null => {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') return null
  try {
    return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return null
  }
}

export const startPartialKeyRecoveryPool = (
  options: PartialKeyRecoveryPoolOptions,
): PartialKeyRecoveryPoolHandle => {
  const {
    template, granularity, workerCount, targetAddress, targetPublicKey, matchAddresses,
    savedOffsets, spawnWorker, onProgress, onKangarooProgress, onMatch, onFinished, onError,
  } = options

  const parsed = parseKeyTemplate(template, granularity)
  if (!parsed.isValid) {
    setTimeout(() => onError?.(parsed.error ?? 'Invalid template'), 0)
    return { shards: [], isKangaroo: false, pause: () => {}, resume: () => {}, stop: () => {}, getCurrentOffsets: () => [] }
  }

  const contiguousRange = findContiguousBlankRange(parsed)
  const isKangaroo = Boolean(targetPublicKey?.trim() && contiguousRange.isContiguous)
  const shards = createRecoveryShards(parsed.totalCombinations, Math.max(1, workerCount))
  const activeOffsets: bigint[] = shards.map((sh, i) => savedOffsets?.[i] ?? sh.startIndex)
  const shardTested: number[] = shards.map(() => 0)
  const workers: Worker[] = []
  let isStopped = false, hasFinished = false, finishedCount = 0, anyFound = false

  const terminateAll = (): void => {
    for (const w of workers) {
      try { w.postMessage({ type: 'stop' } satisfies PartialKeyWorkerCommand); w.terminate() } catch { /* ignore */ }
    }
  }

  let kangarooSession: KangarooSessionHandle | null = null
  if (isKangaroo && targetPublicKey) {
    kangarooSession = createKangarooSession({
      targetPublicKey: targetPublicKey.trim(),
      range: contiguousRange,
      workerCount: Math.max(1, workerCount),
      onProgress: (jumps, rate, dpCount) => onKangarooProgress?.(jumps, rate, dpCount),
      onMatch: (foundKey, derivedAddress) => {
        anyFound = true
        onMatch?.(0, foundKey, derivedAddress, BigInt(0))
      },
      onFinished: (found) => {
        hasFinished = true; isStopped = true; terminateAll()
        onFinished?.(found, shardTested.reduce((a, b) => a + b, 0))
      },
      onError,
    })
  }

  const completeLinearShard = (idx: number, tested: number, found: boolean): void => {
    if (hasFinished) return
    finishedCount += 1
    shardTested[idx] = tested
    if (found) anyFound = true
    if (finishedCount === shards.length || (anyFound && Boolean(targetAddress?.trim()))) {
      hasFinished = true; isStopped = true; terminateAll()
      onFinished?.(anyFound, shardTested.reduce((acc, n) => acc + n, 0))
    }
  }

  const handleMessage = (idx: number, msg: PartialKeyRecoveryWorkerMessage): void => {
    if (isStopped && msg.type !== 'match') return
    if (kangarooSession) {
      const resolved = kangarooSession.handleWorkerMessage(idx, msg)
      if (resolved && !hasFinished) {
        hasFinished = true; isStopped = true; terminateAll()
      }
      return
    }

    if (msg.type === 'progress') {
      activeOffsets[idx] = BigInt(msg.currentOffset)
      shardTested[idx] = msg.testedCount
      onProgress?.(msg.shardIndex, msg.testedCount, BigInt(msg.currentOffset), msg.ratePerSec, msg.latestSample)
    } else if (msg.type === 'match') {
      anyFound = true
      activeOffsets[idx] = BigInt(msg.index)
      onMatch?.(msg.shardIndex, msg.foundKey, msg.derivedAddress, BigInt(msg.index))
      if (targetAddress?.trim()) completeLinearShard(idx, msg.testedCount, true)
    } else if (msg.type === 'finished') {
      activeOffsets[idx] = BigInt(msg.finalOffset)
      completeLinearShard(idx, msg.testedCount, msg.found)
    } else if (msg.type === 'error') {
      onError?.(msg.message)
    }
  }

  const kangarooCmds = kangarooSession?.getCommands() ?? []

  shards.forEach((shard, idx) => {
    const startOff = activeOffsets[idx] ?? shard.startIndex
    const worker = spawnWorker ? spawnWorker() : createDefaultWorker()
    if (worker) {
      workers.push(worker)
      worker.onmessage = (ev: MessageEvent<PartialKeyRecoveryWorkerMessage>) => handleMessage(idx, ev.data)
      worker.onerror = (err: ErrorEvent) => onError?.(err.message || 'Recovery worker failure')
      if (isKangaroo && kangarooCmds[idx]) {
        worker.postMessage(kangarooCmds[idx])
      } else {
        worker.postMessage({
          type: 'start', template, granularity, shardIndex: shard.shardIndex, totalShards: shard.totalShards,
          startIndex: shard.startIndex.toString(), endIndex: shard.endIndex.toString(), startOffset: startOff.toString(),
          ...(targetAddress?.trim() ? { targetAddress: targetAddress.trim() } : {}),
          ...(matchAddresses?.length ? { matchAddresses } : {}),
        } satisfies PartialKeyWorkerCommand)
      }
    } else {
      setTimeout(() => {
        if (!isStopped) {
          runPartialKeyRecoverySearch(
            { template, granularity, shard, startOffset: startOff, targetAddress, matchAddresses },
            (m) => handleMessage(idx, m),
          )
        }
      }, 10)
    }
  })

  return {
    shards,
    isKangaroo,
    pause: () => {
      workers.forEach((w) => w.postMessage({ type: 'pause' } satisfies PartialKeyWorkerCommand))
    },
    resume: () => {
      workers.forEach((w) => w.postMessage({ type: 'resume' } satisfies PartialKeyWorkerCommand))
    },
    stop: () => {
      isStopped = true
      kangarooSession?.stop()
      terminateAll()
    },
    getCurrentOffsets: () => [...activeOffsets],
  }
}

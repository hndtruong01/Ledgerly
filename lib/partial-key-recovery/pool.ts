// lib/partial-key-recovery/pool.ts — Dedicated Web Worker pool orchestrator for sharded Partial Key Recovery
import { saveCanonicalWalletRecord } from '../canonical-wallet-save'
import { createRecoveryShards } from './sharding'
import { parseKeyTemplate } from './key-template'
import type { KeyGranularity, KeyRecoveryShard } from './recovery-types'
import type { PartialKeyWorkerCommand } from './worker'
import { runPartialKeyRecoverySearch } from './worker-runner'
import type { PartialKeyRecoveryWorkerMessage } from './worker-types'

export interface PartialKeyRecoveryPoolOptions {
  readonly template: string
  readonly granularity: KeyGranularity
  readonly workerCount: number
  readonly targetAddress?: string
  readonly matchAddresses?: readonly string[]
  readonly savedOffsets?: readonly bigint[]
  readonly spawnWorker?: () => Worker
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
    template, granularity, workerCount, targetAddress, matchAddresses, savedOffsets,
    spawnWorker, onProgress, onMatch, onFinished, onError,
  } = options

  const parsed = parseKeyTemplate(template, granularity)
  if (!parsed.isValid) {
    setTimeout(() => onError?.(parsed.error ?? 'Invalid template'), 0)
    return { shards: [], pause: () => {}, resume: () => {}, stop: () => {}, getCurrentOffsets: () => [] }
  }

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

  const completeShard = (idx: number, tested: number, found: boolean): void => {
    if (hasFinished) return
    finishedCount += 1
    shardTested[idx] = tested
    if (found) anyFound = true
    if (finishedCount === shards.length || (anyFound && Boolean(targetAddress?.trim()))) {
      hasFinished = true
      isStopped = true
      terminateAll()
      onFinished?.(anyFound, shardTested.reduce((acc, n) => acc + n, 0))
    }
  }

  const handleMessage = (shard: KeyRecoveryShard, idx: number, msg: PartialKeyRecoveryWorkerMessage): void => {
    if (isStopped && msg.type !== 'match') return
    if (msg.type === 'progress') {
      activeOffsets[idx] = BigInt(msg.currentOffset)
      shardTested[idx] = msg.testedCount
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
      } catch { /* ignore in test/offline mode */ }
      onMatch?.(msg.shardIndex, msg.foundKey, msg.derivedAddress, BigInt(msg.index))
      if (targetAddress?.trim()) completeShard(idx, msg.testedCount, true)
    } else if (msg.type === 'finished') {
      activeOffsets[idx] = BigInt(msg.finalOffset)
      completeShard(idx, msg.testedCount, msg.found)
    } else if (msg.type === 'error') {
      onError?.(msg.message)
    }
  }

  shards.forEach((shard, idx) => {
    const startOff = activeOffsets[idx] ?? shard.startIndex
    const worker = spawnWorker ? spawnWorker() : createDefaultWorker()
    if (worker) {
      workers.push(worker)
      worker.onmessage = (ev: MessageEvent<PartialKeyRecoveryWorkerMessage>) => handleMessage(shard, idx, ev.data)
      worker.onerror = (err: ErrorEvent) => onError?.(err.message || 'Recovery worker failure')
      const cmd: PartialKeyWorkerCommand = {
        type: 'start', template, granularity, shardIndex: shard.shardIndex, totalShards: shard.totalShards,
        startIndex: shard.startIndex.toString(), endIndex: shard.endIndex.toString(), startOffset: startOff.toString(),
        ...(targetAddress?.trim() ? { targetAddress: targetAddress.trim() } : {}),
        ...(matchAddresses?.length ? { matchAddresses } : {}),
      }
      worker.postMessage(cmd)
    } else {
      setTimeout(() => {
        if (!isStopped) {
          runPartialKeyRecoverySearch({ template, granularity, shard, startOffset: startOff, targetAddress }, (m) => handleMessage(shard, idx, m))
        }
      }, 10)
    }
  })

  return {
    shards,
    pause: () => workers.forEach((w) => w.postMessage({ type: 'pause' } satisfies PartialKeyWorkerCommand)),
    resume: () => workers.forEach((w) => w.postMessage({ type: 'resume' } satisfies PartialKeyWorkerCommand)),
    stop: () => { isStopped = true; terminateAll() },
    getCurrentOffsets: () => [...activeOffsets],
  }
}

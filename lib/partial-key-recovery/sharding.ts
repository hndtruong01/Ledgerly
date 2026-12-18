// lib/partial-key-recovery/sharding.ts — Partition combination space into contiguous non-overlapping shards for worker distribution
import type { KeyRecoveryShard } from './recovery-types'

const ZERO_BIGINT = BigInt(0)

export const createRecoveryShards = (
  totalCombinations: bigint,
  requestedShardCount: number,
): KeyRecoveryShard[] => {
  if (requestedShardCount < 1) {
    throw new RangeError(
      `Shard count must be at least 1 (got ${requestedShardCount})`,
    )
  }
  if (totalCombinations < ZERO_BIGINT) {
    throw new RangeError(
      `Total combinations cannot be negative (${totalCombinations})`,
    )
  }
  if (totalCombinations === ZERO_BIGINT) {
    return []
  }

  const effectiveShardCount =
    totalCombinations < BigInt(requestedShardCount)
      ? Number(totalCombinations)
      : requestedShardCount

  const shards: KeyRecoveryShard[] = []
  const countBigInt = BigInt(effectiveShardCount)

  for (let s = 0; s < effectiveShardCount; s += 1) {
    const startIndex = (BigInt(s) * totalCombinations) / countBigInt
    const endIndex = (BigInt(s + 1) * totalCombinations) / countBigInt
    shards.push({
      shardIndex: s,
      totalShards: effectiveShardCount,
      startIndex,
      endIndex,
      totalKeys: endIndex - startIndex,
    })
  }

  return shards
}

export const findShardForIndex = (
  index: bigint,
  shards: readonly KeyRecoveryShard[],
): KeyRecoveryShard | undefined => {
  for (const shard of shards) {
    if (index >= shard.startIndex && index < shard.endIndex) {
      return shard
    }
  }
  return undefined
}

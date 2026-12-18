// lib/partial-key-recovery/cursor.ts — Resumable cursor tracking progress within a shard from an exact saved offset
import type { KeyRecoveryCursor, KeyRecoveryShard } from './recovery-types'

const ONE_BIGINT = BigInt(1)

export const createRecoveryCursor = (
  shard: KeyRecoveryShard,
  savedOffset?: bigint,
): KeyRecoveryCursor => {
  const currentOffset = savedOffset !== undefined ? savedOffset : shard.startIndex

  if (currentOffset < shard.startIndex || currentOffset > shard.endIndex) {
    throw new RangeError(
      `Saved offset ${currentOffset} is out of shard range [${shard.startIndex}, ${shard.endIndex}]`,
    )
  }

  const evaluatedCount = currentOffset - shard.startIndex
  const isExhausted = currentOffset >= shard.endIndex

  return {
    shardIndex: shard.shardIndex,
    startIndex: shard.startIndex,
    endIndex: shard.endIndex,
    currentOffset,
    evaluatedCount,
    isExhausted,
  }
}

export const advanceRecoveryCursor = (
  cursor: KeyRecoveryCursor,
  stepCount: bigint = ONE_BIGINT,
): KeyRecoveryCursor => {
  if (stepCount < ONE_BIGINT) {
    throw new RangeError(`stepCount must be at least 1 (got ${stepCount})`)
  }

  const nextOffset =
    cursor.currentOffset + stepCount > cursor.endIndex
      ? cursor.endIndex
      : cursor.currentOffset + stepCount

  const evaluatedCount = nextOffset - cursor.startIndex
  const isExhausted = nextOffset >= cursor.endIndex

  return {
    shardIndex: cursor.shardIndex,
    startIndex: cursor.startIndex,
    endIndex: cursor.endIndex,
    currentOffset: nextOffset,
    evaluatedCount,
    isExhausted,
  }
}

export const getNextKeyIndex = (cursor: KeyRecoveryCursor): bigint | null => {
  if (cursor.isExhausted || cursor.currentOffset >= cursor.endIndex) {
    return null
  }
  return cursor.currentOffset
}

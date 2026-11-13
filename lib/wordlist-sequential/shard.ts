// lib/wordlist-sequential/shard.ts — Non-overlapping contiguous BigInt range sharding and checkpoint normalization
import { total } from './cursor'
import type { SequentialShardCheckpoint, SequentialShardRange, SequentialWordCount } from './types'

const ZERO = BigInt(0)
const ONE = BigInt(1)

export const parseNonNegativeBigInt = (raw: string | number | bigint | null | undefined, fallback: bigint = ZERO): bigint => {
  if (typeof raw === 'bigint') return raw >= ZERO ? raw : fallback
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return fallback
    return BigInt(Math.floor(raw))
  }
  if (typeof raw !== 'string') return fallback
  const clean = raw.trim()
  if (!/^\d+$/.test(clean)) return fallback
  try {
    const parsed = BigInt(clean)
    return parsed >= ZERO ? parsed : fallback
  } catch {
    return fallback
  }
}

export const clampCursorToSpace = (cursor: bigint, wordCount: SequentialWordCount): bigint => {
  const maxTotal = total(wordCount)
  if (cursor < ZERO) return ZERO
  if (cursor > maxTotal) return maxTotal
  return cursor
}

/**
 * Splits [startCursor, endExclusive) evenly across workerCount workers into strictly non-overlapping contiguous ranges.
 */
export const computeWorkerShardRanges = (
  startCursor: bigint,
  endExclusive: bigint,
  workerCount: number,
): SequentialShardRange[] => {
  if (endExclusive <= startCursor) return []
  const count = Math.max(1, Math.floor(workerCount))
  const span = endExclusive - startCursor
  const effectiveCount = span < BigInt(count) ? Number(span) : count
  const divisor = BigInt(effectiveCount)
  const baseSize = span / divisor
  const remainder = span % divisor

  const ranges: SequentialShardRange[] = []
  let cursor = startCursor
  for (let i = 0; i < effectiveCount; i += 1) {
    const extra = BigInt(i) < remainder ? ONE : ZERO
    const size = baseSize + extra
    const nextEnd = cursor + size
    ranges.push({ workerIndex: i, start: cursor, end: nextEnd, size })
    cursor = nextEnd
  }
  return ranges
}

export const computeBlockEndCursor = (
  startCursor: bigint,
  blockSize: bigint,
  wordCount: SequentialWordCount,
): bigint => {
  const maxTotal = total(wordCount)
  if (startCursor >= maxTotal) return maxTotal
  const candidate = startCursor + (blockSize > ZERO ? blockSize : ONE)
  return candidate > maxTotal ? maxTotal : candidate
}

/**
 * Computes the lowest uncompleted cursor across active shards so Continue never skips a single position.
 */
export const computeMinimumShardResumeCursor = (
  shards: readonly SequentialShardCheckpoint[],
  fallbackCursor: bigint,
): bigint => {
  if (shards.length === 0) return fallbackCursor
  let minCursor: bigint | null = null
  for (const s of shards) {
    const cur = parseNonNegativeBigInt(s.cursor, fallbackCursor)
    if (minCursor === null || cur < minCursor) minCursor = cur
  }
  return minCursor ?? fallbackCursor
}

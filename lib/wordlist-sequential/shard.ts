// lib/wordlist-sequential/shard.ts — Non-overlapping contiguous sharding by 365-day run date slot and workerId
import { total } from './cursor'
import { cursorToVisitIndex, visitIndexToCursor } from './weak-patterns'
import type {
  DateWorkerShardRange,
  DeterministicMode,
  SequentialShardCheckpoint,
  SequentialShardRange,
  SequentialWordCount,
  WordlistStreamPhase,
} from './types'

const ZERO = BigInt(0), ONE = BigInt(1), MS_PER_DAY = 86_400_000
export const TOTAL_DAY_SLOTS = 365

export const parseNonNegativeBigInt = (raw: string | number | bigint | null | undefined, fallback: bigint = ZERO): bigint => {
  if (typeof raw === 'bigint') return raw >= ZERO ? raw : fallback
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? BigInt(Math.floor(raw)) : fallback
  if (typeof raw !== 'string') return fallback
  const clean = raw.trim()
  if (!/^\d+$/.test(clean)) return fallback
  try {
    const parsed = BigInt(clean)
    return parsed >= ZERO ? parsed : fallback
  } catch { return fallback }
}

export const clampCursorToSpace = (cursor: bigint, wordCount: SequentialWordCount): bigint => {
  const maxTotal = total(wordCount)
  return cursor < ZERO ? ZERO : cursor > maxTotal ? maxTotal : cursor
}

export const toUtcDateKey = (input?: Date | string): string => {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) return input.trim()
  const d = input ? new Date(input) : new Date()
  return (Number.isNaN(d.getTime()) ? new Date() : d).toISOString().slice(0, 10)
}

export const computeDaySlotFromDateKey = (dateKey: string, totalDays: number = TOTAL_DAY_SLOTS): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim())
  const utcMs = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : Date.now()
  const epochDays = Math.floor(utcMs / MS_PER_DAY), safeDays = Math.max(1, Math.floor(totalDays))
  return ((epochDays % safeDays) + safeDays) % safeDays
}

export const computeWorkerShardRanges = (startCursor: bigint, endExclusive: bigint, workerCount: number): SequentialShardRange[] => {
  if (endExclusive <= startCursor) return []
  const count = Math.max(1, Math.floor(workerCount)), span = endExclusive - startCursor
  const effectiveCount = span < BigInt(count) ? Number(span) : count, divisor = BigInt(effectiveCount)
  const baseSize = span / divisor, remainder = span % divisor
  const ranges: SequentialShardRange[] = []
  let cursor = startCursor
  for (let i = 0; i < effectiveCount; i += 1) {
    const size = baseSize + (BigInt(i) < remainder ? ONE : ZERO), nextEnd = cursor + size
    ranges.push({ workerIndex: i, start: cursor, end: nextEnd, size })
    cursor = nextEnd
  }
  return ranges
}

export const buildShardId = (params: {
  mode: DeterministicMode; wordCount: SequentialWordCount; dateKey: string; workerId: number; workerCount: number
}): string => `${params.mode}:${params.wordCount}w:${params.dateKey}:w${params.workerId}-of-${params.workerCount}`

/**
 * Splits [0, total(wordCount)) into 365 contiguous daily ranges by dateKey,
 * then splits the day's range into workerCount contiguous sub-ranges by workerId.
 */
export const computeDateWorkerShard = (params: {
  wordCount: SequentialWordCount; mode: DeterministicMode; dateKey?: string; workerId: number; workerCount: number; totalDays?: number
}): DateWorkerShardRange => {
  const totalSpace = total(params.wordCount), dateKey = toUtcDateKey(params.dateKey)
  const totalDays = Math.max(1, Math.floor(params.totalDays ?? TOTAL_DAY_SLOTS)), daySlot = computeDaySlotFromDateKey(dateKey, totalDays)
  const dayRanges = computeWorkerShardRanges(ZERO, totalSpace, totalDays)
  const activeDay = dayRanges[daySlot] ?? { workerIndex: daySlot, start: ZERO, end: totalSpace, size: totalSpace }
  const safeWorkers = Math.max(1, Math.floor(params.workerCount))
  const safeWorkerId = Math.min(safeWorkers - 1, Math.max(0, Math.floor(params.workerId)))
  const workerRanges = computeWorkerShardRanges(activeDay.start, activeDay.end, safeWorkers)
  const workerShard = workerRanges[safeWorkerId] ?? { workerIndex: safeWorkerId, start: activeDay.start, end: activeDay.end, size: activeDay.size }
  const feistelSeed = ((daySlot + 1) * 0x9e3779b1 + (safeWorkerId + 1) * 0x85ebca6b) >>> 0
  return {
    shardId: buildShardId({ mode: params.mode, wordCount: params.wordCount, dateKey, workerId: safeWorkerId, workerCount: safeWorkers }),
    dateKey, daySlot, workerId: safeWorkerId, workerCount: safeWorkers, mode: params.mode, wordCount: params.wordCount,
    start: workerShard.start, end: workerShard.end, size: workerShard.size, totalSpace, feistelSeed,
  }
}

export const computeAllWorkerShardsForDate = (params: {
  wordCount: SequentialWordCount; mode: DeterministicMode; dateKey?: string; workerCount: number; totalDays?: number
}): DateWorkerShardRange[] => {
  const count = Math.max(1, Math.floor(params.workerCount)), shards: DateWorkerShardRange[] = []
  for (let w = 0; w < count; w += 1) shards.push(computeDateWorkerShard({ ...params, workerId: w, workerCount: count }))
  return shards
}

export const shardVisitToCursor = (shard: DateWorkerShardRange, visitIndex: bigint): { cursor: bigint; phase: WordlistStreamPhase } => {
  if (visitIndex < ZERO || visitIndex >= shard.size) throw new RangeError('Shard visitIndex out of range [0, shard.size)')
  if (shard.mode === 'sequential') return { cursor: shard.start + visitIndex, phase: 'main' }
  return visitIndexToCursor(visitIndex, shard.wordCount, { rangeStart: shard.start, rangeEnd: shard.end, seed: shard.feistelSeed })
}

export const shardCursorToVisit = (shard: DateWorkerShardRange, cursor: bigint): { visitIndex: bigint; phase: WordlistStreamPhase } => {
  if (cursor < shard.start || cursor >= shard.end) throw new RangeError('Cursor out of shard range [shard.start, shard.end)')
  if (shard.mode === 'sequential') return { visitIndex: cursor - shard.start, phase: 'main' }
  return cursorToVisitIndex(cursor, shard.wordCount, { rangeStart: shard.start, rangeEnd: shard.end, seed: shard.feistelSeed })
}

export const computeMinimumShardResumeCursor = (shards: readonly SequentialShardCheckpoint[], fallbackCursor: bigint): bigint => {
  if (shards.length === 0) return fallbackCursor
  let minCursor: bigint | null = null
  for (const s of shards) {
    const cur = parseNonNegativeBigInt(s.cursor, fallbackCursor)
    if (minCursor === null || cur < minCursor) minCursor = cur
  }
  return minCursor ?? fallbackCursor
}

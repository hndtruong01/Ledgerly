// lib/wordlist-sequential/types.ts — Shared types for BIP-39 Sequential & Permuted enumeration, known-weak phase, and date/worker sharding

export type SequentialWordCount = 12 | 24

export type WordlistOrderingMode = 'random' | 'sequential' | 'permuted'

export type DeterministicMode = 'sequential' | 'permuted'

export type WordlistStreamPhase = 'weak' | 'main'

export interface SequentialShardRange {
  workerIndex: number
  start: bigint
  end: bigint
  size: bigint
}

export interface DateWorkerShardRange {
  shardId: string
  dateKey: string
  daySlot: number
  workerId: number
  workerCount: number
  mode: DeterministicMode
  wordCount: SequentialWordCount
  start: bigint
  end: bigint
  size: bigint
  totalSpace: bigint
  feistelSeed: number
}

export interface ShardCheckpoint {
  shardId: string
  dateKey: string
  daySlot: number
  workerId: number
  workerCount: number
  mode: DeterministicMode
  wordCount: SequentialWordCount
  rangeStart: string
  rangeEnd: string
  rangeTotal: string
  visitIndex: string
  cursor: string
  total: string
  attempts: number
  phase: WordlistStreamPhase
  updatedAt: string
}

export interface SequentialShardCheckpoint {
  start: string
  end: string
  cursor: string
}

export interface SequentialProgressCheckpoint {
  wordCount: SequentialWordCount
  cursor: string
  total: string
  attempts: number
  updatedAt: string
  shards?: SequentialShardCheckpoint[]
}

// lib/wordlist-sequential/types.ts — Shared types for deterministic mixed-radix BIP-39 sequential enumeration and worker sharding

export type SequentialWordCount = 12 | 24

export type WordlistGeneratorMode = 'random' | 'sequential-12' | 'sequential-24'

export interface SequentialShardRange {
  workerIndex: number
  start: bigint
  end: bigint
  size: bigint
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

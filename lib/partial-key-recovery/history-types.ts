// lib/partial-key-recovery/history-types.ts — Types for Key Recovery state, multi-run history, and sequential shard checkpoints
import type { KeyGranularity } from './recovery-types'

export type RecoveryEngineMode = 'linear' | 'bsgs' | 'kangaroo'

export type RecoveryHistoryStatus = 'running' | 'paused' | 'stopped' | 'finished' | 'matched'

export type RecoveryHistoryFilter = 'all' | 'resumable' | 'linear' | 'bsgs' | 'kangaroo'

export type RecoveryHistorySource = 'local' | 'synced'

export type RecoveryHistorySyncState = 'idle' | 'syncing' | 'synced' | 'offline'

export interface ShardRangeCheckpoint {
  readonly shardIndex: number
  readonly startIndex: string
  readonly endIndex: string
  readonly currentOffset: string
  readonly nextStartIndex: string
  readonly remaining: string
  readonly isComplete: boolean
}

export interface RecoveryKangarooMeta {
  readonly expectedSteps: number
  readonly dpCount: number
  readonly lastRatePerSec: number
}

export interface RecoveryBsgsMeta {
  readonly babySteps: number
  readonly giantStepsDone: number
  readonly maxGiantSteps: number
  readonly estMemoryKb: number
}

export interface RecoveryHistoryRecord {
  readonly id: string
  readonly templateSignature: string
  readonly maskedPreview: string
  readonly granularity: KeyGranularity
  readonly engineMode: RecoveryEngineMode
  readonly status: RecoveryHistoryStatus
  readonly workerCount: number
  readonly totalCombinations: string
  readonly shardRanges: readonly ShardRangeCheckpoint[]
  readonly overallNextStartIndex: string | null
  readonly evaluatedCount: string
  readonly testedCount: number
  readonly elapsedMs: number
  readonly matchCount: number
  readonly targetAddress?: string
  readonly targetPublicKey?: string
  readonly targetTxHash?: string
  readonly kangarooMeta?: RecoveryKangarooMeta
  readonly bsgsMeta?: RecoveryBsgsMeta
  readonly label?: string
  readonly source: RecoveryHistorySource
  readonly createdAt: string
  readonly updatedAt: string
}

export interface LocalTemplateEntry {
  readonly rawTemplate: string
  readonly savedAt: string
}

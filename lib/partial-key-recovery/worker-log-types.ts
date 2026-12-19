// lib/partial-key-recovery/worker-log-types.ts — Public-only types and constants for 4Hz per-shard recovery activity log
export const PKR_LOG_RING_CAPACITY = 20
export const PKR_LOG_INTERVAL_MS = 250
export const PKR_RECENT_MATCHES_MAX = 5

export type RecoveryWorkerCardStatus = 'idle' | 'warming' | 'running' | 'paused' | 'stopped' | 'finished'
export type RecoveryMatchSaveState = 'not-saved' | 'saving' | 'saved' | 'not-synced'
export type RecoveryEngineMode = 'linear' | 'bsgs' | 'kangaroo'

export interface RecoveryLogEvent {
  readonly id: number
  readonly address: string
  readonly offset: string
  readonly timeMs: number
  readonly timeText: string
}

export interface RecoveryShardCardSnapshot {
  readonly workerId: number
  readonly label: string
  readonly shardLabel: string
  readonly rangeLabel: string
  readonly state: RecoveryWorkerCardStatus
  readonly speed: number
  readonly tries: number
  readonly progressPct: number
  readonly currentOffset: string
  readonly lastEvent: RecoveryLogEvent | null
  readonly events: readonly RecoveryLogEvent[]
}

export interface RecoveryRecentMatchSnapshot {
  readonly id: string
  readonly address: string
  readonly shardIndex: number
  readonly index: string
  readonly saveState: RecoveryMatchSaveState
}

export interface RecoveryWorkerLogSnapshot {
  readonly workers: readonly RecoveryShardCardSnapshot[]
  readonly activeWorkers: number
  readonly workerCount: number
  readonly keysPerSec: number
  readonly totalTested: number
  readonly totalCombinations: bigint
  readonly etaSeconds: number
  readonly elapsedMs: number
  readonly matchCount: number
  readonly recentMatches: readonly RecoveryRecentMatchSnapshot[]
  readonly isPaused: boolean
  readonly isHidden: boolean
  readonly runStatus: RecoveryWorkerCardStatus
  readonly engineMode: RecoveryEngineMode
  readonly kangarooDpCount: number
  readonly kangarooExpectedSteps: number
  readonly bsgsPhase?: 'baby' | 'giant'
  readonly bsgsBabyBuilt?: number
  readonly bsgsBabyTotal?: number
  readonly bsgsGiantDone?: number
  readonly bsgsMaxGiant?: number
  readonly bsgsEstMemoryKb?: number
}

export interface InternalShardSlot {
  workerId: number
  shardStart: bigint
  shardEnd: bigint
  shardTotal: bigint
  currentOffset: bigint
  speed: number
  tries: number
  finished: boolean
  ring: Array<RecoveryLogEvent | undefined>
  head: number
  size: number
}

export interface RecoveryWorkerLogState {
  runStatus: RecoveryWorkerCardStatus
  engineMode: RecoveryEngineMode
  kangarooDpCount: number
  kangarooExpectedSteps: number
  bsgsPhase: 'baby' | 'giant'
  bsgsBabyBuilt: number
  bsgsBabyTotal: number
  bsgsGiantDone: number
  bsgsMaxGiant: number
  bsgsEstMemoryKb: number
  isPaused: boolean
  isHidden: boolean
  nextEventId: number
  lastEmitMs: number
  totalCombinations: bigint
  totalTested: number
  keysPerSec: number
  etaSeconds: number
  elapsedMs: number
  matchCount: number
  recentMatches: RecoveryRecentMatchSnapshot[]
  slots: InternalShardSlot[]
  lastSnapshot: RecoveryWorkerLogSnapshot
}

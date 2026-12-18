// lib/partial-key-recovery/worker-types.ts — Message and coordination types for Partial Key Recovery worker threads
import type { KeyGranularity, KeyRecoveryShard } from './recovery-types'

export interface PartialKeyRecoveryWorkerStartPayload {
  readonly template: string
  readonly granularity: KeyGranularity
  readonly shard: KeyRecoveryShard
  readonly startOffset: bigint
  readonly targetAddress?: string
  readonly matchAddresses?: readonly string[]
  readonly chainFamily?: 'evm' | 'secp256k1'
}

export interface PartialKeyRecoveryLogSample {
  readonly address: string
  readonly offset: string
  readonly timeMs: number
}

export interface PartialKeyRecoveryProgressEvent {
  readonly type: 'progress'
  readonly shardIndex: number
  readonly testedCount: number
  readonly currentOffset: string
  readonly elapsedMs: number
  readonly ratePerSec: number
  readonly latestSample?: PartialKeyRecoveryLogSample
}

export interface PartialKeyRecoveryMatchEvent {
  readonly type: 'match'
  readonly shardIndex: number
  readonly foundKey: string
  readonly derivedAddress: string
  readonly index: string
  readonly testedCount: number
}

export interface PartialKeyRecoveryFinishedEvent {
  readonly type: 'finished'
  readonly shardIndex: number
  readonly testedCount: number
  readonly finalOffset: string
  readonly found: boolean
}

export interface PartialKeyRecoveryErrorEvent {
  readonly type: 'error'
  readonly message: string
}

export type PartialKeyRecoveryWorkerMessage =
  | PartialKeyRecoveryProgressEvent
  | PartialKeyRecoveryMatchEvent
  | PartialKeyRecoveryFinishedEvent
  | PartialKeyRecoveryErrorEvent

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

export interface PartialKeyKangarooDpEvent {
  readonly type: 'kangaroo-dp'
  readonly shardIndex: number
  readonly role: 'tame' | 'wild'
  readonly pointX: string
  readonly distance: string
  readonly jumpsCount?: number
}

export interface PartialKeyKangarooProgressEvent {
  readonly type: 'kangaroo-progress'
  readonly shardIndex: number
  readonly role: 'tame' | 'wild'
  readonly jumpsCount: number
  readonly ratePerSec: number
  readonly elapsedMs: number
  readonly currentDistance: string
  readonly lastDpPointX?: string
}

export interface PartialKeyBsgsProgressEvent {
  readonly type: 'bsgs-progress'
  readonly phase: 'baby' | 'giant'
  readonly babyStepsBuilt: number
  readonly babyStepsTotal: number
  readonly giantStepsDone: number
  readonly maxGiantSteps: number
  readonly ratePerSec: number
  readonly elapsedMs: number
  readonly estMemoryKb: number
}

export type PartialKeyRecoveryWorkerMessage =
  | PartialKeyRecoveryProgressEvent
  | PartialKeyRecoveryMatchEvent
  | PartialKeyRecoveryFinishedEvent
  | PartialKeyRecoveryErrorEvent
  | PartialKeyKangarooDpEvent
  | PartialKeyKangarooProgressEvent
  | PartialKeyBsgsProgressEvent

export interface PartialKeyWorkerStartKangarooCmd {
  readonly type: 'start-kangaroo'
  readonly shardIndex: number
  readonly totalShards: number
  readonly role: 'tame' | 'wild'
  readonly initialPointHex: string
  readonly initialDistance: string
  readonly jumps: readonly string[]
  readonly jumpPointsHex: readonly string[]
  readonly dpMask: string
}

export interface PartialKeyWorkerStartBsgsCmd {
  readonly type: 'start-bsgs'
  readonly template: string
  readonly granularity: KeyGranularity
  readonly targetPublicKey: string
}

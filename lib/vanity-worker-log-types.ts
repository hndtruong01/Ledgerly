// lib/vanity-worker-log-types.ts — Public-only types and constants for the per-worker vanity log ring buffer and 4Hz snapshot layer
export const WORKER_LOG_RING_CAPACITY = 20
export const WORKER_LOG_SNAPSHOT_INTERVAL_MS = 250
export const WORKER_LOG_RECENT_MATCHES_MAX = 5

export type VanityWorkerState = 'idle' | 'warming' | 'running' | 'paused' | 'stopped'

export interface WorkerLogEvent {
  id: number
  address: string
  patternLabel: string
  matchedLen: number
  targetLen: number
  qualityPct: number
  attempts: number
  timeMs: number
  timeText: string
}

export interface WorkerEventRingBuffer {
  slots: Array<WorkerLogEvent | undefined>
  head: number
  size: number
}

export interface WorkerCardSnapshot {
  workerId: number
  label: string
  state: VanityWorkerState
  speed: number
  tries: number
  bestQualityPct: number
  bestMatchedLen: number
  lastEvent: WorkerLogEvent | null
  events: readonly WorkerLogEvent[]
}

export interface WorkerBestMatchSummary {
  matchedLen: number
  targetLen: number
  qualityPct: number
  address: string
  patternLabel?: string
}

export interface WorkerRecentMatch {
  id: string
  address: string
  matchedPattern: string
  matchedLabel?: string
  attempts: number
  elapsedMs: number
}

export interface VanityWorkerLogSnapshot {
  workers: readonly WorkerCardSnapshot[]
  workerCount: number
  seedsPerSec: number
  attemptsPerSec: number
  totalAttempts: number
  bestMatch: WorkerBestMatchSummary | null
  nearMissCount: number
  elapsedMs: number
  isPaused: boolean
  isHidden: boolean
  recentMatches: readonly WorkerRecentMatch[]
  generationMode: 'raw-key' | 'seed-12'
}

export interface RawWorkerSampleInput {
  address: string
  matchedPrefixLen: number
  targetLen: number
  isNearMiss?: boolean
  matchedPatternLabel?: string
  attempts?: number
}

export interface WorkerLogProgressInput {
  attempts?: number
  attemptsPerSec?: number
  seedsPerSec?: number
  elapsedMs?: number
  nearMissCount?: number
  perWorkerSpeeds?: readonly number[]
  perWorkerAttempts?: readonly number[]
  bestMatch?: { matchedPrefixLen: number; targetLen: number; address: string; matchedPatternLabel?: string } | null
}

export interface InternalWorkerSlot {
  workerId: number
  speed: number
  tries: number
  bestQualityPct: number
  bestMatchedLen: number
  ring: WorkerEventRingBuffer
}

export interface VanityWorkerLogState {
  generationMode: 'raw-key' | 'seed-12'
  runStatus: 'idle' | 'running' | 'stopped'
  isPaused: boolean
  isHidden: boolean
  nextEventId: number
  lastEmitMs: number
  attemptsPerSec: number
  seedsPerSec: number
  totalAttempts: number
  elapsedMs: number
  nearMissCount: number
  bestMatch: WorkerBestMatchSummary | null
  recentMatches: WorkerRecentMatch[]
  workers: InternalWorkerSlot[]
  lastSnapshot: VanityWorkerLogSnapshot
}

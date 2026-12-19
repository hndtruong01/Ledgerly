// lib/partial-key-recovery/worker-log.ts — Pure 20-event per-shard ring buffer & 4Hz visibility-aware log aggregator
import type { KeyRecoveryShard } from './recovery-types'
import { computeBigIntPercent } from './storage'
import {
  PKR_LOG_INTERVAL_MS,
  PKR_LOG_RING_CAPACITY,
  PKR_RECENT_MATCHES_MAX,
  type InternalShardSlot,
  type RecoveryLogEvent,
  type RecoveryRecentMatchSnapshot,
  type RecoveryShardCardSnapshot,
  type RecoveryWorkerCardStatus,
  type RecoveryWorkerLogSnapshot,
  type RecoveryWorkerLogState,
} from './worker-log-types'
import type { PartialKeyRecoveryLogSample } from './worker-types'

export * from './worker-log-types'

const formatTimeText = (ms: number): string => {
  const d = new Date(Number.isFinite(ms) && ms >= 0 ? ms : Date.now())
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  const milli = String(d.getMilliseconds()).padStart(3, '0')
  return `${hh}:${mm}:${ss}.${milli}`
}

const createSlot = (sh: KeyRecoveryShard): InternalShardSlot => ({
  workerId: sh.shardIndex, shardStart: sh.startIndex, shardEnd: sh.endIndex, shardTotal: sh.totalKeys,
  currentOffset: sh.startIndex, speed: 0, tries: 0, finished: false,
  ring: new Array<RecoveryLogEvent | undefined>(PKR_LOG_RING_CAPACITY).fill(undefined), head: 0, size: 0,
})

const pushRing = (slot: InternalShardSlot, ev: RecoveryLogEvent): void => {
  slot.ring[slot.head] = ev
  slot.head = (slot.head + 1) % PKR_LOG_RING_CAPACITY
  if (slot.size < PKR_LOG_RING_CAPACITY) slot.size += 1
}

const readRingNewest = (slot: InternalShardSlot): RecoveryLogEvent[] => {
  const out: RecoveryLogEvent[] = []
  for (let i = 0; i < slot.size; i += 1) {
    const ev = slot.ring[(slot.head - 1 - i + PKR_LOG_RING_CAPACITY) % PKR_LOG_RING_CAPACITY]
    if (ev) out.push(ev)
  }
  return out
}

const deriveSlotState = (runStatus: RecoveryWorkerCardStatus, slot: InternalShardSlot): RecoveryWorkerCardStatus => {
  if (slot.finished) return 'finished'
  if (runStatus === 'idle' || runStatus === 'stopped' || runStatus === 'paused' || runStatus === 'finished') return runStatus
  return slot.speed > 0 || slot.tries > 0 || slot.size > 0 ? 'running' : 'warming'
}

export const buildRecoveryLogSnapshot = (state: RecoveryWorkerLogState): RecoveryWorkerLogSnapshot => {
  let activeWorkers = 0
  const workers: RecoveryShardCardSnapshot[] = state.slots.map((s) => {
    const slotState = deriveSlotState(state.runStatus, s)
    if (slotState === 'running' || slotState === 'warming') activeWorkers += 1
    const doneInShard = s.currentOffset > s.shardStart ? s.currentOffset - s.shardStart : BigInt(0)
    const events = readRingNewest(s)
    return {
      workerId: s.workerId,
      label: `W${s.workerId + 1}`,
      shardLabel: `Shard #${s.workerId + 1}`,
      rangeLabel: `[${s.shardStart.toString()} … ${s.shardEnd.toString()})`,
      state: slotState,
      speed: s.speed,
      tries: s.tries,
      progressPct: computeBigIntPercent(doneInShard, s.shardTotal),
      currentOffset: s.currentOffset.toString(),
      lastEvent: events[0] ?? null,
      events,
    }
  })

  return {
    workers, activeWorkers, workerCount: state.slots.length, keysPerSec: state.keysPerSec,
    totalTested: state.totalTested, totalCombinations: state.totalCombinations,
    etaSeconds: state.etaSeconds, elapsedMs: state.elapsedMs, matchCount: state.matchCount,
    recentMatches: state.recentMatches.map((m) => ({ ...m })),
    isPaused: state.isPaused, isHidden: state.isHidden, runStatus: state.runStatus,
    engineMode: state.engineMode, kangarooDpCount: state.kangarooDpCount, kangarooExpectedSteps: state.kangarooExpectedSteps,
    bsgsPhase: state.bsgsPhase, bsgsBabyBuilt: state.bsgsBabyBuilt, bsgsBabyTotal: state.bsgsBabyTotal,
    bsgsGiantDone: state.bsgsGiantDone, bsgsMaxGiant: state.bsgsMaxGiant, bsgsEstMemoryKb: state.bsgsEstMemoryKb,
  }
}

export const createRecoveryLogState = (shards: readonly KeyRecoveryShard[], totalCombinations: bigint): RecoveryWorkerLogState => {
  const slots = shards.map(createSlot)
  const state: RecoveryWorkerLogState = {
    runStatus: 'idle', engineMode: 'linear', kangarooDpCount: 0, kangarooExpectedSteps: 0,
    bsgsPhase: 'baby', bsgsBabyBuilt: 0, bsgsBabyTotal: 0, bsgsGiantDone: 0, bsgsMaxGiant: 0, bsgsEstMemoryKb: 0,
    isPaused: false, isHidden: false, nextEventId: 0, lastEmitMs: -PKR_LOG_INTERVAL_MS,
    totalCombinations, totalTested: 0, keysPerSec: 0, etaSeconds: 0, elapsedMs: 0, matchCount: 0, recentMatches: [], slots,
    lastSnapshot: {
      workers: [], activeWorkers: 0, workerCount: slots.length, keysPerSec: 0, totalTested: 0,
      totalCombinations, etaSeconds: 0, elapsedMs: 0, matchCount: 0, recentMatches: [], isPaused: false, isHidden: false, runStatus: 'idle',
      engineMode: 'linear', kangarooDpCount: 0, kangarooExpectedSteps: 0,
    },
  }
  state.lastSnapshot = buildRecoveryLogSnapshot(state)
  return state
}

export const syncIdleRecoveryShards = (state: RecoveryWorkerLogState, shards: readonly KeyRecoveryShard[], totalCombinations: bigint): RecoveryWorkerLogSnapshot => {
  state.totalCombinations = totalCombinations
  state.slots = shards.map(createSlot)
  state.lastSnapshot = buildRecoveryLogSnapshot(state)
  return state.lastSnapshot
}

export const resetRecoveryLogForRun = (
  state: RecoveryWorkerLogState,
  shards: readonly KeyRecoveryShard[],
  totalCombinations: bigint,
  engineMode: 'linear' | 'bsgs' | 'kangaroo' = 'linear',
  kangarooExpectedSteps = 0,
): RecoveryWorkerLogSnapshot => {
  state.runStatus = 'running'; state.engineMode = engineMode; state.kangarooDpCount = 0
  state.kangarooExpectedSteps = kangarooExpectedSteps; state.totalCombinations = totalCombinations; state.totalTested = 0
  state.bsgsPhase = 'baby'; state.bsgsBabyBuilt = 0; state.bsgsBabyTotal = 0; state.bsgsGiantDone = 0; state.bsgsMaxGiant = 0; state.bsgsEstMemoryKb = 0
  state.keysPerSec = 0; state.etaSeconds = 0; state.elapsedMs = 0; state.matchCount = 0; state.recentMatches = []
  state.lastEmitMs = -PKR_LOG_INTERVAL_MS; state.slots = shards.map(createSlot)
  state.lastSnapshot = buildRecoveryLogSnapshot(state)
  return state.lastSnapshot
}

export const pushRecoveryBsgsProgress = (
  state: RecoveryWorkerLogState,
  phase: 'baby' | 'giant',
  babyBuilt: number,
  babyTotal: number,
  giantDone: number,
  maxGiant: number,
  rate: number,
  elapsedMs: number,
  estMemoryKb: number,
): void => {
  state.bsgsPhase = phase; state.bsgsBabyBuilt = babyBuilt; state.bsgsBabyTotal = babyTotal
  state.bsgsGiantDone = giantDone; state.bsgsMaxGiant = maxGiant; state.bsgsEstMemoryKb = estMemoryKb
  state.totalTested = Math.max(state.totalTested, babyBuilt + giantDone)
  state.keysPerSec = Math.max(0, Math.round(rate))
  state.elapsedMs = Math.max(0, Math.round(elapsedMs))
  const totalMax = babyTotal + maxGiant
  if (totalMax > 0 && state.keysPerSec > 0) {
    state.etaSeconds = Math.round(Math.max(0, totalMax - state.totalTested) / state.keysPerSec)
  }
}

export const pushRecoveryKangarooProgress = (
  state: RecoveryWorkerLogState, jumps: number, rate: number, dpCount: number, elapsedMs: number,
): void => {
  state.totalTested = Math.max(state.totalTested, jumps)
  state.keysPerSec = Math.max(0, Math.round(rate))
  state.kangarooDpCount = Math.max(state.kangarooDpCount, dpCount)
  state.elapsedMs = Math.max(0, Math.round(elapsedMs))
  if (state.kangarooExpectedSteps > 0 && state.keysPerSec > 0) {
    const rem = Math.max(0, state.kangarooExpectedSteps - state.totalTested)
    state.etaSeconds = Math.round(rem / state.keysPerSec)
  }
}

export const pushRecoveryShardProgress = (
  state: RecoveryWorkerLogState,
  shardIdx: number,
  tries: number,
  offset: bigint,
  speed: number,
  totals: { totalTested: number; keysPerSec: number; elapsedMs: number; etaSeconds: number },
  sample?: PartialKeyRecoveryLogSample,
): void => {
  state.totalTested = Math.max(state.totalTested, totals.totalTested)
  state.keysPerSec = Math.max(0, Math.round(totals.keysPerSec))
  state.elapsedMs = Math.max(0, Math.round(totals.elapsedMs))
  state.etaSeconds = Math.max(0, totals.etaSeconds)
  const slot = state.slots[shardIdx]
  if (!slot) return
  slot.tries = Math.max(slot.tries, tries)
  slot.speed = Math.max(0, Math.round(speed))
  slot.currentOffset = offset
  if (offset >= slot.shardEnd) slot.finished = true
  if (sample && !state.isPaused) {
    state.nextEventId += 1
    pushRing(slot, {
      id: state.nextEventId, address: sample.address, offset: sample.offset,
      timeMs: sample.timeMs, timeText: formatTimeText(sample.timeMs),
    })
  }
}

export const recordRecoveryLogMatch = (state: RecoveryWorkerLogState, match: RecoveryRecentMatchSnapshot, bumpCount: boolean): RecoveryWorkerLogSnapshot => {
  if (bumpCount) state.matchCount += 1
  const next = state.recentMatches.filter((m) => m.id !== match.id)
  state.recentMatches = [match, ...next].slice(0, PKR_RECENT_MATCHES_MAX)
  state.lastSnapshot = buildRecoveryLogSnapshot(state)
  return state.lastSnapshot
}

export const setRecoveryLogRunStatus = (state: RecoveryWorkerLogState, status: RecoveryWorkerCardStatus): RecoveryWorkerLogSnapshot => {
  state.runStatus = status
  if (status === 'finished') state.slots.forEach((s) => { s.finished = true; s.speed = 0 })
  if (status === 'stopped' || status === 'paused') state.slots.forEach((s) => { s.speed = 0 })
  state.lastSnapshot = buildRecoveryLogSnapshot(state)
  return state.lastSnapshot
}

export const clearRecoveryWorkerLog = (state: RecoveryWorkerLogState): RecoveryWorkerLogSnapshot => {
  state.recentMatches = []
  for (const s of state.slots) { s.ring.fill(undefined); s.head = 0; s.size = 0 }
  state.lastSnapshot = buildRecoveryLogSnapshot(state)
  return state.lastSnapshot
}

export const flushRecoveryLogIfDue = (state: RecoveryWorkerLogState, nowMs: number): RecoveryWorkerLogSnapshot | null => {
  if (state.isHidden || state.isPaused || nowMs - state.lastEmitMs < PKR_LOG_INTERVAL_MS) return null
  state.lastEmitMs = nowMs
  state.lastSnapshot = buildRecoveryLogSnapshot(state)
  return state.lastSnapshot
}

export const forceRecoveryLogSnapshot = (state: RecoveryWorkerLogState, nowMs?: number): RecoveryWorkerLogSnapshot => {
  if (nowMs !== undefined) state.lastEmitMs = nowMs
  state.lastSnapshot = buildRecoveryLogSnapshot(state)
  return state.lastSnapshot
}

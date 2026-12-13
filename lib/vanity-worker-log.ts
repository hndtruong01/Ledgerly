// lib/vanity-worker-log.ts — Fixed-size 20-event per-worker ring buffer and 4Hz visibility-aware snapshot aggregator
import {
  WORKER_LOG_RECENT_MATCHES_MAX, WORKER_LOG_RING_CAPACITY, WORKER_LOG_SNAPSHOT_INTERVAL_MS,
  type InternalWorkerSlot, type RawWorkerSampleInput, type VanityWorkerLogSnapshot, type VanityWorkerLogState,
  type VanityWorkerState, type WorkerBestMatchSummary, type WorkerEventRingBuffer, type WorkerLogEvent,
  type WorkerLogProgressInput, type WorkerRecentMatch,
} from '@/lib/vanity-worker-log-types'

export * from '@/lib/vanity-worker-log-types'

export const computeMatchQualityPct = (matchedLen: number, targetLen: number): number =>
  targetLen <= 0 || matchedLen <= 0 ? 0 : Math.min(100, Math.round((matchedLen / targetLen) * 100))

export const formatEventTimeText = (timeMs: number): string => {
  const d = new Date(Number.isFinite(timeMs) && timeMs >= 0 ? timeMs : Date.now())
  const hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0'), ms = String(d.getMilliseconds()).padStart(3, '0')
  return `${hh}:${mm}:${ss}.${ms}`
}

export const createWorkerRingBuffer = (): WorkerEventRingBuffer => ({
  slots: new Array<WorkerLogEvent | undefined>(WORKER_LOG_RING_CAPACITY).fill(undefined), head: 0, size: 0,
})

export const pushRingBufferEvent = (ring: WorkerEventRingBuffer, event: WorkerLogEvent): void => {
  ring.slots[ring.head] = event
  ring.head = (ring.head + 1) % WORKER_LOG_RING_CAPACITY
  if (ring.size < WORKER_LOG_RING_CAPACITY) ring.size += 1
}

export const readRingBufferEventsNewestFirst = (ring: WorkerEventRingBuffer): WorkerLogEvent[] => {
  const out: WorkerLogEvent[] = []
  for (let i = 0; i < ring.size; i += 1) {
    const ev = ring.slots[(ring.head - 1 - i + WORKER_LOG_RING_CAPACITY) % WORKER_LOG_RING_CAPACITY]
    if (ev) out.push(ev)
  }
  return out
}

const createWorkerSlot = (workerId: number): InternalWorkerSlot => ({
  workerId, speed: 0, tries: 0, bestQualityPct: 0, bestMatchedLen: 0, ring: createWorkerRingBuffer(),
})

const ensureWorkerCount = (state: VanityWorkerLogState, count: number): void => {
  const safeCount = Math.max(1, Math.min(32, Math.floor(count)))
  while (state.workers.length < safeCount) state.workers.push(createWorkerSlot(state.workers.length))
  if (state.workers.length > safeCount) state.workers.length = safeCount
}

const deriveWorkerState = (state: VanityWorkerLogState, slot: InternalWorkerSlot): VanityWorkerState => {
  if (state.runStatus === 'idle' || state.runStatus === 'stopped') return state.runStatus
  if (state.isPaused) return 'paused'
  return slot.speed > 0 || slot.tries > 0 || slot.ring.size > 0 ? 'running' : 'warming'
}

export const buildWorkerLogSnapshot = (state: VanityWorkerLogState): VanityWorkerLogSnapshot => ({
  workers: state.workers.map((w) => {
    const events = readRingBufferEventsNewestFirst(w.ring)
    return { workerId: w.workerId, label: `W${w.workerId + 1}`, state: deriveWorkerState(state, w), speed: w.speed, tries: w.tries, bestQualityPct: w.bestQualityPct, bestMatchedLen: w.bestMatchedLen, lastEvent: events[0] ?? null, events }
  }),
  workerCount: state.workers.length, seedsPerSec: state.seedsPerSec, attemptsPerSec: state.attemptsPerSec,
  totalAttempts: state.totalAttempts, bestMatch: state.bestMatch ? { ...state.bestMatch } : null,
  nearMissCount: state.nearMissCount, elapsedMs: state.elapsedMs, isPaused: state.isPaused, isHidden: state.isHidden,
  recentMatches: state.recentMatches.map((m) => ({ ...m })), generationMode: state.generationMode,
})

export const createWorkerLogState = (options?: {
  workerCount?: number; generationMode?: 'raw-key' | 'seed-12'; runStatus?: 'idle' | 'running' | 'stopped'
}): VanityWorkerLogState => {
  const count = Math.max(1, Math.min(32, Math.floor(options?.workerCount ?? 1))), generationMode = options?.generationMode ?? 'raw-key'
  const state: VanityWorkerLogState = {
    generationMode, runStatus: options?.runStatus ?? 'idle', isPaused: false, isHidden: false,
    nextEventId: 0, lastEmitMs: -WORKER_LOG_SNAPSHOT_INTERVAL_MS, attemptsPerSec: 0, seedsPerSec: 0,
    totalAttempts: 0, elapsedMs: 0, nearMissCount: 0, bestMatch: null, recentMatches: [],
    workers: Array.from({ length: count }, (_, idx) => createWorkerSlot(idx)),
    lastSnapshot: {
      workers: [], workerCount: count, seedsPerSec: 0, attemptsPerSec: 0, totalAttempts: 0, bestMatch: null,
      nearMissCount: 0, elapsedMs: 0, isPaused: false, isHidden: false, recentMatches: [], generationMode,
    },
  }
  state.lastSnapshot = buildWorkerLogSnapshot(state)
  return state
}

const updateBestMatchSummary = (state: VanityWorkerLogState, candidate?: WorkerBestMatchSummary | null): void => {
  if (!candidate || candidate.matchedLen <= 0) return
  if (!state.bestMatch || candidate.matchedLen > state.bestMatch.matchedLen) {
    state.bestMatch = {
      matchedLen: candidate.matchedLen, targetLen: candidate.targetLen, qualityPct: computeMatchQualityPct(candidate.matchedLen, candidate.targetLen),
      address: String(candidate.address), ...(candidate.patternLabel ? { patternLabel: String(candidate.patternLabel) } : {}),
    }
  }
}

export const sanitizeSampleToEvent = (id: number, sample: RawWorkerSampleInput, timeMs: number): WorkerLogEvent => {
  const matchedLen = Math.max(0, Math.floor(sample.matchedPrefixLen)), targetLen = Math.max(0, Math.floor(sample.targetLen))
  return {
    id, address: String(sample.address), patternLabel: sample.matchedPatternLabel ? String(sample.matchedPatternLabel) : 'pattern',
    matchedLen, targetLen, qualityPct: computeMatchQualityPct(matchedLen, targetLen),
    attempts: typeof sample.attempts === 'number' && Number.isFinite(sample.attempts) ? Math.max(0, Math.floor(sample.attempts)) : 0,
    timeMs, timeText: formatEventTimeText(timeMs),
  }
}

export const updateWorkerProgress = (state: VanityWorkerLogState, input: WorkerLogProgressInput): void => {
  if (input.perWorkerSpeeds && input.perWorkerSpeeds.length > state.workers.length) ensureWorkerCount(state, input.perWorkerSpeeds.length)
  if (input.perWorkerAttempts && input.perWorkerAttempts.length > state.workers.length) ensureWorkerCount(state, input.perWorkerAttempts.length)
  if (input.attempts !== undefined) state.totalAttempts = Math.max(state.totalAttempts, Math.floor(input.attempts))
  if (input.attemptsPerSec !== undefined) state.attemptsPerSec = Math.max(0, Math.round(input.attemptsPerSec))
  if (input.seedsPerSec !== undefined) state.seedsPerSec = Math.max(0, Math.round(input.seedsPerSec))
  if (input.elapsedMs !== undefined) state.elapsedMs = Math.max(state.elapsedMs, Math.round(input.elapsedMs))
  if (input.nearMissCount !== undefined) state.nearMissCount = Math.max(state.nearMissCount, Math.floor(input.nearMissCount))
  for (let i = 0; i < state.workers.length; i += 1) {
    const slot = state.workers[i]
    if (!slot) continue
    if (input.perWorkerSpeeds && input.perWorkerSpeeds[i] !== undefined) slot.speed = Math.max(0, Math.round(input.perWorkerSpeeds[i]))
    if (input.perWorkerAttempts && input.perWorkerAttempts[i] !== undefined) slot.tries = Math.max(slot.tries, Math.floor(input.perWorkerAttempts[i]))
  }
  if (input.bestMatch) {
    updateBestMatchSummary(state, {
      matchedLen: input.bestMatch.matchedPrefixLen, targetLen: input.bestMatch.targetLen,
      qualityPct: computeMatchQualityPct(input.bestMatch.matchedPrefixLen, input.bestMatch.targetLen),
      address: input.bestMatch.address, patternLabel: input.bestMatch.matchedPatternLabel,
    })
  }
}

export const pushWorkerSample = (
  state: VanityWorkerLogState, workerIndex: number, sample: RawWorkerSampleInput, progress?: WorkerLogProgressInput, timeMs: number = Date.now()
): void => {
  const idx = Math.max(0, Math.floor(workerIndex))
  if (idx >= state.workers.length) ensureWorkerCount(state, idx + 1)
  if (progress) updateWorkerProgress(state, progress)
  if (sample.isNearMiss && (!progress || progress.nearMissCount === undefined)) state.nearMissCount += 1
  if (state.isPaused) return
  const slot = state.workers[idx]
  if (!slot) return
  state.nextEventId += 1
  const event = sanitizeSampleToEvent(state.nextEventId, sample, timeMs)
  pushRingBufferEvent(slot.ring, event)
  if (event.attempts > slot.tries) slot.tries = event.attempts
  if (event.qualityPct > slot.bestQualityPct) slot.bestQualityPct = event.qualityPct
  if (event.matchedLen > slot.bestMatchedLen) slot.bestMatchedLen = event.matchedLen
  updateBestMatchSummary(state, {
    matchedLen: event.matchedLen, targetLen: event.targetLen, qualityPct: event.qualityPct, address: event.address, patternLabel: event.patternLabel,
  })
}

export const recordWorkerMatch = (state: VanityWorkerLogState, match: WorkerRecentMatch): void => {
  const safeMatch: WorkerRecentMatch = {
    id: String(match.id), address: String(match.address), matchedPattern: String(match.matchedPattern),
    ...(match.matchedLabel ? { matchedLabel: String(match.matchedLabel) } : {}),
    attempts: Math.max(0, Math.floor(match.attempts)), elapsedMs: Math.max(0, Math.round(match.elapsedMs)),
  }
  const deduped = state.recentMatches.filter((m) => m.id !== safeMatch.id && m.address.toLowerCase() !== safeMatch.address.toLowerCase())
  state.recentMatches = [safeMatch, ...deduped].slice(0, WORKER_LOG_RECENT_MATCHES_MAX)
}

export const forceWorkerLogSnapshot = (state: VanityWorkerLogState, nowMs?: number): VanityWorkerLogSnapshot => {
  if (nowMs !== undefined) state.lastEmitMs = nowMs
  state.lastSnapshot = buildWorkerLogSnapshot(state)
  return state.lastSnapshot
}

export const setWorkerLogPaused = (state: VanityWorkerLogState, paused: boolean): VanityWorkerLogSnapshot => {
  state.isPaused = paused
  return forceWorkerLogSnapshot(state)
}

export const setWorkerLogHidden = (state: VanityWorkerLogState, hidden: boolean): void => { state.isHidden = hidden }

export const setWorkerRunStatus = (
  state: VanityWorkerLogState, runStatus: 'idle' | 'running' | 'stopped', workerCount?: number, generationMode?: 'raw-key' | 'seed-12'
): VanityWorkerLogSnapshot => {
  state.runStatus = runStatus
  if (generationMode) state.generationMode = generationMode
  if (workerCount !== undefined) ensureWorkerCount(state, workerCount)
  return forceWorkerLogSnapshot(state)
}

export const clearWorkerLog = (state: VanityWorkerLogState): VanityWorkerLogSnapshot => {
  state.nearMissCount = 0; state.bestMatch = null; state.recentMatches = []
  for (const w of state.workers) { w.bestQualityPct = 0; w.bestMatchedLen = 0; w.ring = createWorkerRingBuffer() }
  return forceWorkerLogSnapshot(state)
}

export const resetWorkerLogForRun = (state: VanityWorkerLogState, workerCount: number, generationMode: 'raw-key' | 'seed-12'): VanityWorkerLogSnapshot => {
  state.generationMode = generationMode; state.runStatus = 'running'; state.lastEmitMs = -WORKER_LOG_SNAPSHOT_INTERVAL_MS
  state.attemptsPerSec = 0; state.seedsPerSec = 0; state.totalAttempts = 0; state.elapsedMs = 0
  state.workers = Array.from({ length: Math.max(1, Math.min(32, Math.floor(workerCount))) }, (_, idx) => createWorkerSlot(idx))
  return clearWorkerLog(state)
}

export const getWorkerLogSnapshotIfDue = (
  state: VanityWorkerLogState,
  nowMs: number,
  intervalMs: number = WORKER_LOG_SNAPSHOT_INTERVAL_MS
): VanityWorkerLogSnapshot | null => {
  if (state.isHidden || state.isPaused || nowMs - state.lastEmitMs < intervalMs) return null
  return forceWorkerLogSnapshot(state, nowMs)
}

// scripts/test-vanity-worker-log.ts — Offline tests for fixed-size 20-event worker ring buffer, secret exclusion, 4Hz throttle, hidden tab pause, and near-miss counting
import {
  clearWorkerLog, createWorkerLogState, forceWorkerLogSnapshot, getWorkerLogSnapshotIfDue,
  pushWorkerSample, recordWorkerMatch, setWorkerLogHidden, setWorkerLogPaused, setWorkerRunStatus,
  WORKER_LOG_RECENT_MATCHES_MAX, WORKER_LOG_RING_CAPACITY, WORKER_LOG_SNAPSHOT_INTERVAL_MS,
} from '@/lib/vanity-worker-log'

const assert = (cond: boolean, label: string): void => {
  if (!cond) { console.error(`FAIL ${label}`); process.exit(1) }
  console.log(`PASS ${label}`)
}

const FORBIDDEN_KEYS = ['privateKey', 'seedPhrase', 'mnemonic', 'wif', 'xprv', 'secret']
const ALLOWED_EVENT_KEYS = new Set(['id', 'address', 'patternLabel', 'matchedLen', 'targetLen', 'qualityPct', 'attempts', 'timeMs', 'timeText'])

// 1. Fixed-size 20-event ring buffer per worker + independent slots
{
  const state = createWorkerLogState({ workerCount: 4, generationMode: 'raw-key', runStatus: 'running' })
  for (let i = 1; i <= 25; i += 1) {
    pushWorkerSample(state, 0, {
      address: `0x000000000000000000000000000000000000${String(i).padStart(4, '0')}`,
      matchedPrefixLen: (i % 4) + 1, targetLen: 4, matchedPatternLabel: `pat-${i}`, attempts: i * 10,
    }, undefined, 1_000 + i)
  }
  for (let i = 1; i <= 3; i += 1) {
    pushWorkerSample(state, 2, { address: `0xaaaa00000000000000000000000000000000000${i}`, matchedPrefixLen: 2, targetLen: 5, matchedPatternLabel: 'p2', attempts: i * 5 }, undefined, 2_000 + i)
  }
  const snap = forceWorkerLogSnapshot(state, 3_000)
  const w0 = snap.workers[0], w1 = snap.workers[1], w2 = snap.workers[2]
  assert(
    Boolean(w0) && w0.events.length === WORKER_LOG_RING_CAPACITY && w0.events[0]?.patternLabel === 'pat-25' &&
      w0.events[19]?.patternLabel === 'pat-6' && w0.lastEvent?.patternLabel === 'pat-25' &&
      w1?.events.length === 0 && w2?.events.length === 3,
    'ring buffer keeps max 20 newest-first events per worker independently'
  )
}

// 2. Zero secret keys retained on WorkerLogEvent or WorkerRecentMatch even if noisy properties exist on runtime inputs
{
  const state = createWorkerLogState({ workerCount: 2, generationMode: 'seed-12', runStatus: 'running' })
  const noisySample = {
    address: '0xdead000000000000000000000000000000000001', matchedPrefixLen: 4, targetLen: 4, matchedPatternLabel: 'dead', attempts: 42,
    privateKey: '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    seedPhrase: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
    mnemonic: 'abandon abandon about', wif: 'L12345', secret: 'topsecret',
  }
  pushWorkerSample(state, 0, noisySample, undefined, 5_000)
  const noisyMatch = {
    id: 'm1', address: '0xdead000000000000000000000000000000000001', matchedPattern: 'dead*', matchedLabel: 'dead', attempts: 42, elapsedMs: 120,
    privateKey: '0x999', seedPhrase: 'abandon abandon', mnemonic: 'abandon abandon', wif: 'KwDi',
  }
  recordWorkerMatch(state, noisyMatch)
  const snap = forceWorkerLogSnapshot(state, 5_000)
  const ev = snap.workers[0]?.lastEvent
  const serialized = JSON.stringify(snap)
  const onlyAllowedEventKeys = ev ? Object.keys(ev).every((k) => ALLOWED_EVENT_KEYS.has(k)) : false
  const noForbiddenStrings = FORBIDDEN_KEYS.every((k) => !serialized.includes(k) && !serialized.includes('abandon'))
  assert(onlyAllowedEventKeys && noForbiddenStrings, 'secret fields never reach worker events or match strip')
}

// 3. Near-misses counted numerically only (no stored near-miss list)
{
  const state = createWorkerLogState({ workerCount: 2, runStatus: 'running' })
  for (let i = 0; i < 35; i += 1) {
    pushWorkerSample(state, i % 2, { address: `0x0000${String(i).padStart(36, 'a')}`, matchedPrefixLen: 3, targetLen: 4, isNearMiss: true }, undefined, 10_000 + i)
  }
  const snap = forceWorkerLogSnapshot(state, 10_500)
  const hasAnyList = Object.keys(state).some((k) => k.toLowerCase().includes('nearmisslist')) ||
    Object.keys(snap).some((k) => Array.isArray(Reflect.get(snap, k)) && k !== 'workers' && k !== 'recentMatches')
  assert(snap.nearMissCount === 35 && !hasAnyList, 'near-misses are counted only (35) and never stored in a list')
}

// 4. Snapshot throttling (~4/s = 250ms) and hidden tab pause
{
  const state = createWorkerLogState({ workerCount: 2, runStatus: 'running' })
  const s0 = getWorkerLogSnapshotIfDue(state, 0), s1 = getWorkerLogSnapshotIfDue(state, 50)
  const s2 = getWorkerLogSnapshotIfDue(state, 249), s3 = getWorkerLogSnapshotIfDue(state, WORKER_LOG_SNAPSHOT_INTERVAL_MS)
  setWorkerLogHidden(state, true)
  const sHidden = getWorkerLogSnapshotIfDue(state, 1_000)
  setWorkerLogHidden(state, false)
  const sVisible = getWorkerLogSnapshotIfDue(state, 1_010)
  assert(
    s0 !== null && s1 === null && s2 === null && s3 !== null && sHidden === null && sVisible !== null,
    'snapshot throttles at 250ms (~4/s), pauses while hidden, and resumes when visible'
  )
}

// 5. Pause & Clear behavior + worker lifecycle states + bestQuality monotonicity
{
  const state = createWorkerLogState({ workerCount: 3, generationMode: 'seed-12', runStatus: 'idle' })
  const idleSnap = forceWorkerLogSnapshot(state, 0)
  setWorkerRunStatus(state, 'running')
  const warmSnap = forceWorkerLogSnapshot(state, 10)
  pushWorkerSample(state, 0, { address: '0x1111000000000000000000000000000000000000', matchedPrefixLen: 4, targetLen: 5, attempts: 100 }, {
    attempts: 250, attemptsPerSec: 12000, seedsPerSec: 1500, elapsedMs: 2400, nearMissCount: 7,
    perWorkerSpeeds: [6500, 5500, 0], perWorkerAttempts: [130, 120, 0],
  }, 20)
  pushWorkerSample(state, 0, { address: '0x2222000000000000000000000000000000000000', matchedPrefixLen: 1, targetLen: 5, attempts: 140 }, undefined, 30)
  const runSnap = forceWorkerLogSnapshot(state, 300)
  const pausedSnap = setWorkerLogPaused(state, true)
  const sWhilePaused = getWorkerLogSnapshotIfDue(state, 2_000)
  pushWorkerSample(state, 0, { address: '0x3333000000000000000000000000000000000000', matchedPrefixLen: 5, targetLen: 5 }, undefined, 2_001)
  const afterPausedPush = forceWorkerLogSnapshot(state, 2_002)
  setWorkerLogPaused(state, false)
  const clearedSnap = clearWorkerLog(state)
  setWorkerRunStatus(state, 'stopped')
  const stoppedSnap = forceWorkerLogSnapshot(state, 2_500)
  assert(
    idleSnap.workers[0]?.state === 'idle' && warmSnap.workers[0]?.state === 'warming' &&
      runSnap.workers[0]?.state === 'running' && runSnap.workers[2]?.state === 'warming' &&
      runSnap.workers[0]?.bestQualityPct === 80 && runSnap.workers[0]?.speed === 6500 &&
      runSnap.workers[0]?.tries === 140 && runSnap.seedsPerSec === 1500 && runSnap.attemptsPerSec === 12000 &&
      runSnap.bestMatch?.matchedLen === 4 && runSnap.elapsedMs === 2400 &&
      pausedSnap.workers[0]?.state === 'paused' && sWhilePaused === null && afterPausedPush.workers[0]?.events.length === 2 &&
      clearedSnap.workers[0]?.events.length === 0 && clearedSnap.nearMissCount === 0 && clearedSnap.bestMatch === null &&
      stoppedSnap.workers[0]?.state === 'stopped',
    'tracks worker states (idle/warming/running/paused/stopped), aggregates, bestQualityPct, Pause freeze, and Clear'
  )
}

// 6. Recent matches capped at 5 newest unique addresses
{
  const state = createWorkerLogState({ workerCount: 2, runStatus: 'running' })
  for (let i = 1; i <= 7; i += 1) {
    recordWorkerMatch(state, { id: `m-${i}`, address: `0xcafe00000000000000000000000000000000000${i}`, matchedPattern: 'cafe*', attempts: i * 100, elapsedMs: i * 50 })
  }
  const snap = forceWorkerLogSnapshot(state, 100)
  assert(
    snap.recentMatches.length === WORKER_LOG_RECENT_MATCHES_MAX && snap.recentMatches[0]?.id === 'm-7' && snap.recentMatches[4]?.id === 'm-3',
    'caps recentMatches strip at last 5 deduplicated matches'
  )
}

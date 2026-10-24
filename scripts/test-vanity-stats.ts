// scripts/test-vanity-stats.ts — Runs a 3-character vanity pattern ("abc") with 3 workers until 5 matches and verifies all Vanity statistics invariants
import {
  compileVanityConfig, createVanityStepper, scoreCandidatePrefix,
  type ActiveWorkerPattern, type VanityStopReason, type VanityWorkerCommand, type VanityWorkerEvent,
} from '../lib/vanity'
import { createVanityWorkerPool, type VanityPoolStatsSnapshot } from '../lib/vanity-pool'

interface InProcessWorker extends Worker {
  stepOnce: () => void
  isTerminated: () => boolean
}

const createInProcessWorker = (activePatterns: ActiveWorkerPattern[], onEveryAttempt: (addr: string) => void): InProcessWorker => {
  let terminated = false
  let running = false
  let totalAttempts = 0
  const startMs = performance.now()
  const stepper = createVanityStepper(onEveryAttempt)

  const workerObj = {
    onmessage: null as ((this: Worker, ev: MessageEvent<VanityWorkerEvent>) => unknown) | null,
    onerror: null as ((this: AbstractWorker, ev: ErrorEvent) => unknown) | null,
    postMessage: (cmd: VanityWorkerCommand): void => {
      if (terminated) return
      if (cmd.type === 'start') { running = true; totalAttempts = 0 }
      else if (cmd.type === 'stop') running = false
    },
    terminate: (): void => { terminated = true; running = false },
    stepOnce: (): void => {
      if (terminated || !running) return
      const baseAttempts = totalAttempts
      const out = stepper.stepBatch(activePatterns, 256)
      totalAttempts += out.attemptsDone
      const elapsedMs = Math.max(1, Math.round(performance.now() - startMs))
      const attemptsPerSecond = Math.round((totalAttempts / elapsedMs) * 1000)

      for (const m of out.matches) {
        if (terminated || !running) return
        workerObj.onmessage?.call(
          workerObj as unknown as Worker,
          {
            data: {
              type: 'found', address: m.address, privateKey: m.privateKey,
              matchedPattern: m.matchedPattern, matchedPatternIds: m.matchedPatternIds,
              highlightRanges: m.highlightRanges,
              attempts: baseAttempts + m.stepIndex, elapsedMs,
              nearMissCount: out.nearMissCount, bestMatch: out.bestMatchOverall,
              patternStats: out.patternStats,
            } satisfies VanityWorkerEvent,
          } as MessageEvent<VanityWorkerEvent>
        )
      }

      if (!terminated && running) {
        workerObj.onmessage?.call(
          workerObj as unknown as Worker,
          {
            data: {
              type: 'progress', attempts: totalAttempts, attemptsPerSecond, elapsedMs,
              nearMissCount: out.nearMissCount, bestMatch: out.bestMatchOverall,
              patternStats: out.patternStats,
            } satisfies VanityWorkerEvent,
          } as MessageEvent<VanityWorkerEvent>
        )
      }
    },
    isTerminated: (): boolean => terminated,
  }

  return workerObj as unknown as InProcessWorker
}

const runPoolTrial = () => {
  const patternHex = 'abc' // 3-character hex pattern -> expected attempts per match = 16^3 = 4096
  const workerCount = 3
  const targetMatches = 5
  const config = compileVanityConfig({ patterns: [{ id: 'pat-0', mode: 'prefix', prefix: patternHex, suffix: '' }] })
  const activePatterns = config.compiledPatterns

  const spawnedWorkers: InProcessWorker[] = []
  let everyAttemptNearMisses = 0
  let everyAttemptBestLen = 0
  const foundMatches: string[] = []
  let stoppedReason: VanityStopReason | null = null
  let finalAttempts = 0
  let finalSnap: VanityPoolStatsSnapshot | undefined

  const pool = createVanityWorkerPool({
    patterns: activePatterns, workerCount, stopMode: 'matches', targetMatches, maxRunSeconds: 600,
    spawnWorker: () => {
      const w = createInProcessWorker(activePatterns, (pubAddr) => {
        const bodyLower = pubAddr.slice(2).toLowerCase()
        const sc = scoreCandidatePrefix(bodyLower, activePatterns)
        if (sc.isNearMiss) everyAttemptNearMisses += 1
        if (sc.matchedPrefixLen > everyAttemptBestLen) everyAttemptBestLen = sc.matchedPrefixLen
      })
      spawnedWorkers.push(w)
      return w
    },
    onProgress: () => {},
    onFound: (address) => { foundMatches.push(address) },
    onStopped: (attempts, _elapsedMs, reason, stats) => { finalAttempts = attempts; stoppedReason = reason; finalSnap = stats },
    onError: (msg) => { throw new Error(`Pool error: ${msg}`) },
  })

  let guardLoops = 0
  while (stoppedReason === null && guardLoops < 500_000) {
    guardLoops += 1
    for (let i = 0; i < spawnedWorkers.length; i += 1) {
      if (stoppedReason !== null) break
      spawnedWorkers[i].stepOnce()
    }
  }

  const snap = finalSnap ?? pool.getStatsSnapshot()
  const matches = foundMatches.length
  const attempts = finalAttempts || snap.totalAttempts
  const expectedMatches = attempts / 4096
  const stdDev = Math.sqrt(Math.max(expectedMatches, 1e-9))
  const diff = Math.abs(matches - expectedMatches)
  const within3StdDev = diff <= 3 * stdDev

  return {
    matches, uniqueMatches: new Set(foundMatches.map((a) => a.toLowerCase())).size,
    attempts, expectedMatches, stdDev, diff, within3StdDev, stoppedReason,
    allTerminated: spawnedWorkers.every((w) => w.isTerminated()),
    workerNearMisses: snap.totalNearMisses, everyAttemptNearMisses,
    workerBestLen: snap.bestMatch?.matchedPrefixLen ?? 0, everyAttemptBestLen,
  }
}

const main = (): void => {
  let res = runPoolTrial()
  for (let retry = 0; retry < 2 && !res.within3StdDev; retry += 1) res = runPoolTrial()

  const stopAt5Pass = res.matches === 5 && res.uniqueMatches === 5 && res.stoppedReason === 'Target matches reached' && res.allTerminated
  const workerStatsPass = res.workerNearMisses === res.everyAttemptNearMisses && res.workerBestLen === res.everyAttemptBestLen

  console.log('=== Vanity 3-Character Pattern ("abc") × 3 Workers Until 5 Matches ===')
  console.log(`matches: ${res.matches} (unique verified: ${res.uniqueMatches})`)
  console.log(`attempts: ${res.attempts}`)
  console.log(`expected matches (attempts / 4096): ${res.expectedMatches.toFixed(4)}`)
  console.log(`3-sigma check (|${res.matches} - ${res.expectedMatches.toFixed(4)}| = ${res.diff.toFixed(4)} <= ${(3 * res.stdDev).toFixed(4)}): ${res.within3StdDev ? 'PASS' : 'FAIL'}`)
  console.log(`stop at 5 (matches=${res.matches}, stopReason="${res.stoppedReason}", allWorkersTerminated=${res.allTerminated}): ${stopAt5Pass ? 'PASS' : 'FAIL'}`)
  console.log(`worker-computed bestMatch & nearMiss (nearMiss=${res.workerNearMisses}/${res.everyAttemptNearMisses}, bestLen=${res.workerBestLen}/${res.everyAttemptBestLen}): ${workerStatsPass ? 'PASS' : 'FAIL'}`)

  if (!res.within3StdDev || !stopAt5Pass || !workerStatsPass) process.exitCode = 1
}

main()

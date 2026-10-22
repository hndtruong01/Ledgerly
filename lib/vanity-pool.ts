// lib/vanity-pool.ts — Multi-worker pool manager with time/attempt stop limits, stop reasons, and 3-second benchmark
import {
  clampWorkerCount,
  verifyAndFormatMatch,
  type ActiveWorkerPattern,
  type VanityCandidateSample,
  type VanityStopMode,
  type VanityStopReason,
  type VanityWorkerCommand,
  type VanityWorkerEvent,
} from '@/lib/vanity'

export interface VanityPoolCallbacks {
  onProgress: (attempts: number, attemptsPerSecond: number, elapsedMs: number) => void
  onSample?: (sample: VanityCandidateSample, workerAttemptsPerSec: number) => void
  onFound: (
    address: string,
    privateKey: `0x${string}`,
    matchedPattern: string,
    highlightRanges: Array<[number, number]>,
    attempts: number,
    elapsedMs: number
  ) => void
  onStopped: (attempts: number, elapsedMs: number, reason: VanityStopReason) => void
  onError: (message: string) => void
}

export const createVanityWorkerPool = (
  params: {
    patterns: ActiveWorkerPattern[]
    workerCount?: number
    stopMode?: VanityStopMode
    targetMatches?: number
    targetSeconds?: number
    maxRunSeconds?: number
    maxAttempts?: number
    spawnWorker: () => Worker
  } & VanityPoolCallbacks
): { stop: () => void; workerCount: number } => {
  const count = clampWorkerCount(params.workerCount)
  const stopMode = params.stopMode ?? 'matches'
  const maxMatches = Math.max(1, Math.min(50, params.targetMatches ?? 5))
  const modeDurationSec = stopMode === 'duration' ? Math.max(1, Math.min(86_400, params.targetSeconds ?? 30)) : 86_400
  const hardLimitSec = Math.max(1, Math.min(86_400, params.maxRunSeconds ?? 600))
  const effectiveLimitMs = Math.min(modeDurationSec, hardLimitSec) * 1000
  const maxAttemptsCap = params.maxAttempts && params.maxAttempts > 0 ? Math.floor(params.maxAttempts) : 0

  const workers: Worker[] = []
  const attemptsByWorker = new Array<number>(count).fill(0)
  const seenAddresses = new Set<string>()
  const startTimeMs = performance.now()
  let active = true
  let durationTimer: ReturnType<typeof setTimeout> | null = null

  const getTotal = (): number => attemptsByWorker.reduce((sum, n) => sum + n, 0)
  const terminateAll = (): void => {
    active = false
    if (durationTimer) {
      clearTimeout(durationTimer)
      durationTimer = null
    }
    while (workers.length > 0) workers.pop()?.terminate()
  }

  const finishWithReason = (reason: VanityStopReason): void => {
    if (!active) return
    const total = getTotal()
    const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
    terminateAll()
    params.onStopped(total, elapsedMs, reason)
  }

  durationTimer = setTimeout(() => {
    finishWithReason('time limit')
  }, effectiveLimitMs)

  for (let idx = 0; idx < count; idx += 1) {
    const worker = params.spawnWorker()
    workers.push(worker)
    worker.onmessage = (e: MessageEvent<VanityWorkerEvent>): void => {
      if (!active) return
      const ev = e.data
      if (ev.type === 'progress') {
        attemptsByWorker[idx] = ev.attempts
        const total = getTotal()
        const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
        params.onProgress(total, Math.round((total / elapsedMs) * 1000), elapsedMs)
        if (maxAttemptsCap > 0 && total >= maxAttemptsCap) {
          finishWithReason('attempts limit')
        }
      } else if (ev.type === 'sample') {
        params.onSample?.(ev.sample, ev.workerAttemptsPerSec)
      } else if (ev.type === 'found') {
        attemptsByWorker[idx] = ev.attempts
        const total = getTotal()
        const elapsedMs = Math.max(1, Math.round(performance.now() - startTimeMs))
        try {
          const verified = verifyAndFormatMatch(ev.privateKey, ev.address)
          const lower = verified.toLowerCase()
          if (seenAddresses.has(lower)) return
          seenAddresses.add(lower)
          params.onFound(verified, ev.privateKey, ev.matchedPattern, ev.highlightRanges, total, elapsedMs)
          if (stopMode === 'matches' && seenAddresses.size >= maxMatches) {
            finishWithReason('matched')
            return
          }
          if (maxAttemptsCap > 0 && total >= maxAttemptsCap) {
            finishWithReason('attempts limit')
          }
        } catch (err: unknown) {
          terminateAll()
          params.onError(err instanceof Error ? err.message : 'Verification failed')
        }
      } else if (ev.type === 'error') {
        terminateAll()
        params.onError(ev.message)
      }
    }
    worker.onerror = (err: ErrorEvent): void => {
      if (!active) return
      terminateAll()
      params.onError(err.message || 'Vanity worker execution error')
    }
    worker.postMessage({ type: 'start', patterns: params.patterns } satisfies VanityWorkerCommand)
  }

  return {
    workerCount: count,
    stop: (): void => finishWithReason('user'),
  }
}

export const runVanityBenchmark = (params: {
  workerCount: number
  durationMs?: number
  spawnWorker: () => Worker
  onUpdate?: (rate: number, elapsedMs: number) => void
  onComplete: (measuredSpeed: number) => void
}): { cancel: () => void } => {
  const durationSec = Math.max(1, Math.round((params.durationMs ?? 3000) / 1000))
  let latestRate = 0
  const pool = createVanityWorkerPool({
    patterns: [
      {
        id: 'bench',
        mode: 'prefix',
        label: 'Benchmark',
        cleanPrefix: 'ffffffffffff',
        cleanSuffix: '',
        length: 12,
        freeChars: false,
        caseSensitive: false,
      },
    ],
    workerCount: params.workerCount,
    stopMode: 'duration',
    targetSeconds: durationSec,
    maxRunSeconds: durationSec,
    spawnWorker: params.spawnWorker,
    onProgress: (_total, rate, elapsed) => {
      if (rate > 0) latestRate = rate
      params.onUpdate?.(rate, elapsed)
    },
    onFound: () => {},
    onStopped: (total, elapsedMs) => {
      const computed = elapsedMs > 0 ? Math.round((total / elapsedMs) * 1000) : latestRate
      params.onComplete(Math.max(1000, computed || latestRate))
    },
    onError: () => {
      params.onComplete(Math.max(1000, latestRate))
    },
  })
  return { cancel: () => pool.stop() }
}

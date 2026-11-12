// lib/vanity-seed-pool.ts — Multi-worker pool coordinator and speed benchmark for vanity seed generation
import type { ActiveWorkerPattern } from '@/lib/vanity'
import { getAddressesPerSeedForScanMode, type Bip44DerivationPath } from '@/lib/vanity-seed-core'
import type { VanitySeedScanMode, VanitySeedWorkerCommand, VanitySeedWorkerEvent } from '@/lib/vanity-seed-worker'
import type { VanityStopReason } from '@/lib/vanity-rules'

export interface VanitySeedMatchHit {
  address: string
  mnemonic: string
  derivationPath: Bip44DerivationPath
  accountIndex: number
  matchedPattern: string
  matchedLabel?: string
  matchedPatternIds: string[]
  highlightRanges: Array<[number, number]>
  attempts: number
  elapsedMs: number
}

export interface CreateVanitySeedWorkerPoolOptions {
  patterns: ActiveWorkerPattern[]
  workerCount: number
  scanMode: VanitySeedScanMode
  targetMatches: number
  maxRunSeconds?: number
  maxAttempts?: number
  spawnWorker: () => Worker
  onProgress: (totalAttempts: number, attemptsPerSecond: number, elapsedMs: number, seedsPerSecond: number) => void
  onFound: (hit: VanitySeedMatchHit) => void
  onStopped: (totalAttempts: number, elapsedMs: number, reason: VanityStopReason) => void
  onError: (message: string) => void
}

export interface VanitySeedWorkerPoolHandle {
  stop: () => void
}

export const createVanitySeedWorkerPool = (options: CreateVanitySeedWorkerPoolOptions): VanitySeedWorkerPoolHandle => {
  const { patterns, workerCount, scanMode, targetMatches, maxRunSeconds, maxAttempts, spawnWorker, onProgress, onFound, onStopped, onError } = options

  const workers: Worker[] = []
  const workerAttempts = new Map<number, number>()
  const workerSeeds = new Map<number, number>()
  let isStopped = false
  let matchCount = 0
  const startTimeMs = performance.now()
  let maxTimeTimer: ReturnType<typeof setTimeout> | null = null

  const calculateTotals = (): { totalAttempts: number; rate: number; seedsRate: number; elapsed: number } => {
    let sumAttempts = 0
    let sumSeeds = 0
    workerAttempts.forEach((cnt) => { sumAttempts += cnt })
    workerSeeds.forEach((cnt) => { sumSeeds += cnt })
    const elapsed = Math.max(1, Math.round(performance.now() - startTimeMs))
    return {
      totalAttempts: sumAttempts,
      rate: Math.round((sumAttempts / elapsed) * 1000),
      seedsRate: Math.round((sumSeeds / elapsed) * 1000),
      elapsed,
    }
  }

  const stopAll = (reason: VanityStopReason): void => {
    if (isStopped) return
    isStopped = true
    if (maxTimeTimer) clearTimeout(maxTimeTimer)
    const { totalAttempts, elapsed } = calculateTotals()
    const stopCmd: VanitySeedWorkerCommand = { type: 'stop' }
    for (const w of workers) {
      w.postMessage(stopCmd)
      w.terminate()
    }
    onStopped(totalAttempts, elapsed, reason)
  }

  if (typeof maxRunSeconds === 'number' && maxRunSeconds > 0) {
    maxTimeTimer = setTimeout(() => stopAll('Time limit reached'), maxRunSeconds * 1000)
  }

  for (let idx = 0; idx < workerCount; idx += 1) {
    const workerIndex = idx
    workerAttempts.set(workerIndex, 0)
    workerSeeds.set(workerIndex, 0)
    const worker = spawnWorker()
    workers.push(worker)

    worker.onmessage = (e: MessageEvent<VanitySeedWorkerEvent>): void => {
      if (isStopped) return
      const ev = e.data
      if (ev.type === 'progress') {
        workerAttempts.set(workerIndex, ev.attempts)
        workerSeeds.set(workerIndex, ev.seeds)
        const { totalAttempts, rate, seedsRate, elapsed } = calculateTotals()
        onProgress(totalAttempts, rate, elapsed, seedsRate)
        if (typeof maxAttempts === 'number' && maxAttempts > 0 && totalAttempts >= maxAttempts) {
          stopAll('Attempts limit reached')
        }
        return
      }
      if (ev.type === 'found') {
        workerAttempts.set(workerIndex, ev.attempts)
        workerSeeds.set(workerIndex, ev.seeds)
        matchCount += 1
        onFound({
          address: ev.address,
          mnemonic: ev.mnemonic,
          derivationPath: ev.derivationPath,
          accountIndex: ev.accountIndex,
          matchedPattern: ev.matchedPattern,
          matchedLabel: ev.matchedLabel,
          matchedPatternIds: ev.matchedPatternIds,
          highlightRanges: ev.highlightRanges,
          attempts: ev.attempts,
          elapsedMs: ev.elapsedMs,
        })
        if (targetMatches > 0 && matchCount >= targetMatches) {
          stopAll('Target matches reached')
        }
        return
      }
      if (ev.type === 'error') {
        stopAll('User stop')
        onError(ev.message)
      }
    }

    worker.onerror = (err): void => {
      if (isStopped) return
      stopAll('User stop')
      onError(err.message || 'Worker thread error')
    }

    const startCmd: VanitySeedWorkerCommand = { type: 'start', patterns, scanMode }
    worker.postMessage(startCmd)
  }

  return { stop: () => stopAll('User stop') }
}

export interface RunVanitySeedBenchmarkOptions {
  workerCount: number
  scanMode: VanitySeedScanMode
  durationMs?: number
  spawnWorker: () => Worker
  onUpdate: (addressesPerSec: number, seedsPerSec: number) => void
  onComplete: (finalAddressesPerSec: number, finalSeedsPerSec: number) => void
}

export const runVanitySeedBenchmark = (
  options: RunVanitySeedBenchmarkOptions
): { cancel: () => void } => {
  const { workerCount, scanMode, durationMs = 3000, spawnWorker, onUpdate, onComplete } = options
  const addrsPerSeed = getAddressesPerSeedForScanMode(scanMode)
  const dummyPattern: ActiveWorkerPattern = {
    id: 'bench-dummy',
    mode: 'prefix',
    label: 'bench',
    cleanPrefix: 'deadbeef12345678',
    cleanSuffix: '',
    length: 16,
    freeChars: false,
    caseSensitive: false,
  }

  const pool = createVanitySeedWorkerPool({
    patterns: [dummyPattern],
    workerCount,
    scanMode,
    targetMatches: 999999,
    spawnWorker,
    onProgress: (_total, rate, _elapsed, seedsRate) => {
      onUpdate(rate, seedsRate > 0 ? seedsRate : Math.round(rate / addrsPerSeed))
    },
    onFound: () => {},
    onStopped: (total, elapsed) => {
      const finalRate = elapsed > 0 ? Math.round((total / elapsed) * 1000) : 0
      onComplete(finalRate, Math.round(finalRate / addrsPerSeed))
    },
    onError: () => onComplete(0, 0),
  })

  const timer = setTimeout(() => pool.stop(), durationMs)
  return {
    cancel: () => {
      clearTimeout(timer)
      pool.stop()
    },
  }
}

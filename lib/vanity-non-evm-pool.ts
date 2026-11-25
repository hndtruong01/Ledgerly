// lib/vanity-non-evm-pool.ts — Multi-worker pool coordinator and live benchmark runner for non-EVM (BTC/SOL/TRX/SUI/APT) Vanity generation
import type { Base58PlacementMode, Base58VanityChain, NonEvmSecretMode } from '@/lib/vanity-base58'
import type { NonEvmWorkerCommand, NonEvmWorkerEvent } from '@/lib/vanity-non-evm-worker'

export interface NonEvmPoolMatchPayload {
  address: string
  secretHex: string
  secretFormatted: string
  secretMode: NonEvmSecretMode
  derivationPath?: string
  totalAttempts: number
  elapsedMs: number
}

const createNonEvmWorker = (): Worker =>
  new Worker(new URL('@/lib/vanity-non-evm-worker.ts', import.meta.url), { type: 'module' })

export const runNonEvmBenchmark = (params: {
  workerCount: number
  chain: Base58VanityChain
  secretMode: NonEvmSecretMode
  durationMs?: number
  onComplete: (keysPerSecond: number) => void
}): { cancel: () => void } => {
  const count = Math.max(1, Math.min(16, Math.floor(params.workerCount || 1)))
  const durationMs = params.durationMs ?? 450
  const workers: Worker[] = []
  let cancelled = false
  let doneCount = 0
  let totalAttempts = 0
  let maxElapsedMs = 1

  const cleanup = (): void => {
    for (const w of workers) w.terminate()
    workers.length = 0
  }

  for (let i = 0; i < count; i += 1) {
    const w = createNonEvmWorker()
    workers.push(w)
    w.onmessage = (e: MessageEvent<NonEvmWorkerEvent>): void => {
      if (cancelled) return
      const ev = e.data
      if (ev.type === 'benchmark-result') {
        totalAttempts += ev.attempts
        maxElapsedMs = Math.max(maxElapsedMs, ev.elapsedMs)
        doneCount += 1
        if (doneCount >= count) {
          cleanup()
          const speed = Math.max(10, Math.round((totalAttempts / Math.max(1, maxElapsedMs)) * 1000))
          params.onComplete(speed)
        }
      } else if (ev.type === 'error') {
        doneCount += 1
        if (doneCount >= count) {
          cleanup()
          params.onComplete(0)
        }
      }
    }
    w.onerror = (): void => {
      if (cancelled) return
      doneCount += 1
      if (doneCount >= count) {
        cleanup()
        params.onComplete(0)
      }
    }
    const cmd: NonEvmWorkerCommand = {
      type: 'benchmark',
      chain: params.chain,
      secretMode: params.secretMode,
      durationMs,
    }
    w.postMessage(cmd)
  }

  return {
    cancel: (): void => {
      cancelled = true
      cleanup()
    },
  }
}

export const startNonEvmVanityPool = (params: {
  workerCount: number
  chain: Base58VanityChain
  secretMode: NonEvmSecretMode
  mode: Base58PlacementMode
  effectivePattern: string
  caseSensitive: boolean
  onProgress: (totalAttempts: number, elapsedMs: number, speedPerSec: number) => void
  onMatch: (match: NonEvmPoolMatchPayload) => void
  onError: (message: string) => void
}): { stop: () => void } => {
  const count = Math.max(1, Math.min(16, Math.floor(params.workerCount || 1)))
  const workers: Worker[] = []
  const perWorkerAttempts: number[] = new Array(count).fill(0)
  const startMs = performance.now()
  let stopped = false
  let lastProgressFlush = 0

  const stopAll = (): void => {
    if (stopped) return
    stopped = true
    for (const w of workers) w.terminate()
    workers.length = 0
  }

  const sumAttempts = (): number => {
    let sum = 0
    for (let i = 0; i < perWorkerAttempts.length; i += 1) sum += perWorkerAttempts[i]
    return sum
  }

  for (let idx = 0; idx < count; idx += 1) {
    const w = createNonEvmWorker()
    workers.push(w)
    w.onmessage = (e: MessageEvent<NonEvmWorkerEvent>): void => {
      if (stopped) return
      const ev = e.data
      if (ev.type === 'progress') {
        perWorkerAttempts[idx] = ev.attempts
        const now = performance.now()
        if (now - lastProgressFlush >= 200) {
          lastProgressFlush = now
          const total = sumAttempts()
          const elapsed = Math.max(1, Math.round(now - startMs))
          params.onProgress(total, elapsed, Math.round((total / elapsed) * 1000))
        }
      } else if (ev.type === 'match') {
        perWorkerAttempts[idx] = ev.attempts
        const total = sumAttempts()
        const elapsed = Math.max(1, Math.round(performance.now() - startMs))
        stopAll()
        params.onMatch({
          address: ev.address,
          secretHex: ev.secretHex,
          secretFormatted: ev.secretFormatted,
          secretMode: ev.secretMode,
          derivationPath: ev.derivationPath,
          totalAttempts: total,
          elapsedMs: elapsed,
        })
      } else if (ev.type === 'error') {
        stopAll()
        params.onError(ev.message)
      }
    }
    w.onerror = (err: ErrorEvent): void => {
      if (stopped) return
      stopAll()
      params.onError(err.message || 'Non-EVM Vanity worker failed')
    }
    const cmd: NonEvmWorkerCommand = {
      type: 'search',
      chain: params.chain,
      secretMode: params.secretMode,
      mode: params.mode,
      effectivePattern: params.effectivePattern,
      caseSensitive: params.caseSensitive,
    }
    w.postMessage(cmd)
  }

  return { stop: stopAll }
}

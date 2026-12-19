// lib/partial-key-recovery/bsgs-runner.ts — Interruptible chunked Baby-Step Giant-Step worker runner (zero main-thread stalls)
import {
  batchProjectiveToAffineX,
  isPointInfinity,
  prepareBsgsTarget,
  verifyBsgsCandidate,
  type BsgsSolution,
  type CurvePoint,
} from './bsgs-math'
import { bigIntCeilSqrt, BSGS_MAX_COMBINATIONS } from './engine-selector'
import type { ContiguousBlankRange } from './recovery-types'

const CHUNK_SIZE = 2048
const PROGRESS_INTERVAL_MS = 200
const ZERO = BigInt(0)

export interface BsgsProgressUpdate {
  readonly phase: 'baby' | 'giant'
  readonly babyStepsBuilt: number
  readonly babyStepsTotal: number
  readonly giantStepsDone: number
  readonly maxGiantSteps: number
  readonly ratePerSec: number
  readonly elapsedMs: number
  readonly estMemoryKb: number
}

export interface BsgsRunnerInput {
  readonly targetPublicKey: string
  readonly range: ContiguousBlankRange
  readonly onProgress?: (progress: BsgsProgressUpdate) => void
  readonly onMatch?: (solution: BsgsSolution, totalSteps: number) => void
  readonly onFinished?: (found: boolean, totalSteps: number) => void
  readonly onError?: (message: string) => void
}

export interface BsgsRunnerHandle {
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
}

export const startBsgsSearch = (input: BsgsRunnerInput): BsgsRunnerHandle => {
  const { targetPublicKey, range, onProgress, onMatch, onFinished, onError } = input
  if (!range.isContiguous || range.totalCombinations <= ZERO) {
    setTimeout(() => onError?.('BSGS requires a valid contiguous blank range'), 0)
    return { pause: () => {}, resume: () => {}, stop: () => {} }
  }
  if (range.totalCombinations > BSGS_MAX_COMBINATIONS) {
    setTimeout(() => onError?.('Range exceeds 32-bit BSGS memory cap — use Pollard\'s Kangaroo'), 0)
    return { pause: () => {}, resume: () => {}, stop: () => {} }
  }

  let prepared: ReturnType<typeof prepareBsgsTarget>
  try {
    prepared = prepareBsgsTarget(targetPublicKey, range)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Invalid target public key'
    setTimeout(() => onError?.(msg), 0)
    return { pause: () => {}, resume: () => {}, stop: () => {} }
  }

  const mBig = bigIntCeilSqrt(range.totalCombinations)
  const babyStepsTotal = Number(mBig)
  const maxGiantSteps = Number((range.totalCombinations + mBig - BigInt(1)) / mBig)
  const estMemoryKb = Math.max(1, Math.ceil((babyStepsTotal * 96) / 1024))
  const babyTable = new Map<string, number>()

  let isStopped = false
  let isPaused = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let phase: 'baby' | 'giant' = 'baby'
  let babyBuilt = 1
  let giantDone = 0
  let babyCur = prepared.gPrime
  let giantCur = prepared.adjustedPoint
  const negGiantStep = prepared.gPrime.multiply(mBig).negate()

  const startMs = performance.now()
  let pausedAccumMs = 0
  let pauseStartMs = 0
  let lastEmitMs = -PROGRESS_INTERVAL_MS

  const elapsedNow = (): number => Math.max(1, Math.round(performance.now() - startMs - pausedAccumMs))
  const emitProgress = (force = false): void => {
    const now = performance.now()
    if (!force && now - lastEmitMs < PROGRESS_INTERVAL_MS) return
    lastEmitMs = now
    const elapsedMs = elapsedNow()
    const ops = babyBuilt + giantDone
    onProgress?.({
      phase,
      babyStepsBuilt: babyBuilt,
      babyStepsTotal,
      giantStepsDone: giantDone,
      maxGiantSteps,
      ratePerSec: Math.round((ops * 1000) / elapsedMs),
      elapsedMs,
      estMemoryKb,
    })
  }

  const finish = (found: boolean, sol?: BsgsSolution): void => {
    isStopped = true
    if (timer) { clearTimeout(timer); timer = null }
    emitProgress(true)
    if (sol) onMatch?.(sol, babyBuilt + giantDone)
    onFinished?.(found, babyBuilt + giantDone)
  }

  // Handle x = 0 immediately
  if (isPointInfinity(prepared.adjustedPoint)) {
    setTimeout(() => {
      const sol = verifyBsgsCandidate(ZERO, range, prepared.targetPoint)
      finish(Boolean(sol), sol ?? undefined)
    }, 0)
    return { pause: () => {}, resume: () => {}, stop: () => { isStopped = true } }
  }

  const runChunk = (): void => {
    if (isStopped || isPaused) return
    try {
      if (phase === 'baby') {
        const end = Math.min(babyStepsTotal, babyBuilt + CHUNK_SIZE)
        const count = end - babyBuilt
        const pts: CurvePoint[] = new Array(count)
        for (let k = 0; k < count; k += 1) {
          pts[k] = babyCur
          babyCur = babyCur.add(prepared.gPrime)
        }
        const xs = batchProjectiveToAffineX(pts)
        for (let k = 0; k < count; k += 1) {
          babyTable.set(xs[k].toString(16), babyBuilt + k)
        }
        babyBuilt = end
        if (babyBuilt >= babyStepsTotal) phase = 'giant'
      } else {
        const end = Math.min(maxGiantSteps, giantDone + CHUNK_SIZE)
        const count = end - giantDone
        const pts: CurvePoint[] = new Array(count)
        const stepIndices = new Array<number>(count)
        for (let k = 0; k < count; k += 1) {
          const i = giantDone + k
          stepIndices[k] = i
          if (isPointInfinity(giantCur)) {
            const sol = verifyBsgsCandidate(BigInt(i) * mBig, range, prepared.targetPoint)
            if (sol) { giantDone = i + 1; finish(true, sol); return }
          }
          pts[k] = giantCur
          giantCur = giantCur.add(negGiantStep)
        }
        const xs = batchProjectiveToAffineX(pts)
        for (let k = 0; k < count; k += 1) {
          if (xs[k] === ZERO) continue
          const j = babyTable.get(xs[k].toString(16))
          if (j !== undefined) {
            const iBig = BigInt(stepIndices[k])
            const jBig = BigInt(j)
            const solPlus = verifyBsgsCandidate(iBig * mBig + jBig, range, prepared.targetPoint)
            if (solPlus) { giantDone = stepIndices[k] + 1; finish(true, solPlus); return }
            const solMinus = verifyBsgsCandidate(iBig * mBig - jBig, range, prepared.targetPoint)
            if (solMinus) { giantDone = stepIndices[k] + 1; finish(true, solMinus); return }
          }
        }
        giantDone = end
        if (giantDone >= maxGiantSteps) { finish(false); return }
      }
      emitProgress(false)
      if (!isStopped && !isPaused) timer = setTimeout(runChunk, 0)
    } catch (err: unknown) {
      isStopped = true
      onError?.(err instanceof Error ? err.message : 'BSGS execution failed')
    }
  }

  timer = setTimeout(runChunk, 0)
  return {
    pause: () => {
      if (isPaused || isStopped) return
      isPaused = true
      pauseStartMs = performance.now()
      if (timer) { clearTimeout(timer); timer = null }
      emitProgress(true)
    },
    resume: () => {
      if (!isPaused || isStopped) return
      if (pauseStartMs > 0) { pausedAccumMs += Math.max(0, performance.now() - pauseStartMs); pauseStartMs = 0 }
      isPaused = false
      timer = setTimeout(runChunk, 0)
    },
    stop: () => {
      isStopped = true
      if (timer) { clearTimeout(timer); timer = null }
    },
  }
}

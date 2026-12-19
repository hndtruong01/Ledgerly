// lib/partial-key-recovery/kangaroo-walker.ts — Worker thread Kangaroo walk execution loop with DP detection & throttled progress
import { secp256k1 } from '@noble/curves/secp256k1'
import type {
  PartialKeyKangarooDpEvent,
  PartialKeyKangarooProgressEvent,
  PartialKeyWorkerStartKangarooCmd,
} from './worker-types'

const BATCH_JUMPS = 256
const PROGRESS_INTERVAL_MS = 250

export interface KangarooWalkerHandle {
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
}

export const startKangarooWalker = (
  cmd: PartialKeyWorkerStartKangarooCmd,
  postDp: (msg: PartialKeyKangarooDpEvent) => void,
  postProgress: (msg: PartialKeyKangarooProgressEvent) => void,
): KangarooWalkerHandle => {
  let isRunning = true
  let isPaused = false
  let loopTimer: ReturnType<typeof setTimeout> | null = null

  let currentPoint = secp256k1.ProjectivePoint.fromHex(cmd.initialPointHex)
  let currentDist = BigInt(cmd.initialDistance)
  const jumps = cmd.jumps.map((s) => BigInt(s))
  const jumpPoints = cmd.jumpPointsHex.map((h) => secp256k1.ProjectivePoint.fromHex(h))
  const dpMask = BigInt(cmd.dpMask)

  let jumpsCount = 0
  const startTimeMs = performance.now()
  let pausedAccumMs = 0
  let pauseStartedMs = 0
  let lastProgressMs = startTimeMs
  let lastDpPointX: string | undefined

  const clearTimer = (): void => {
    if (loopTimer !== null) { clearTimeout(loopTimer); loopTimer = null }
  }

  const emitProgress = (now: number): void => {
    const elapsed = Math.max(1, Math.round(now - startTimeMs - pausedAccumMs))
    const ratePerSec = Math.round((jumpsCount * 1000) / elapsed)
    postProgress({
      type: 'kangaroo-progress',
      shardIndex: cmd.shardIndex,
      role: cmd.role,
      jumpsCount,
      ratePerSec,
      elapsedMs: elapsed,
      currentDistance: currentDist.toString(),
      ...(lastDpPointX ? { lastDpPointX } : {}),
    })
    lastProgressMs = now
  }

  const runBatch = (): void => {
    if (!isRunning || isPaused) return
    for (let i = 0; i < BATCH_JUMPS; i += 1) {
      const aff = currentPoint.toAffine()
      if ((aff.x & dpMask) === BigInt(0)) {
        const hexX = aff.x.toString(16).padStart(64, '0')
        lastDpPointX = hexX
        postDp({
          type: 'kangaroo-dp',
          shardIndex: cmd.shardIndex,
          role: cmd.role,
          pointX: hexX,
          distance: currentDist.toString(),
          jumpsCount: jumpsCount + 1,
        })
      }
      const j = Number(aff.x & BigInt(31))
      currentPoint = currentPoint.add(jumpPoints[j])
      currentDist += jumps[j]
      jumpsCount += 1
    }

    const now = performance.now()
    if (now - lastProgressMs >= PROGRESS_INTERVAL_MS) emitProgress(now)
    if (isRunning && !isPaused) loopTimer = setTimeout(runBatch, 0)
  }

  runBatch()

  return {
    pause: () => {
      if (!isRunning || isPaused) return
      isPaused = true
      pauseStartedMs = performance.now()
      clearTimer()
      emitProgress(performance.now())
    },
    resume: () => {
      if (!isRunning || !isPaused) return
      if (pauseStartedMs > 0) {
        pausedAccumMs += Math.max(0, performance.now() - pauseStartedMs)
        pauseStartedMs = 0
      }
      isPaused = false
      lastProgressMs = performance.now()
      runBatch()
    },
    stop: () => {
      isRunning = false
      isPaused = false
      clearTimer()
      emitProgress(performance.now())
    },
  }
}

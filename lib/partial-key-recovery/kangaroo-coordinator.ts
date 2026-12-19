// lib/partial-key-recovery/kangaroo-coordinator.ts — Coordinates parallel Tame & Wild kangaroos, stores distinguished points, and solves collisions
import {
  BASE_POINT,
  CURVE_N,
  createKangarooJumpTable,
  solveKangarooCollision,
  type KangarooJumpTable,
} from './kangaroo-math'
import { parseSecp256k1PublicKey } from './public-key-resolver'
import type { ContiguousBlankRange } from './recovery-types'
import type {
  PartialKeyRecoveryWorkerMessage,
  PartialKeyWorkerStartKangarooCmd,
} from './worker-types'

export interface KangarooSessionOptions {
  readonly targetPublicKey: string
  readonly range: ContiguousBlankRange
  readonly workerCount: number
  readonly onProgress?: (totalJumps: number, ratePerSec: number, dpCount: number) => void
  readonly onMatch?: (foundKey: string, derivedAddress: string) => void
  readonly onFinished?: (found: boolean) => void
  readonly onError?: (message: string) => void
}

export interface KangarooSessionHandle {
  readonly jumpTable: KangarooJumpTable
  readonly handleWorkerMessage: (idx: number, msg: PartialKeyRecoveryWorkerMessage) => boolean
  readonly getCommands: () => readonly PartialKeyWorkerStartKangarooCmd[]
  readonly stop: () => void
}

export const createKangarooSession = (options: KangarooSessionOptions): KangarooSessionHandle => {
  const { targetPublicKey, range, workerCount, onProgress, onMatch, onFinished, onError } = options
  const parsedTarget = parseSecp256k1PublicKey(targetPublicKey)
  const jumpTable = createKangarooJumpTable(range.stride, range.totalCombinations)

  const K0_G = BASE_POINT.multiply(range.baseScalar % CURVE_N)
  const Pprime = parsedTarget.point.subtract(K0_G)
  const W_Gprime = jumpTable.Gprime.multiply(range.totalCombinations % CURVE_N)

  const tameMap = new Map<string, bigint>()
  const wildMap = new Map<string, bigint>()
  const workerJumps: number[] = new Array(Math.max(1, workerCount)).fill(0)
  const workerRates: number[] = new Array(Math.max(1, workerCount)).fill(0)
  let isResolved = false

  const count = Math.max(1, workerCount)
  const tameCount = count === 1 ? 1 : Math.max(1, Math.floor(count / 2))
  const commands: PartialKeyWorkerStartKangarooCmd[] = []

  const jumpsStr = jumpTable.jumps.map((d) => d.toString())
  const jumpPointsHex = jumpTable.jumpPoints.map((p) => p.toHex(true))
  const dpMaskStr = jumpTable.dpMask.toString()

  for (let idx = 0; idx < count; idx += 1) {
    const isTame = idx < tameCount
    let initPt = isTame ? W_Gprime : Pprime
    let initDist = isTame ? range.totalCombinations : BigInt(0)
    if (isTame && idx > 0) {
      const extraOffset = BigInt(idx) * BigInt(Math.max(1, Math.floor(jumpTable.expectedSteps / 4)))
      initPt = initPt.add(jumpTable.Gprime.multiply(extraOffset % CURVE_N))
      initDist += extraOffset
    } else if (!isTame && idx > tameCount) {
      const extraOffset = BigInt(idx - tameCount) * BigInt(Math.max(1, Math.floor(jumpTable.expectedSteps / 8)))
      initPt = initPt.add(jumpTable.Gprime.multiply(extraOffset % CURVE_N))
      initDist += extraOffset
    }
    commands.push({
      type: 'start-kangaroo',
      shardIndex: idx,
      totalShards: count,
      role: isTame ? 'tame' : 'wild',
      initialPointHex: initPt.toHex(true),
      initialDistance: initDist.toString(),
      jumps: jumpsStr,
      jumpPointsHex,
      dpMask: dpMaskStr,
    })
  }

  const checkCollision = (tameDist: bigint, wildDist: bigint): boolean => {
    if (isResolved) return true
    const solution = solveKangarooCollision(tameDist, wildDist, range, parsedTarget.point)
    if (solution) {
      isResolved = true
      onMatch?.(solution.privateKeyHex, solution.derivedAddress)
      onFinished?.(true)
      return true
    }
    return false
  }

  const handleWorkerMessage = (idx: number, msg: PartialKeyRecoveryWorkerMessage): boolean => {
    if (msg.type === 'kangaroo-dp') {
      if (typeof msg.jumpsCount === 'number') {
        workerJumps[idx] = Math.max(workerJumps[idx], msg.jumpsCount)
      }
      if (isResolved) return true
      const dist = BigInt(msg.distance)
      if (msg.role === 'tame') {
        const existingWild = wildMap.get(msg.pointX)
        if (existingWild !== undefined && checkCollision(dist, existingWild)) return true
        tameMap.set(msg.pointX, dist)
      } else {
        const existingTame = tameMap.get(msg.pointX)
        if (existingTame !== undefined && checkCollision(existingTame, dist)) return true
        wildMap.set(msg.pointX, dist)
      }
      return false
    }
    if (msg.type === 'kangaroo-progress') {
      workerJumps[idx] = Math.max(workerJumps[idx], msg.jumpsCount)
      workerRates[idx] = msg.ratePerSec
      const sumJumps = workerJumps.reduce((a, b) => a + b, 0)
      const sumRates = workerRates.reduce((a, b) => a + b, 0)
      const dpTotal = tameMap.size + wildMap.size
      onProgress?.(sumJumps, sumRates, dpTotal)
      return isResolved
    }
    if (msg.type === 'error') {
      onError?.(msg.message)
      return false
    }
    return false
  }

  return {
    jumpTable,
    handleWorkerMessage,
    getCommands: () => commands,
    stop: () => { isResolved = true },
  }
}

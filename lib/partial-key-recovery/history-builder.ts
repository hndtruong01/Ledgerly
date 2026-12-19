// lib/partial-key-recovery/history-builder.ts — Pure helper constructing non-secret RecoveryHistoryRecord snapshots
import { nowVietnamIsoString } from '../time-vn'
import { computeMaskedTemplatePreview, computeShardCheckpoints } from './history-storage'
import type {
  RecoveryBsgsMeta,
  RecoveryEngineMode,
  RecoveryHistoryRecord,
  RecoveryHistoryStatus,
  RecoveryKangarooMeta,
} from './history-types'
import type { ParsedKeyTemplate } from './recovery-types'

export interface BuildHistoryRecordInput {
  readonly id: string
  readonly createdAt: string
  readonly parsed: ParsedKeyTemplate
  readonly templateSignature: string
  readonly engineMode: RecoveryEngineMode
  readonly status: RecoveryHistoryStatus
  readonly workerCount: number
  readonly shardOffsets: readonly bigint[]
  readonly testedCount: number
  readonly elapsedMs: number
  readonly matchCount: number
  readonly targetAddress?: string
  readonly targetPublicKey?: string
  readonly targetTxHash?: string
  readonly kangarooMeta?: RecoveryKangarooMeta
  readonly bsgsMeta?: RecoveryBsgsMeta
}

export const buildRecoveryHistoryRecord = (input: BuildHistoryRecordInput): RecoveryHistoryRecord => {
  const isLinear = input.engineMode === 'linear'
  const checkpoint = isLinear
    ? computeShardCheckpoints(input.parsed.totalCombinations, input.workerCount, input.shardOffsets)
    : { shardRanges: [], overallNextStartIndex: null, evaluatedCount: BigInt(0) }
  const nowIso = nowVietnamIsoString()
  const normAddr = input.targetAddress?.trim()
  const normPub = input.targetPublicKey?.trim()
  const normTx = input.targetTxHash?.trim()

  return {
    id: input.id,
    templateSignature: input.templateSignature,
    maskedPreview: computeMaskedTemplatePreview(input.parsed),
    granularity: input.parsed.granularity,
    engineMode: input.engineMode,
    status: input.status,
    workerCount: Math.max(1, Math.min(16, Math.floor(input.workerCount))),
    totalCombinations: input.parsed.totalCombinations.toString(),
    shardRanges: checkpoint.shardRanges,
    overallNextStartIndex: input.status === 'finished' ? null : checkpoint.overallNextStartIndex,
    evaluatedCount: checkpoint.evaluatedCount.toString(),
    testedCount: Math.max(0, Math.floor(input.testedCount)),
    elapsedMs: Math.max(0, Math.floor(input.elapsedMs)),
    matchCount: Math.max(0, Math.floor(input.matchCount)),
    ...(normAddr ? { targetAddress: normAddr.startsWith('0x') ? normAddr.toLowerCase() : `0x${normAddr.toLowerCase()}` } : {}),
    ...(normPub ? { targetPublicKey: normPub.toLowerCase() } : {}),
    ...(normTx ? { targetTxHash: normTx.toLowerCase() } : {}),
    ...(input.kangarooMeta ? { kangarooMeta: input.kangarooMeta } : {}),
    ...(input.bsgsMeta ? { bsgsMeta: input.bsgsMeta } : {}),
    source: 'local',
    createdAt: input.createdAt,
    updatedAt: nowIso,
  }
}

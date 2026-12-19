// lib/partial-key-recovery/history-sanitize.ts — Strict allowlist sanitization and forbidden-template stripping for recovery history
import { toVietnamIsoString } from '../time-vn'
import type {
  RecoveryBsgsMeta,
  RecoveryEngineMode,
  RecoveryHistoryRecord,
  RecoveryHistorySource,
  RecoveryHistoryStatus,
  RecoveryKangarooMeta,
  ShardRangeCheckpoint,
} from './history-types'

const FORBIDDEN_KEYS = new Set([
  'rawtemplate', 'template', 'normalizedtemplate', 'privatekey', 'privkey',
  'secret', 'seed', 'mnemonic', 'passphrase', 'wif', 'xprv',
])
const parseStatus = (v: unknown): RecoveryHistoryStatus | null => {
  if (v === 'running' || v === 'paused' || v === 'stopped' || v === 'finished' || v === 'matched') return v
  return null
}
const parseEngine = (v: unknown): RecoveryEngineMode | null => {
  if (v === 'linear' || v === 'bsgs' || v === 'kangaroo') return v
  return null
}
const DECIMAL_RE = /^\d+$/
const ZERO = BigInt(0)

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const parseBigIntString = (v: unknown): bigint | null => {
  if (typeof v !== 'string') return null
  const trimmed = v.trim()
  if (!trimmed || !DECIMAL_RE.test(trimmed) || trimmed.length > 90) return null
  try {
    return BigInt(trimmed)
  } catch {
    return null
  }
}

const clampNumber = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.floor(n)))
}

const sanitizeOptionalString = (v: unknown, maxLen: number): string | undefined => {
  if (typeof v !== 'string') return undefined
  const trimmed = v.trim()
  return trimmed ? trimmed.slice(0, maxLen) : undefined
}

const sanitizeHexTarget = (v: unknown, maxLen: number): string | undefined => {
  const s = sanitizeOptionalString(v, maxLen)
  if (!s) return undefined
  return /^(0x)?[0-9a-fA-F]+$/.test(s) ? s.toLowerCase() : undefined
}

export const stripForbiddenTemplateFields = (raw: Record<string, unknown>): Record<string, unknown> => {
  const cleaned: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (FORBIDDEN_KEYS.has(k.toLowerCase())) continue
    cleaned[k] = v
  }
  return cleaned
}

const sanitizeShard = (raw: unknown, fallbackIndex: number): ShardRangeCheckpoint | null => {
  if (!isPlainObject(raw)) return null
  const start = parseBigIntString(raw.startIndex)
  const end = parseBigIntString(raw.endIndex)
  const currentRaw = parseBigIntString(raw.currentOffset)
  if (start === null || end === null || currentRaw === null || end < start) return null
  const clamped = currentRaw < start ? start : currentRaw > end ? end : currentRaw
  const remaining = end - clamped
  const isComplete = remaining === ZERO
  return {
    shardIndex: clampNumber(raw.shardIndex, 0, 15, fallbackIndex),
    startIndex: start.toString(),
    endIndex: end.toString(),
    currentOffset: clamped.toString(),
    nextStartIndex: isComplete ? end.toString() : clamped.toString(),
    remaining: remaining.toString(),
    isComplete,
  }
}

const sanitizeKangarooMeta = (raw: unknown): RecoveryKangarooMeta | undefined => {
  if (!isPlainObject(raw)) return undefined
  return {
    expectedSteps: clampNumber(raw.expectedSteps, 0, Number.MAX_SAFE_INTEGER, 0),
    dpCount: clampNumber(raw.dpCount, 0, Number.MAX_SAFE_INTEGER, 0),
    lastRatePerSec: clampNumber(raw.lastRatePerSec, 0, Number.MAX_SAFE_INTEGER, 0),
  }
}

const sanitizeBsgsMeta = (raw: unknown): RecoveryBsgsMeta | undefined => {
  if (!isPlainObject(raw)) return undefined
  return {
    babySteps: clampNumber(raw.babySteps, 0, 1_000_000, 0),
    giantStepsDone: clampNumber(raw.giantStepsDone, 0, 1_000_000, 0),
    maxGiantSteps: clampNumber(raw.maxGiantSteps, 0, 1_000_000, 0),
    estMemoryKb: clampNumber(raw.estMemoryKb, 0, 1_000_000, 0),
  }
}

export const computeSummaryFromShards = (
  shards: readonly ShardRangeCheckpoint[],
): { overallNextStartIndex: string | null; evaluatedCount: string } => {
  let lowest: bigint | null = null
  let evaluated = ZERO
  for (const sh of shards) {
    const start = BigInt(sh.startIndex)
    const current = BigInt(sh.currentOffset)
    const end = BigInt(sh.endIndex)
    const clamped = current < start ? start : current > end ? end : current
    evaluated += clamped - start
    if (!sh.isComplete) {
      const next = BigInt(sh.nextStartIndex)
      if (lowest === null || next < lowest) lowest = next
    }
  }
  return {
    overallNextStartIndex: lowest !== null ? lowest.toString() : null,
    evaluatedCount: evaluated.toString(),
  }
}

export const sanitizeRecoveryHistoryRecord = (
  raw: unknown,
  defaultSource: RecoveryHistorySource = 'local',
): RecoveryHistoryRecord | null => {
  if (!isPlainObject(raw)) return null
  const safe = stripForbiddenTemplateFields(raw)
  const id = sanitizeOptionalString(safe.id, 80)
  const sig = sanitizeOptionalString(safe.templateSignature, 64)
  const totalStr = parseBigIntString(safe.totalCombinations)
  const granularity = safe.granularity === 'byte' ? 'byte' : safe.granularity === 'nibble' ? 'nibble' : null
  const engineMode = parseEngine(safe.engineMode)
  const status = parseStatus(safe.status)
  if (!id || !/^[a-zA-Z0-9._-]+$/.test(id) || !sig || !/^[0-9a-fA-F]{8,64}$/.test(sig)) return null
  if (!totalStr || totalStr <= ZERO || !granularity || !engineMode || !status) return null

  const shardList: ShardRangeCheckpoint[] = []
  if (Array.isArray(safe.shardRanges)) {
    for (let i = 0; i < Math.min(16, safe.shardRanges.length); i += 1) {
      const parsed = sanitizeShard(safe.shardRanges[i], i)
      if (parsed) shardList.push(parsed)
    }
  }
  shardList.sort((a, b) => a.shardIndex - b.shardIndex)

  const summary = shardList.length > 0
    ? computeSummaryFromShards(shardList)
    : {
        overallNextStartIndex: parseBigIntString(safe.overallNextStartIndex)?.toString() ?? null,
        evaluatedCount: parseBigIntString(safe.evaluatedCount)?.toString() ?? '0',
      }
  const source: RecoveryHistorySource = safe.source === 'synced' || safe.source === 'local' ? safe.source : defaultSource
  const maskedPreview = sanitizeOptionalString(safe.maskedPreview, 120) ?? `64 hex · ${granularity} template`
  const targetAddress = sanitizeHexTarget(safe.targetAddress, 42)
  const targetPublicKey = sanitizeHexTarget(safe.targetPublicKey, 132)
  const targetTxHash = sanitizeHexTarget(safe.targetTxHash, 66)
  const label = sanitizeOptionalString(safe.label, 80)
  const kangarooMeta = sanitizeKangarooMeta(safe.kangarooMeta)
  const bsgsMeta = sanitizeBsgsMeta(safe.bsgsMeta)
  const updatedAt = typeof safe.updatedAt === 'string' && !Number.isNaN(Date.parse(safe.updatedAt))
    ? toVietnamIsoString(safe.updatedAt)
    : toVietnamIsoString()
  const createdAt = typeof safe.createdAt === 'string' && !Number.isNaN(Date.parse(safe.createdAt))
    ? toVietnamIsoString(safe.createdAt)
    : updatedAt

  return {
    id,
    templateSignature: sig.toLowerCase(),
    maskedPreview,
    granularity,
    engineMode,
    status,
    workerCount: clampNumber(safe.workerCount, 1, 16, 1),
    totalCombinations: totalStr.toString(),
    shardRanges: shardList,
    overallNextStartIndex: status === 'finished' ? null : summary.overallNextStartIndex,
    evaluatedCount: summary.evaluatedCount,
    testedCount: clampNumber(safe.testedCount, 0, Number.MAX_SAFE_INTEGER, 0),
    elapsedMs: clampNumber(safe.elapsedMs, 0, Number.MAX_SAFE_INTEGER, 0),
    matchCount: clampNumber(safe.matchCount, 0, 100_000, 0),
    ...(targetAddress ? { targetAddress } : {}),
    ...(targetPublicKey ? { targetPublicKey } : {}),
    ...(targetTxHash ? { targetTxHash } : {}),
    ...(kangarooMeta ? { kangarooMeta } : {}),
    ...(bsgsMeta ? { bsgsMeta } : {}),
    ...(label ? { label } : {}),
    source,
    createdAt,
    updatedAt,
  }
}

export const toRemoteSyncPayload = (record: RecoveryHistoryRecord): Record<string, unknown> => ({
  id: record.id,
  templateSignature: record.templateSignature,
  maskedPreview: record.maskedPreview,
  granularity: record.granularity,
  engineMode: record.engineMode,
  status: record.status,
  workerCount: record.workerCount,
  totalCombinations: record.totalCombinations,
  shardRanges: record.shardRanges.map((s) => ({
    shardIndex: s.shardIndex,
    startIndex: s.startIndex,
    endIndex: s.endIndex,
    currentOffset: s.currentOffset,
    nextStartIndex: s.nextStartIndex,
    remaining: s.remaining,
    isComplete: s.isComplete,
  })),
  overallNextStartIndex: record.overallNextStartIndex,
  evaluatedCount: record.evaluatedCount,
  testedCount: record.testedCount,
  elapsedMs: record.elapsedMs,
  matchCount: record.matchCount,
  ...(record.targetAddress ? { targetAddress: record.targetAddress } : {}),
  ...(record.targetPublicKey ? { targetPublicKey: record.targetPublicKey } : {}),
  ...(record.targetTxHash ? { targetTxHash: record.targetTxHash } : {}),
  ...(record.kangarooMeta ? { kangarooMeta: record.kangarooMeta } : {}),
  ...(record.bsgsMeta ? { bsgsMeta: record.bsgsMeta } : {}),
  ...(record.label ? { label: record.label } : {}),
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
})

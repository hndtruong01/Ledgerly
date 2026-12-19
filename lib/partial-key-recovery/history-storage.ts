// lib/partial-key-recovery/history-storage.ts — Multi-run localStorage history, opt-in template vault, and furthest-offset merge logic
import { nowVietnamIsoString } from '../time-vn'
import { findContiguousBlankRange } from './kangaroo-math'
import { createRecoveryShards } from './sharding'
import { computeSummaryFromShards, sanitizeRecoveryHistoryRecord } from './history-sanitize'
import type {
  LocalTemplateEntry,
  RecoveryHistoryFilter,
  RecoveryHistoryRecord,
  ShardRangeCheckpoint,
} from './history-types'
import type { ParsedKeyTemplate } from './recovery-types'

export const PKR_HISTORY_KEY = 'ledgerly:partial-key-recovery:history:v1'
export const PKR_SAVE_TEMPLATES_KEY = 'ledgerly:partial-key-recovery:save-templates:v1'
export const PKR_TEMPLATES_KEY = 'ledgerly:partial-key-recovery:templates:v1'
export const MAX_RECOVERY_HISTORY = 200
const ZERO = BigInt(0)

const getStorage = (): Storage | null => {
  if (typeof window === 'undefined' || !window.localStorage) return null
  return window.localStorage
}

export const computeMaskedTemplatePreview = (parsed: ParsedKeyTemplate): string => {
  if (!parsed.isValid) return '64 hex · invalid template'
  const unit = parsed.granularity === 'byte' ? 'byte' : 'hex'
  const plural = parsed.blankCount === 1 ? '' : 's'
  const contiguous = findContiguousBlankRange(parsed)
  if (contiguous.isContiguous) {
    return `64 hex · ${parsed.blankCount} contiguous ${unit} blank${plural} at offset ${contiguous.startCharOffset}`
  }
  return `64 hex · ${parsed.blankCount} scattered ${unit} blank${plural}`
}

export const computeShardCheckpoints = (
  totalCombinations: bigint,
  workerCount: number,
  shardOffsets: readonly bigint[],
): { shardRanges: ShardRangeCheckpoint[]; overallNextStartIndex: string | null; evaluatedCount: bigint } => {
  const safeWc = Math.max(1, Math.min(16, Math.floor(workerCount)))
  const shards = createRecoveryShards(totalCombinations, safeWc)
  const shardRanges: ShardRangeCheckpoint[] = shards.map((sh, i) => {
    const rawOffset = shardOffsets[i] ?? sh.startIndex
    const clamped = rawOffset < sh.startIndex ? sh.startIndex : rawOffset > sh.endIndex ? sh.endIndex : rawOffset
    const remaining = sh.endIndex - clamped
    const isComplete = remaining === ZERO
    return {
      shardIndex: sh.shardIndex,
      startIndex: sh.startIndex.toString(),
      endIndex: sh.endIndex.toString(),
      currentOffset: clamped.toString(),
      nextStartIndex: isComplete ? sh.endIndex.toString() : clamped.toString(),
      remaining: remaining.toString(),
      isComplete,
    }
  })
  const summary = computeSummaryFromShards(shardRanges)
  return {
    shardRanges,
    overallNextStartIndex: summary.overallNextStartIndex,
    evaluatedCount: BigInt(summary.evaluatedCount),
  }
}

export const isRecordResumable = (record: RecoveryHistoryRecord): boolean =>
  record.engineMode === 'linear' &&
  record.status !== 'finished' &&
  record.overallNextStartIndex !== null &&
  record.shardRanges.some((s) => !s.isComplete)

export const filterRecoveryHistory = (
  records: readonly RecoveryHistoryRecord[],
  filter: RecoveryHistoryFilter,
  query: string,
): RecoveryHistoryRecord[] => {
  const q = query.trim().toLowerCase()
  return records.filter((r) => {
    if (filter === 'resumable' && !isRecordResumable(r)) return false
    if (filter === 'linear' && r.engineMode !== 'linear') return false
    if (filter === 'bsgs' && r.engineMode !== 'bsgs') return false
    if (filter === 'kangaroo' && r.engineMode !== 'kangaroo') return false
    if (!q) return true
    return (
      r.maskedPreview.toLowerCase().includes(q) ||
      (r.targetAddress?.toLowerCase().includes(q) ?? false) ||
      (r.label?.toLowerCase().includes(q) ?? false) ||
      r.templateSignature.toLowerCase().includes(q) ||
      (r.overallNextStartIndex?.includes(q) ?? false)
    )
  })
}

const mergeShardsFurthest = (
  a: readonly ShardRangeCheckpoint[],
  b: readonly ShardRangeCheckpoint[],
): ShardRangeCheckpoint[] => {
  if (a.length === 0) return [...b]
  if (b.length === 0) return [...a]
  if (a.length !== b.length) return a.length >= b.length ? [...a] : [...b]
  return a.map((shA, idx) => {
    const shB = b[idx]
    if (!shB || shB.startIndex !== shA.startIndex || shB.endIndex !== shA.endIndex) return shA
    const curA = BigInt(shA.currentOffset)
    const curB = BigInt(shB.currentOffset)
    return curB > curA ? shB : shA
  })
}

const parseMs = (iso: string): number => {
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : 0
}

export const mergeRecoveryHistory = (
  local: readonly RecoveryHistoryRecord[],
  remote: readonly RecoveryHistoryRecord[],
): RecoveryHistoryRecord[] => {
  const byId = new Map<string, RecoveryHistoryRecord>()
  const ingest = (item: RecoveryHistoryRecord): void => {
    const existing = byId.get(item.id)
    if (!existing) {
      byId.set(item.id, item)
      return
    }
    const existingMs = parseMs(existing.updatedAt)
    const itemMs = parseMs(item.updatedAt)
    const newer = itemMs >= existingMs ? item : existing
    const older = itemMs >= existingMs ? existing : item
    const mergedShards = mergeShardsFurthest(existing.shardRanges, item.shardRanges)
    const summary = mergedShards.length > 0
      ? computeSummaryFromShards(mergedShards)
      : { overallNextStartIndex: newer.overallNextStartIndex, evaluatedCount: newer.evaluatedCount }
    const mergedStatus =
      existing.status === 'finished' || item.status === 'finished'
        ? 'finished'
        : existing.status === 'matched' || item.status === 'matched'
          ? 'matched'
          : newer.status
    byId.set(item.id, {
      ...newer,
      status: mergedStatus,
      shardRanges: mergedShards,
      overallNextStartIndex: mergedStatus === 'finished' ? null : summary.overallNextStartIndex,
      evaluatedCount: summary.evaluatedCount,
      testedCount: Math.max(existing.testedCount, item.testedCount),
      elapsedMs: Math.max(existing.elapsedMs, item.elapsedMs),
      matchCount: Math.max(existing.matchCount, item.matchCount),
      label: newer.label ?? older.label,
      source: existing.source === 'synced' || item.source === 'synced' ? 'synced' : 'local',
    })
  }
  for (const r of local) ingest(r)
  for (const r of remote) ingest(r)
  return Array.from(byId.values())
    .sort((a, b) => parseMs(b.updatedAt) - parseMs(a.updatedAt))
    .slice(0, MAX_RECOVERY_HISTORY)
}

export const loadRecoveryHistory = (): RecoveryHistoryRecord[] => {
  const storage = getStorage()
  if (!storage) return []
  try {
    const raw = storage.getItem(PKR_HISTORY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const out: RecoveryHistoryRecord[] = []
    for (const item of parsed) {
      const clean = sanitizeRecoveryHistoryRecord(item, 'local')
      if (clean) out.push(clean)
    }
    return out.sort((a, b) => parseMs(b.updatedAt) - parseMs(a.updatedAt)).slice(0, MAX_RECOVERY_HISTORY)
  } catch {
    return []
  }
}

export const saveRecoveryHistory = (records: readonly RecoveryHistoryRecord[]): void => {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.setItem(PKR_HISTORY_KEY, JSON.stringify(records.slice(0, MAX_RECOVERY_HISTORY)))
  } catch {
    // Ignore quota errors gracefully
  }
}

export const loadSaveTemplatesLocallyFlag = (): boolean => getStorage()?.getItem(PKR_SAVE_TEMPLATES_KEY) === '1'

export const clearLocalTemplates = (): void => {
  try {
    getStorage()?.removeItem(PKR_TEMPLATES_KEY)
  } catch {
    // Ignore
  }
}

export const setSaveTemplatesLocallyFlag = (enabled: boolean): void => {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.setItem(PKR_SAVE_TEMPLATES_KEY, enabled ? '1' : '0')
    if (!enabled) clearLocalTemplates()
  } catch {
    // Ignore
  }
}

export const loadLocalTemplates = (): Record<string, LocalTemplateEntry> => {
  const storage = getStorage()
  if (!storage || !loadSaveTemplatesLocallyFlag()) return {}
  try {
    const raw = storage.getItem(PKR_TEMPLATES_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: Record<string, LocalTemplateEntry> = {}
    for (const [sig, entry] of Object.entries(parsed)) {
      if (!/^[0-9a-fA-F]{8,64}$/.test(sig) || !entry || typeof entry !== 'object') continue
      const map = new Map<string, unknown>(Object.entries(entry))
      const rawTemplate = map.get('rawTemplate')
      const savedAt = map.get('savedAt')
      if (typeof rawTemplate === 'string' && rawTemplate.length >= 64 && typeof savedAt === 'string') {
        result[sig.toLowerCase()] = { rawTemplate, savedAt }
      }
    }
    return result
  } catch {
    return {}
  }
}

export const saveLocalTemplate = (signature: string, rawTemplate: string): void => {
  const storage = getStorage()
  if (!storage || !loadSaveTemplatesLocallyFlag() || !signature || !rawTemplate.trim()) return
  try {
    const current = loadLocalTemplates()
    current[signature.toLowerCase()] = { rawTemplate: rawTemplate.trim(), savedAt: nowVietnamIsoString() }
    storage.setItem(PKR_TEMPLATES_KEY, JSON.stringify(current))
  } catch {
    // Ignore quota errors
  }
}

export const getLocalTemplate = (signature: string): string | null =>
  loadLocalTemplates()[signature.toLowerCase()]?.rawTemplate ?? null

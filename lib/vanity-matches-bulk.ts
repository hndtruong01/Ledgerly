// lib/vanity-matches-bulk.ts — Sanitized bulk metadata upsert for vanity_matches (never stores secrets per RULES.md §5)
import { getVanityMatchesCollection, type VanityMatchDocument } from '@/lib/db/mongo'
import { enforceMatchCap } from '@/lib/vanity-db'
import { parseOptionalVanitySeedWordCount } from '@/lib/vanity-seed-words'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'

export const MAX_VANITY_MATCH_META_BATCH = 200

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const clampSafeInt = (val: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.floor(n)))
}

export const sanitizeVanityMatchMetaDoc = (
  raw: unknown,
  userId: string,
  index: number = 0,
): VanityMatchDocument | null => {
  if (!isRecord(raw) || typeof raw.address !== 'string') return null
  const address = raw.address.trim()
  if (!address || address.length > 140) return null

  const idRaw = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : ''
  const id = idRaw || `match-${Date.now()}-${index}-${address.slice(-6).toLowerCase()}`
  const matchedPattern =
    typeof raw.matchedPattern === 'string' && raw.matchedPattern.trim()
      ? raw.matchedPattern.trim().slice(0, 120)
      : 'vanity'
  const matchedLabel =
    typeof raw.matchedLabel === 'string' && raw.matchedLabel.trim()
      ? raw.matchedLabel.trim().slice(0, 40)
      : undefined
  const runId =
    typeof raw.runId === 'string' && raw.runId.trim() ? raw.runId.trim().slice(0, 80) : undefined
  const targetGroupId =
    typeof raw.targetGroupId === 'string' && raw.targetGroupId.trim() ? raw.targetGroupId.trim().slice(0, 48) : undefined
  const targetGroupLabel =
    typeof raw.targetGroupLabel === 'string' && raw.targetGroupLabel.trim() ? raw.targetGroupLabel.trim().slice(0, 40) : undefined
  const matchedRuleCount = raw.matchedRuleCount !== undefined ? clampSafeInt(raw.matchedRuleCount, 0, 30, 0) : undefined
  const totalGroupRules = raw.totalGroupRules !== undefined ? clampSafeInt(raw.totalGroupRules, 0, 30, 0) : undefined
  const targetQualified = typeof raw.targetQualified === 'boolean' ? raw.targetQualified : undefined
  const matchedPatternIds = Array.isArray(raw.matchedPatternIds)
    ? raw.matchedPatternIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 64)).slice(0, 100)
    : undefined
  const matchedLabels = Array.isArray(raw.matchedLabels)
    ? raw.matchedLabels.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 64)).slice(0, 100)
    : undefined
  const wordCount = parseOptionalVanitySeedWordCount(raw.wordCount)
  const createdAt =
    typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
      ? formatVietnamIsoTimestamp(raw.createdAt)
      : formatVietnamIsoTimestamp()

  return {
    id,
    userId,
    ...(runId ? { runId } : {}),
    address,
    privateKey: '',
    matchedPattern,
    ...(matchedLabel ? { matchedLabel } : {}),
    ...(matchedPatternIds && matchedPatternIds.length > 0 ? { matchedPatternIds } : {}),
    ...(matchedLabels && matchedLabels.length > 0 ? { matchedLabels } : {}),
    ...(wordCount ? { wordCount } : {}),
    ...(targetGroupId ? { targetGroupId } : {}),
    ...(targetGroupLabel ? { targetGroupLabel } : {}),
    ...(matchedRuleCount !== undefined ? { matchedRuleCount } : {}),
    ...(totalGroupRules !== undefined ? { totalGroupRules } : {}),
    ...(targetQualified !== undefined ? { targetQualified } : {}),
    highlightRanges: [],
    attempts: clampSafeInt(raw.attempts, 0, 100_000_000_000, 1),
    elapsedMs: clampSafeInt(raw.elapsedMs, 0, 864_000_000, 0),
    createdAt,
  }
}

export const upsertVanityMatchMetaBatch = async (
  userId: string,
  rawItems: readonly unknown[],
): Promise<{ savedCount: number; skippedCount: number }> => {
  const ops: Array<{
    updateOne: {
      filter: { userId: string; id: string }
      update: { $set: VanityMatchDocument }
      upsert: boolean
    }
  }> = []
  let skippedCount = 0

  for (let i = 0; i < rawItems.length; i += 1) {
    const doc = sanitizeVanityMatchMetaDoc(rawItems[i], userId, i)
    if (!doc) {
      skippedCount += 1
      continue
    }
    ops.push({
      updateOne: {
        filter: { userId, id: doc.id },
        update: { $set: doc },
        upsert: true,
      },
    })
  }

  if (ops.length === 0) {
    return { savedCount: 0, skippedCount }
  }

  const col = await getVanityMatchesCollection()
  await col.bulkWrite(ops, { ordered: false })
  await enforceMatchCap(userId)

  return { savedCount: ops.length, skippedCount }
}

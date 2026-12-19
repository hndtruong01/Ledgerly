// app/api/recover/history/route.ts — Non-secret CRUD endpoint for Key Recovery run history & shard offsets (never stores templates)
import { NextRequest, NextResponse } from 'next/server'
import { getRecoveryHistoryCollection, type RecoveryHistoryDocument } from '@/lib/db/mongo'
import {
  filterRecoveryHistory,
  MAX_RECOVERY_HISTORY,
  sanitizeRecoveryHistoryRecord,
  stripForbiddenTemplateFields,
  toRemoteSyncPayload,
  type RecoveryHistoryFilter,
} from '@/lib/partial-key-recovery'
import { resolveVanityUserId } from '@/lib/vanity-db'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const parseFilter = (raw: string | null): RecoveryHistoryFilter => {
  if (raw === 'resumable' || raw === 'linear' || raw === 'bsgs' || raw === 'kangaroo') return raw
  return 'all'
}

const toDocument = (raw: Record<string, unknown>, userId: string): RecoveryHistoryDocument | null => {
  const cleaned = sanitizeRecoveryHistoryRecord(stripForbiddenTemplateFields(raw), 'synced')
  if (!cleaned) return null
  return {
    id: cleaned.id,
    userId,
    templateSignature: cleaned.templateSignature,
    maskedPreview: cleaned.maskedPreview,
    granularity: cleaned.granularity,
    engineMode: cleaned.engineMode,
    status: cleaned.status,
    workerCount: cleaned.workerCount,
    totalCombinations: cleaned.totalCombinations,
    shardRanges: cleaned.shardRanges.map((s) => ({
      shardIndex: s.shardIndex,
      startIndex: s.startIndex,
      endIndex: s.endIndex,
      currentOffset: s.currentOffset,
      nextStartIndex: s.nextStartIndex,
      remaining: s.remaining,
      isComplete: s.isComplete,
    })),
    overallNextStartIndex: cleaned.overallNextStartIndex,
    evaluatedCount: cleaned.evaluatedCount,
    testedCount: cleaned.testedCount,
    elapsedMs: cleaned.elapsedMs,
    matchCount: cleaned.matchCount,
    ...(cleaned.targetAddress ? { targetAddress: cleaned.targetAddress } : {}),
    ...(cleaned.targetPublicKey ? { targetPublicKey: cleaned.targetPublicKey } : {}),
    ...(cleaned.targetTxHash ? { targetTxHash: cleaned.targetTxHash } : {}),
    ...(cleaned.kangarooMeta ? { kangarooMeta: cleaned.kangarooMeta } : {}),
    ...(cleaned.bsgsMeta ? { bsgsMeta: cleaned.bsgsMeta } : {}),
    ...(cleaned.label ? { label: cleaned.label } : {}),
    createdAt: cleaned.createdAt,
    updatedAt: cleaned.updatedAt,
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const filter = parseFilter(req.nextUrl.searchParams.get('filter'))
    const query = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 120)
    const col = await getRecoveryHistoryCollection()
    const docs = await col.find({ userId }).sort({ updatedAt: -1 }).limit(MAX_RECOVERY_HISTORY).toArray()
    const normalized = docs
      .map((d) => sanitizeRecoveryHistoryRecord(d, 'synced'))
      .filter((r): r is NonNullable<typeof r> => r !== null)
    const filtered = filterRecoveryHistory(normalized, filter, query)
    return NextResponse.json({ runs: filtered.map((r) => ({ ...toRemoteSyncPayload(r), source: 'synced' })) })
  } catch {
    return NextResponse.json({ runs: [], offline: true }, { status: 503 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const body: unknown = await req.json().catch(() => null)
    if (!isRecord(body)) return NextResponse.json({ error: 'Invalid recovery history payload' }, { status: 400 })
    const items: unknown[] = Array.isArray(body.items) ? body.items.slice(0, 25) : [body]
    const col = await getRecoveryHistoryCollection()
    let saved = 0
    for (const item of items) {
      if (!isRecord(item)) continue
      const doc = toDocument(item, userId)
      if (!doc) continue
      await col.updateOne({ userId, id: doc.id }, { $set: doc }, { upsert: true })
      saved += 1
    }
    if (saved === 0) return NextResponse.json({ error: 'No valid recovery records' }, { status: 400 })
    const excess = await col.find({ userId }).sort({ updatedAt: -1 }).skip(MAX_RECOVERY_HISTORY).project({ id: 1 }).toArray()
    if (excess.length > 0) {
      const ids = excess.map((e) => (typeof e.id === 'string' ? e.id : '')).filter(Boolean)
      if (ids.length > 0) await col.deleteMany({ userId, id: { $in: ids } })
    }
    return NextResponse.json({ ok: true, saved })
  } catch {
    return NextResponse.json({ error: 'Failed to sync recovery history', offline: true }, { status: 503 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const all = req.nextUrl.searchParams.get('all') === '1'
    const id = req.nextUrl.searchParams.get('id')?.trim()
    const col = await getRecoveryHistoryCollection()
    if (all) {
      await col.deleteMany({ userId })
      return NextResponse.json({ ok: true })
    }
    if (!id || !/^[a-zA-Z0-9._-]{1,80}$/.test(id)) {
      return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
    }
    await col.deleteOne({ userId, id })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to delete recovery history', offline: true }, { status: 503 })
  }
}

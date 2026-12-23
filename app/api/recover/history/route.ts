// app/api/recover/history/route.ts — Non-secret CRUD endpoint for Key Recovery run history with stable cross-device userId scoping (never stores templates)
import { NextRequest, NextResponse } from 'next/server'
import { verifyCsrfOrigin } from '@/lib/auth/cookie-policy'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { SITE_OWNER_USER_ID } from '@/lib/auth/session'
import { getRecoveryHistoryCollection, type RecoveryHistoryDocument } from '@/lib/db/mongo'
import {
  filterRecoveryHistory,
  MAX_RECOVERY_HISTORY,
  mergeRecoveryHistory,
  sanitizeRecoveryHistoryRecord,
  stripForbiddenTemplateFields,
  toRemoteSyncPayload,
  type RecoveryHistoryFilter,
  type RecoveryHistoryRecord,
} from '@/lib/partial-key-recovery'
import { buildVanityPresetUserScope } from '@/lib/vanity-preset-db-helpers'

export const dynamic = 'force-dynamic'

const SESSION_TOKEN_HEX_RE = /^[0-9a-fA-F]{64}$/
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' }

interface RecoveryHistoryScope {
  readonly writeUserId: string
  readonly readUserIds: string[]
  readonly includeLegacySessions: boolean
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const parseFilter = (raw: string | null): RecoveryHistoryFilter => {
  if (raw === 'resumable' || raw === 'linear' || raw === 'bsgs' || raw === 'kangaroo') return raw
  return 'all'
}

const resolveScope = async (
  req: NextRequest,
): Promise<{ ok: true; scope: RecoveryHistoryScope } | { ok: false; response: NextResponse }> => {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return { ok: false, response: auth.response }
  const baseScope = buildVanityPresetUserScope(req, auth.ctx.userId)
  return {
    ok: true,
    scope: {
      writeUserId: baseScope.writeUserId,
      readUserIds: baseScope.readUserIds,
      includeLegacySessions: auth.ctx.userId === SITE_OWNER_USER_ID,
    },
  }
}

const buildReadFilter = (scope: RecoveryHistoryScope): Record<string, unknown> =>
  scope.includeLegacySessions
    ? { $or: [{ userId: { $in: scope.readUserIds } }, { userId: SESSION_TOKEN_HEX_RE }] }
    : { userId: { $in: scope.readUserIds } }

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

const migrateLegacyDocs = async (
  col: Awaited<ReturnType<typeof getRecoveryHistoryCollection>>,
  docs: readonly RecoveryHistoryDocument[],
  mergedRecords: readonly RecoveryHistoryRecord[],
  writeUserId: string,
): Promise<void> => {
  const legacyById = new Map<string, string[]>()
  for (const d of docs) {
    if (d.userId !== writeUserId) {
      const list = legacyById.get(d.id) ?? []
      list.push(d.userId)
      legacyById.set(d.id, list)
    }
  }
  if (legacyById.size === 0) return
  try {
    for (const rec of mergedRecords) {
      const legacyUsers = legacyById.get(rec.id)
      if (!legacyUsers || legacyUsers.length === 0) continue
      const migrated = toDocument(toRemoteSyncPayload(rec), writeUserId)
      if (!migrated) continue
      await col.updateOne({ userId: writeUserId, id: migrated.id }, { $set: migrated }, { upsert: true })
      await col.deleteMany({ id: migrated.id, userId: { $in: legacyUsers } })
    }
  } catch {
    // Best-effort migration; GET still returns merged records
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const resolved = await resolveScope(req)
    if (!resolved.ok) return resolved.response
    const { scope } = resolved
    const filter = parseFilter(req.nextUrl.searchParams.get('filter'))
    const query = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 120)
    const col = await getRecoveryHistoryCollection()
    const docs = await col.find(buildReadFilter(scope)).sort({ updatedAt: -1 }).limit(MAX_RECOVERY_HISTORY * 2).toArray()
    const normalized = docs
      .map((d) => sanitizeRecoveryHistoryRecord(d, 'synced'))
      .filter((r): r is NonNullable<typeof r> => r !== null)
    const merged = mergeRecoveryHistory(normalized, [])
    await migrateLegacyDocs(col, docs, merged, scope.writeUserId)
    const filtered = filterRecoveryHistory(merged, filter, query)
    return NextResponse.json(
      { runs: filtered.map((r) => ({ ...toRemoteSyncPayload(r), source: 'synced' })) },
      { headers: NO_STORE_HEADERS },
    )
  } catch {
    return NextResponse.json({ runs: [], offline: true }, { status: 503, headers: NO_STORE_HEADERS })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const csrf = verifyCsrfOrigin(req)
    if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 })
    const resolved = await resolveScope(req)
    if (!resolved.ok) return resolved.response
    const { scope } = resolved
    const body: unknown = await req.json().catch(() => null)
    if (!isRecord(body)) return NextResponse.json({ error: 'Invalid recovery history payload' }, { status: 400 })
    const items: unknown[] = Array.isArray(body.items) ? body.items.slice(0, 25) : [body]
    const col = await getRecoveryHistoryCollection()
    let saved = 0
    for (const item of items) {
      if (!isRecord(item)) continue
      const doc = toDocument(item, scope.writeUserId)
      if (!doc) continue
      await col.updateOne({ userId: scope.writeUserId, id: doc.id }, { $set: doc }, { upsert: true })
      saved += 1
    }
    if (saved === 0) return NextResponse.json({ error: 'No valid recovery records' }, { status: 400 })
    const excess = await col.find({ userId: scope.writeUserId }).sort({ updatedAt: -1 }).skip(MAX_RECOVERY_HISTORY).project({ id: 1 }).toArray()
    if (excess.length > 0) {
      const ids = excess.map((e) => (typeof e.id === 'string' ? e.id : '')).filter(Boolean)
      if (ids.length > 0) await col.deleteMany({ userId: scope.writeUserId, id: { $in: ids } })
    }
    return NextResponse.json({ ok: true, saved })
  } catch {
    return NextResponse.json({ error: 'Failed to sync recovery history', offline: true }, { status: 503 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const csrf = verifyCsrfOrigin(req)
    if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 })
    const resolved = await resolveScope(req)
    if (!resolved.ok) return resolved.response
    const { scope } = resolved
    const all = req.nextUrl.searchParams.get('all') === '1'
    const id = req.nextUrl.searchParams.get('id')?.trim()
    const col = await getRecoveryHistoryCollection()
    const scopeFilter = buildReadFilter(scope)
    if (all) {
      await col.deleteMany(scopeFilter)
      return NextResponse.json({ ok: true })
    }
    if (!id || !/^[a-zA-Z0-9._-]{1,80}$/.test(id)) {
      return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
    }
    await col.deleteMany({ ...scopeFilter, id })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to delete recovery history', offline: true }, { status: 503 })
  }
}

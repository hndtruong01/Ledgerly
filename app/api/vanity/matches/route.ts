// app/api/vanity/matches/route.ts — Vanity match metadata endpoint supporting bulk upsert up to 200 items (never stores or returns private keys or seeds per RULES.md §5)
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getVanityMatchesCollection } from '@/lib/db/mongo'
import { resolveVanityUserId } from '@/lib/vanity-db'
import { MAX_VANITY_MATCH_META_BATCH, upsertVanityMatchMetaBatch } from '@/lib/vanity-matches-bulk'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const userId = resolveVanityUserId(req)
    const col = await getVanityMatchesCollection()
    const docs = await col
      .find({ userId }, { projection: { _id: 0, privateKey: 0 } })
      .sort({ createdAt: -1 })
      .limit(500)
      .toArray()
    return NextResponse.json({ matches: docs })
  } catch {
    return NextResponse.json({ matches: [] })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const userId = resolveVanityUserId(req)
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ error: 'Invalid match metadata' }, { status: 400 })
    }

    const rawItems = Array.isArray(rawBody.items) ? rawBody.items : [rawBody]
    if (rawItems.length === 0 || rawItems.length > MAX_VANITY_MATCH_META_BATCH) {
      return NextResponse.json(
        { error: `Items count must be between 1 and ${MAX_VANITY_MATCH_META_BATCH}` },
        { status: 400 },
      )
    }

    const res = await upsertVanityMatchMetaBatch(userId, rawItems)
    if (res.savedCount === 0) {
      return NextResponse.json({ error: 'Invalid match metadata' }, { status: 400 })
    }
    return NextResponse.json({ ok: true, savedCount: res.savedCount, skippedCount: res.skippedCount })
  } catch {
    return NextResponse.json({ error: 'Failed to record match metadata' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const userId = resolveVanityUserId(req)
    const col = await getVanityMatchesCollection()
    await col.deleteMany({ userId })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to clear matches' }, { status: 500 })
  }
}

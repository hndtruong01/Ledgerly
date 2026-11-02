// app/api/vanity/matches/route.ts — Direct MongoDB persistence for discovered vanity_matches collection only (never writes to wallet_addresses directly)
import { NextRequest, NextResponse } from 'next/server'
import { getVanityMatchesCollection } from '@/lib/db/mongo'
import { enforceMatchCap, MAX_VANITY_MATCHES_PER_USER, resolveVanityUserId, sanitizeVanityMatch } from '@/lib/vanity-db'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const col = await getVanityMatchesCollection()
    const docs = await col
      .find({ $or: [{ userId }, { userId: 'global' }] }, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .limit(MAX_VANITY_MATCHES_PER_USER)
      .toArray()
    return NextResponse.json({
      matches: docs.map((d) => ({
        id: d.id,
        address: d.address,
        privateKey: d.privateKey,
        matchedPattern: d.matchedPattern,
        ...(d.matchedLabel ? { matchedLabel: d.matchedLabel } : {}),
        highlightRanges: d.highlightRanges,
        attempts: d.attempts,
        elapsedMs: d.elapsedMs,
        createdAt: d.createdAt,
        syncStatus: 'Saved' as const,
      })),
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load vanity matches' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    const userId = resolveVanityUserId(req)
    const bodyObj = rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {}
    const rawItems: unknown[] = Array.isArray(bodyObj.items) ? bodyObj.items : [rawBody]

    const validDocs = rawItems
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, MAX_VANITY_MATCHES_PER_USER)
      .map((item) => sanitizeVanityMatch(item, userId))
      .filter((doc): doc is NonNullable<typeof doc> => doc !== null)

    if (validDocs.length === 0) {
      return NextResponse.json({ error: 'Invalid vanity match payload' }, { status: 400 })
    }

    const matchesCol = await getVanityMatchesCollection()
    await Promise.all(
      validDocs.map((doc) =>
        matchesCol.updateOne({ userId, address: doc.address }, { $set: doc }, { upsert: true })
      )
    )
    await enforceMatchCap(userId)

    return NextResponse.json({ ok: true, savedCount: validDocs.length, match: validDocs[0] }, { status: 201 })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save vanity match' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')?.trim()
    const clearAll = searchParams.get('all') === '1' || !id
    const col = await getVanityMatchesCollection()
    if (clearAll) {
      await col.deleteMany({ $or: [{ userId }, { userId: 'global' }] })
      return NextResponse.json({ success: true })
    }
    await col.deleteOne({ $or: [{ userId }, { userId: 'global' }], id })
    return NextResponse.json({ success: true, id })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to delete vanity match' }, { status: 500 })
  }
}

// app/api/vanity/matches/route.ts — Vanity match metadata endpoint (never stores or returns private keys or seeds per RULES.md §5)
import { NextRequest, NextResponse } from 'next/server'
import { getVanityMatchesCollection } from '@/lib/db/mongo'
import { enforceMatchCap, resolveVanityUserId } from '@/lib/vanity-db'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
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
    const userId = resolveVanityUserId(req)
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody) || typeof rawBody.address !== 'string') {
      return NextResponse.json({ error: 'Invalid match metadata' }, { status: 400 })
    }

    const address = rawBody.address.trim()
    const id = typeof rawBody.id === 'string' && rawBody.id.trim() ? rawBody.id.trim() : `match-${Date.now()}`
    const matchedPattern = typeof rawBody.matchedPattern === 'string' ? rawBody.matchedPattern.trim() : 'vanity'
    const matchedLabel = typeof rawBody.matchedLabel === 'string' ? rawBody.matchedLabel.trim() : undefined
    const runId = typeof rawBody.runId === 'string' ? rawBody.runId.trim() : undefined
    const attempts = typeof rawBody.attempts === 'number' ? rawBody.attempts : 1
    const elapsedMs = typeof rawBody.elapsedMs === 'number' ? rawBody.elapsedMs : 0
    const createdAt = new Date().toISOString()

    const col = await getVanityMatchesCollection()
    await col.updateOne(
      { userId, id },
      {
        $set: {
          id, userId, address, privateKey: '', matchedPattern,
          ...(matchedLabel ? { matchedLabel } : {}),
          ...(runId ? { runId } : {}),
          highlightRanges: [], attempts, elapsedMs, createdAt,
        },
      },
      { upsert: true },
    )
    await enforceMatchCap(userId)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to record match metadata' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const col = await getVanityMatchesCollection()
    await col.deleteMany({ userId })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to clear matches' }, { status: 500 })
  }
}

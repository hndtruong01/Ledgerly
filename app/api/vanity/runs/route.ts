// app/api/vanity/runs/route.ts — CRUD endpoint for vanity run history metadata (never touches secrets)
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getVanityRunsCollection } from '@/lib/db/mongo'
import {
  enforceRunCap,
  resolveVanityUserId,
  sanitizeAndClampRun,
  toRunDto,
} from '@/lib/vanity-db'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const userId = resolveVanityUserId(req)
    const col = await getVanityRunsCollection()
    const docs = await col.find({ userId }).sort({ timestamp: -1 }).limit(200).toArray()
    return NextResponse.json({ runs: docs.map(toRunDto) })
  } catch {
    return NextResponse.json({ runs: [] })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const userId = resolveVanityUserId(req)
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ error: 'Invalid run payload' }, { status: 400 })
    }

    const rawItems: unknown[] = Array.isArray(rawBody.items) ? rawBody.items : [rawBody]
    const col = await getVanityRunsCollection()

    for (const item of rawItems) {
      if (!isRecord(item)) continue
      const doc = sanitizeAndClampRun(item, userId)
      if (!doc) continue
      await col.updateOne({ userId, id: doc.id }, { $set: doc }, { upsert: true })
    }

    await enforceRunCap(userId)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to record vanity run' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const userId = resolveVanityUserId(req)
    const all = req.nextUrl.searchParams.get('all') === '1'
    const id = req.nextUrl.searchParams.get('id')?.trim()
    const col = await getVanityRunsCollection()
    if (all) {
      await col.deleteMany({ userId })
      return NextResponse.json({ ok: true })
    }
    if (!id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 })
    }
    await col.deleteOne({ userId, id })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to delete vanity run' }, { status: 500 })
  }
}

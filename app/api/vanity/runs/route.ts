// app/api/vanity/runs/route.ts — GET, POST, PATCH, DELETE for vanity_runs (scoped by userId, cap 200, never addresses/keys/phrases)
import { NextRequest, NextResponse } from 'next/server'
import { getVanityRunsCollection } from '@/lib/db/mongo'
import {
  enforceRunCap,
  hasForbiddenVanityFields,
  MAX_VANITY_RUNS_PER_USER,
  resolveVanityUserId,
  sanitizeAndClampRun,
  toRunDto,
} from '@/lib/vanity-db'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const col = await getVanityRunsCollection()
    const docs = await col
      .find({ userId }, { projection: { _id: 0 } })
      .sort({ timestamp: -1 })
      .limit(MAX_VANITY_RUNS_PER_USER)
      .toArray()
    return NextResponse.json({ runs: docs.map(toRunDto) })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load runs' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenVanityFields(rawBody)) {
      return NextResponse.json({ error: 'Security violation: addresses, keys, and phrases are forbidden' }, { status: 400 })
    }
    const userId = resolveVanityUserId(req)
    const col = await getVanityRunsCollection()
    const bodyObj = rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {}
    const rawItems: unknown[] = Array.isArray(bodyObj.items) ? bodyObj.items : [rawBody]

    const validDocs = rawItems
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, MAX_VANITY_RUNS_PER_USER)
      .map((item) => sanitizeAndClampRun(item, userId))
      .filter((doc): doc is NonNullable<typeof doc> => doc !== null)

    if (validDocs.length === 0) {
      return NextResponse.json({ error: 'Invalid run payload (requires at least 1 valid pattern)' }, { status: 400 })
    }

    await Promise.all(
      validDocs.map((doc) => col.updateOne({ userId, id: doc.id }, { $set: doc }, { upsert: true }))
    )
    await enforceRunCap(userId)

    const docs = await col.find({ userId }, { projection: { _id: 0 } }).sort({ timestamp: -1 }).limit(MAX_VANITY_RUNS_PER_USER).toArray()
    return NextResponse.json({ run: toRunDto(validDocs[0]), runs: docs.map(toRunDto) }, { status: 201 })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save run' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenVanityFields(rawBody) || !rawBody || typeof rawBody !== 'object') {
      return NextResponse.json({ error: 'Invalid or forbidden update payload' }, { status: 400 })
    }
    const body = rawBody as Record<string, unknown>
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id) return NextResponse.json({ error: 'Missing run id' }, { status: 400 })

    const userId = resolveVanityUserId(req)
    const col = await getVanityRunsCollection()
    const existing = await col.findOne({ userId, id }, { projection: { _id: 0 } })
    if (!existing) return NextResponse.json({ error: 'Run not found' }, { status: 404 })

    const merged = sanitizeAndClampRun({ ...existing, ...body }, userId)
    if (!merged) return NextResponse.json({ error: 'Invalid updated run state' }, { status: 400 })

    await col.updateOne({ userId, id }, { $set: merged })
    return NextResponse.json({ run: toRunDto(merged) })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to update run' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')?.trim()
    const clearAll = searchParams.get('all') === '1' || !id
    const col = await getVanityRunsCollection()
    if (clearAll) {
      await col.deleteMany({ userId })
      return NextResponse.json({ success: true })
    }
    await col.deleteOne({ userId, id })
    return NextResponse.json({ success: true, id })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to delete run' }, { status: 500 })
  }
}

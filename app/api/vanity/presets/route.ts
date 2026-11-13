// app/api/vanity/presets/route.ts — CRUD endpoint for saved vanity pattern presets (never touches secrets)
import { NextRequest, NextResponse } from 'next/server'
import { getVanityPresetsCollection } from '@/lib/db/mongo'
import {
  enforcePresetCap,
  resolveVanityUserId,
  sanitizeAndClampPreset,
  toPresetDto,
} from '@/lib/vanity-db'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const col = await getVanityPresetsCollection()
    const docs = await col.find({ userId }).sort({ updatedAt: -1 }).limit(100).toArray()
    return NextResponse.json({ presets: docs.map(toPresetDto) })
  } catch {
    return NextResponse.json({ presets: [] })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ error: 'Invalid preset payload' }, { status: 400 })
    }

    const rawItems: unknown[] = Array.isArray(rawBody.items) ? rawBody.items : [rawBody]
    const col = await getVanityPresetsCollection()

    for (const item of rawItems) {
      if (!isRecord(item)) continue
      const doc = sanitizeAndClampPreset(item, userId)
      if (!doc) continue
      await col.updateOne({ userId, id: doc.id }, { $set: doc }, { upsert: true })
    }

    await enforcePresetCap(userId)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to save preset' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody) || typeof rawBody.id !== 'string' || typeof rawBody.name !== 'string') {
      return NextResponse.json({ error: 'id and name are required' }, { status: 400 })
    }
    const id = rawBody.id.trim()
    const name = rawBody.name.trim().slice(0, 80)
    if (!id || !name) {
      return NextResponse.json({ error: 'Invalid id or name' }, { status: 400 })
    }
    const col = await getVanityPresetsCollection()
    await col.updateOne({ userId, id }, { $set: { name, updatedAt: new Date().toISOString() } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to rename preset' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const id = req.nextUrl.searchParams.get('id')?.trim()
    if (!id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 })
    }
    const col = await getVanityPresetsCollection()
    await col.deleteOne({ userId, id })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to delete preset' }, { status: 500 })
  }
}

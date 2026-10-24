// app/api/vanity/presets/route.ts — GET, POST, PATCH, DELETE for vanity_presets (scoped by userId, cap 100, never addresses/keys/phrases)
import { NextRequest, NextResponse } from 'next/server'
import { getVanityPresetsCollection } from '@/lib/db/mongo'
import {
  enforcePresetCap,
  hasForbiddenVanityFields,
  MAX_VANITY_PRESETS_PER_USER,
  resolveVanityUserId,
  sanitizeAndClampPreset,
  sanitizeVanityPatterns,
  toPresetDto,
} from '@/lib/vanity-db'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const col = await getVanityPresetsCollection()
    const docs = await col
      .find({ userId }, { projection: { _id: 0 } })
      .sort({ updatedAt: -1 })
      .limit(MAX_VANITY_PRESETS_PER_USER)
      .toArray()
    return NextResponse.json({ presets: docs.map(toPresetDto) })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load presets' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenVanityFields(rawBody)) {
      return NextResponse.json({ error: 'Security violation: addresses, keys, and phrases are forbidden' }, { status: 400 })
    }
    const userId = resolveVanityUserId(req)
    const col = await getVanityPresetsCollection()
    const bodyObj = rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {}
    const rawItems: unknown[] = Array.isArray(bodyObj.items) ? bodyObj.items : [rawBody]

    const validDocs = rawItems
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, MAX_VANITY_PRESETS_PER_USER)
      .map((item) => sanitizeAndClampPreset(item, userId))
      .filter((doc): doc is NonNullable<typeof doc> => doc !== null)

    if (validDocs.length === 0) {
      return NextResponse.json({ error: 'Invalid preset payload (requires name and at least 1 valid pattern)' }, { status: 400 })
    }

    await Promise.all(
      validDocs.map((doc) => col.updateOne({ userId, id: doc.id }, { $set: doc }, { upsert: true }))
    )
    await enforcePresetCap(userId)

    const docs = await col.find({ userId }, { projection: { _id: 0 } }).sort({ updatedAt: -1 }).limit(MAX_VANITY_PRESETS_PER_USER).toArray()
    return NextResponse.json({ preset: toPresetDto(validDocs[0]), presets: docs.map(toPresetDto) }, { status: 201 })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save preset' }, { status: 500 })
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
    if (!id) return NextResponse.json({ error: 'Missing preset id' }, { status: 400 })

    const userId = resolveVanityUserId(req)
    const col = await getVanityPresetsCollection()
    const updateFields: Record<string, unknown> = { updatedAt: new Date().toISOString() }
    if (typeof body.name === 'string' && body.name.trim()) updateFields.name = body.name.trim().slice(0, 80)
    if (Array.isArray(body.patterns)) {
      const cleanPatterns = sanitizeVanityPatterns(body.patterns)
      if (cleanPatterns.length > 0) updateFields.patterns = cleanPatterns
    }

    const updated = await col.findOneAndUpdate(
      { userId, id },
      { $set: updateFields },
      { returnDocument: 'after', projection: { _id: 0 } }
    )
    if (!updated) return NextResponse.json({ error: 'Preset not found' }, { status: 404 })
    return NextResponse.json({ preset: toPresetDto(updated) })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to update preset' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')?.trim()
    const clearAll = searchParams.get('all') === '1'
    const col = await getVanityPresetsCollection()
    if (clearAll) {
      await col.deleteMany({ userId })
      return NextResponse.json({ success: true })
    }
    if (!id) return NextResponse.json({ error: 'Missing id query parameter' }, { status: 400 })
    await col.deleteOne({ userId, id })
    return NextResponse.json({ success: true, id })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to delete preset' }, { status: 500 })
  }
}

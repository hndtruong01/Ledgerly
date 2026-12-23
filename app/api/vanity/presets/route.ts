// app/api/vanity/presets/route.ts — CRUD endpoint for saved vanity pattern presets with stable session userId scoping (never touches secrets)
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getVanityPresetsCollection } from '@/lib/db/mongo'
import { nowVietnamIsoString } from '@/lib/time-vn'
import { enforcePresetCap, sanitizeAndClampPreset, toPresetDto } from '@/lib/vanity-db'
import { buildVanityPresetUserScope } from '@/lib/vanity-preset-db-helpers'
import { hasSecretFieldsInPlanPayload } from '@/lib/vanity-shared-plan'
const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const scope = buildVanityPresetUserScope(req, auth.ctx.userId)
    const col = await getVanityPresetsCollection()
    const docs = await col.find({ userId: { $in: scope.readUserIds } }).sort({ updatedAt: -1 }).limit(100).toArray()
    const seen = new Set<string>()
    const deduped = []
    for (const doc of docs) {
      if (seen.has(doc.id)) continue
      seen.add(doc.id)
      deduped.push(toPresetDto(doc))
    }
    return NextResponse.json({ presets: deduped })
  } catch {
    return NextResponse.json({ presets: [] })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const scope = buildVanityPresetUserScope(req, auth.ctx.userId)
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ error: 'Invalid preset payload' }, { status: 400 })
    }
    if (hasSecretFieldsInPlanPayload(rawBody)) {
      return NextResponse.json({ error: 'Secrets and keys are not allowed in presets' }, { status: 400 })
    }

    const rawItems: unknown[] = Array.isArray(rawBody.items) ? rawBody.items : [rawBody]
    const col = await getVanityPresetsCollection()
    let savedCount = 0

    for (const item of rawItems) {
      if (!isRecord(item)) continue
      const doc = sanitizeAndClampPreset(item, scope.writeUserId)
      if (!doc) continue
      await col.updateOne({ userId: scope.writeUserId, id: doc.id }, { $set: doc }, { upsert: true })
      savedCount += 1
    }

    if (savedCount === 0) {
      return NextResponse.json({ error: 'Preset requires a name and at least 1 pattern.' }, { status: 400 })
    }

    await enforcePresetCap(scope.writeUserId)
    return NextResponse.json({ ok: true, savedCount })
  } catch {
    return NextResponse.json({ error: 'Failed to save preset to database' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const scope = buildVanityPresetUserScope(req, auth.ctx.userId)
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
    await col.updateMany(
      { userId: { $in: scope.readUserIds }, id },
      { $set: { name, userId: scope.writeUserId, updatedAt: nowVietnamIsoString() } }
    )
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to rename preset' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const scope = buildVanityPresetUserScope(req, auth.ctx.userId)
    const id = req.nextUrl.searchParams.get('id')?.trim()
    if (!id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 })
    }
    const col = await getVanityPresetsCollection()
    await col.deleteMany({ userId: { $in: scope.readUserIds }, id })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to delete preset' }, { status: 500 })
  }
}

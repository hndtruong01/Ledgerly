// app/api/address-book/route.ts — Address book MongoDB GET, POST upsert, and DELETE endpoint
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getAddressBookCollection, type AddressBookDocument } from '@/lib/db/mongo'
import { nowVietnamIsoString, toVietnamIsoString } from '@/lib/time-vn'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const col = await getAddressBookCollection()
    const items = await col
      .find({ userId: auth.ctx.userId }, { projection: { _id: 0 } })
      .sort({ updatedAt: -1 })
      .limit(500)
      .toArray()
    return NextResponse.json({ items })
  } catch {
    return NextResponse.json({ items: [] })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ error: 'Invalid address book payload' }, { status: 400 })
    }

    const rawItems: unknown[] = Array.isArray(rawBody.items) ? rawBody.items : [rawBody]
    const col = await getAddressBookCollection()
    const nowIso = nowVietnamIsoString()

    for (const item of rawItems.slice(0, 200)) {
      if (!isRecord(item) || typeof item.address !== 'string' || !item.address.trim()) continue
      const address = item.address.trim()
      const addressLower = address.toLowerCase()
      const doc: AddressBookDocument = {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `ab-${Date.now()}`,
        userId: auth.ctx.userId,
        address,
        addressLower,
        label: typeof item.label === 'string' ? item.label.trim().slice(0, 120) : '',
        group: typeof item.group === 'string' && item.group.trim() ? item.group.trim().slice(0, 60) : 'General',
        note: typeof item.note === 'string' ? item.note.trim().slice(0, 500) : '',
        source: item.source === 'wallets' || item.source === 'activity' ? item.source : 'manual',
        updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? toVietnamIsoString(item.updatedAt) : nowIso,
      }
      await col.updateOne(
        { userId: auth.ctx.userId, addressLower },
        { $set: doc },
        { upsert: true },
      )
    }

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to save address book' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const id = req.nextUrl.searchParams.get('id')?.trim()
    if (!id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 })
    }
    const col = await getAddressBookCollection()
    await col.deleteOne({ userId: auth.ctx.userId, id })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to delete address book entry' }, { status: 500 })
  }
}

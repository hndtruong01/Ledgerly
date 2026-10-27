// app/api/address-book/route.ts — Authenticated CRUD for address_book collection (address, label, group, note, source)
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getAddressBookCollection, type AddressBookDocument } from '@/lib/db/mongo'

export async function GET(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  try {
    const col = await getAddressBookCollection()
    const docs = await col.find({ userId: auth.ctx.userId }).sort({ updatedAt: -1 }).limit(500).toArray()
    return NextResponse.json({
      items: docs.map(({ _id: _unused, ...rest }) => rest),
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load address book' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  try {
    const raw = (await req.json()) as { items?: unknown[]; address?: string; label?: string; group?: string; note?: string; source?: string }
    const list = Array.isArray(raw.items) ? raw.items : raw.address ? [raw] : []
    if (list.length === 0) {
      return NextResponse.json({ error: 'No address book entries provided' }, { status: 400 })
    }

    const col = await getAddressBookCollection()
    const nowIso = new Date().toISOString()
    let upserted = 0

    for (const item of list.slice(0, 200)) {
      const rec = item as Partial<AddressBookDocument>
      const address = (rec.address ?? '').trim()
      if (!address) continue
      const addressLower = address.toLowerCase()
      const source = rec.source === 'activity' || rec.source === 'manual' ? rec.source : 'wallets'
      await col.updateOne(
        { userId: auth.ctx.userId, addressLower },
        {
          $set: {
            userId: auth.ctx.userId,
            address,
            addressLower,
            label: (rec.label ?? address.slice(0, 10)).trim(),
            group: (rec.group ?? 'General').trim(),
            note: (rec.note ?? '').trim(),
            source,
            updatedAt: nowIso,
          },
          $setOnInsert: { id: rec.id?.trim() || `ab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
        },
        { upsert: true }
      )
      upserted += 1
    }

    return NextResponse.json({ ok: true, upserted })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save address book' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  try {
    const address = req.nextUrl.searchParams.get('address')?.trim().toLowerCase()
    if (!address) return NextResponse.json({ error: 'Missing address parameter' }, { status: 400 })
    const col = await getAddressBookCollection()
    await col.deleteOne({ userId: auth.ctx.userId, addressLower: address })
    return NextResponse.json({ ok: true })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to delete address book entry' }, { status: 500 })
  }
}

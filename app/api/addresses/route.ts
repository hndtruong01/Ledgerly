// app/api/addresses/route.ts — Public CRUD API for wallet_addresses collection with balance snapshot persistence and PATCH upsert
import { NextRequest, NextResponse } from 'next/server'
import { createAddressSchema, hasForbiddenSecretField, mergePersistedBalanceSnapshot, toPublicDto, updateAddressSchema } from '@/lib/address-api-schema'
import { getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'

export async function GET(): Promise<NextResponse> {
  try {
    const col = await getWalletAddressesCollection()
    const docs = await col.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
    return NextResponse.json({ addresses: docs.map(toPublicDto) })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Database query failed' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) return NextResponse.json({ error: 'Security Violation: Secrets and keys are never accepted.' }, { status: 400 })
    const parsed = createAddressSchema.safeParse(rawBody)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input payload' }, { status: 400 })

    const col = await getWalletAddressesCollection()
    const chainClean = parsed.data.chain.trim().toLowerCase()
    const addressLower = parsed.data.address.trim().toLowerCase()
    const duplicate = await col.findOne({ chain: chainClean, addressLower })
    if (duplicate) {
      if (parsed.data.balance) await col.updateOne({ id: duplicate.id }, { $set: { balance: mergePersistedBalanceSnapshot(duplicate.balance, parsed.data.balance) } })
      return NextResponse.json({ error: 'Duplicate EVM address for this chain' }, { status: 409 })
    }
    const doc: WalletAddressDocument = {
      id: parsed.data.id ?? crypto.randomUUID(), label: parsed.data.label.trim(), chain: chainClean,
      address: parsed.data.address.trim(), addressLower, tracked: parsed.data.tracked, createdAt: new Date().toISOString(),
      ...(parsed.data.balance ? { balance: mergePersistedBalanceSnapshot(null, parsed.data.balance) } : {}),
    }
    await col.insertOne(doc)
    return NextResponse.json({ address: toPublicDto(doc) }, { status: 201 })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Create address failed' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) return NextResponse.json({ error: 'Security Violation: Secrets are never accepted.' }, { status: 400 })
    const parsed = updateAddressSchema.safeParse(rawBody)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload' }, { status: 400 })

    const col = await getWalletAddressesCollection()
    const chainClean = (parsed.data.chain ?? 'ethereum').trim().toLowerCase()
    const addressTrimmed = parsed.data.address?.trim()
    const addressLower = addressTrimmed?.toLowerCase()

    let existing = parsed.data.id ? await col.findOne({ id: parsed.data.id.trim() }) : null
    if (!existing && addressLower) existing = await col.findOne({ chain: chainClean, addressLower })

    if (!existing) {
      if (!addressTrimmed || !addressLower) return NextResponse.json({ error: 'Address not found and no address provided for upsert' }, { status: 404 })
      const newDoc: WalletAddressDocument = {
        id: parsed.data.id?.trim() || crypto.randomUUID(), label: parsed.data.label?.trim() || `Wallet ${addressTrimmed.slice(0, 6)}`,
        chain: chainClean, address: addressTrimmed, addressLower, tracked: parsed.data.tracked ?? false, createdAt: new Date().toISOString(),
        ...(parsed.data.balance ? { balance: mergePersistedBalanceSnapshot(null, parsed.data.balance) } : {}),
      }
      await col.insertOne(newDoc)
      return NextResponse.json({ address: toPublicDto(newDoc), upserted: true })
    }

    const updateFields: Partial<WalletAddressDocument> = {}
    if (parsed.data.label !== undefined) updateFields.label = parsed.data.label.trim()
    if (parsed.data.tracked !== undefined) updateFields.tracked = parsed.data.tracked
    if (parsed.data.balance !== undefined) updateFields.balance = mergePersistedBalanceSnapshot(existing.balance, parsed.data.balance)

    const updated = await col.findOneAndUpdate({ id: existing.id }, { $set: updateFields }, { returnDocument: 'after', projection: { _id: 0 } })
    if (!updated) return NextResponse.json({ error: 'Address not found' }, { status: 404 })
    return NextResponse.json({ address: toPublicDto(updated) })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Update failed' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const id = new URL(req.url).searchParams.get('id')?.trim()
    if (!id) return NextResponse.json({ error: 'Missing id query parameter' }, { status: 400 })
    const col = await getWalletAddressesCollection()
    const result = await col.deleteOne({ id })
    if (result.deletedCount === 0) return NextResponse.json({ error: 'Address not found' }, { status: 404 })
    return NextResponse.json({ success: true, id })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Delete failed' }, { status: 500 })
  }
}

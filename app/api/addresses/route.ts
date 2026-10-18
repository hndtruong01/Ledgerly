// app/api/addresses/route.ts — Public CRUD API for wallet_addresses collection (never accepts/returns secrets)

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  getWalletAddressesCollection,
  type WalletAddressDocument,
} from '@/lib/db/mongo'

const FORBIDDEN_SECRET_KEYS = [
  'secret',
  'mnemonic',
  'seedPhrase',
  'privateKey',
  'seed',
  'encryptedSecret',
  'encryptedSecrets',
  'plaintextSecret',
]

const evmAddressRegex = /^0x[a-fA-F0-9]{40}$/

const createAddressSchema = z
  .object({
    id: z.string().min(1).optional(),
    label: z.string().min(1).max(120),
    chain: z.string().min(1).max(60),
    address: z.string().regex(evmAddressRegex, 'Invalid EVM address format'),
    tracked: z.boolean().default(true),
  })
  .strict()

const updateAddressSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1).max(120).optional(),
    tracked: z.boolean().optional(),
  })
  .strict()

const toPublicDto = (doc: WalletAddressDocument) => ({
  id: doc.id,
  label: doc.label,
  chain: doc.chain,
  address: doc.address,
  tracked: doc.tracked,
  createdAt: doc.createdAt,
})

const hasForbiddenSecretField = (obj: unknown): boolean => {
  if (!obj || typeof obj !== 'object') return false
  return FORBIDDEN_SECRET_KEYS.some((key) => key in obj)
}

export async function GET(): Promise<NextResponse> {
  try {
    const col = await getWalletAddressesCollection()
    const docs = await col.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
    return NextResponse.json({ addresses: docs.map(toPublicDto) })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Database query failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) {
      return NextResponse.json(
        { error: 'Security Violation: Secrets and keys are never accepted.' },
        { status: 400 }
      )
    }

    const parsed = createAddressSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid input payload' },
        { status: 400 }
      )
    }

    const col = await getWalletAddressesCollection()
    const chainClean = parsed.data.chain.trim().toLowerCase()
    const addressLower = parsed.data.address.trim().toLowerCase()

    const duplicate = await col.findOne({ chain: chainClean, addressLower })
    if (duplicate) {
      return NextResponse.json({ error: 'Duplicate EVM address for this chain' }, { status: 409 })
    }

    const doc: WalletAddressDocument = {
      id: parsed.data.id ?? crypto.randomUUID(),
      label: parsed.data.label.trim(),
      chain: chainClean,
      address: parsed.data.address.trim(),
      addressLower,
      tracked: parsed.data.tracked,
      createdAt: new Date().toISOString(),
    }

    await col.insertOne(doc)
    return NextResponse.json({ address: toPublicDto(doc) }, { status: 201 })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Create address failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) {
      return NextResponse.json(
        { error: 'Security Violation: Secrets are never accepted.' },
        { status: 400 }
      )
    }

    const parsed = updateAddressSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid update payload' },
        { status: 400 }
      )
    }

    const col = await getWalletAddressesCollection()
    const updateFields: Partial<WalletAddressDocument> = {}
    if (parsed.data.label !== undefined) updateFields.label = parsed.data.label.trim()
    if (parsed.data.tracked !== undefined) updateFields.tracked = parsed.data.tracked

    const updated = await col.findOneAndUpdate(
      { id: parsed.data.id.trim() },
      { $set: updateFields },
      { returnDocument: 'after', projection: { _id: 0 } }
    )

    if (!updated) {
      return NextResponse.json({ error: 'Address not found' }, { status: 404 })
    }

    return NextResponse.json({ address: toPublicDto(updated) })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Update failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')?.trim()
    if (!id) {
      return NextResponse.json({ error: 'Missing id query parameter' }, { status: 400 })
    }

    const col = await getWalletAddressesCollection()
    const result = await col.deleteOne({ id })
    if (result.deletedCount === 0) {
      return NextResponse.json({ error: 'Address not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true, id })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Delete failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

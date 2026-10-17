// app/api/addresses/route.ts — Protected CRUD API for wallet_addresses collection (never accepts/returns secrets)

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  ACCESS_COOKIE_NAME,
  checkRateLimit,
  extractClientIp,
  verifySessionCookieValue,
} from '@/lib/auth'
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

const guardRequest = async (req: NextRequest): Promise<NextResponse | null> => {
  const ip: string = extractClientIp(req.headers)
  const rate = await checkRateLimit(ip)
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded', retryAfterSeconds: rate.retryAfterSeconds },
      { status: 429 }
    )
  }

  const cookieVal: string | undefined =
    req.cookies.get(ACCESS_COOKIE_NAME)?.value
  if (!verifySessionCookieValue(cookieVal)) {
    return NextResponse.json(
      { error: 'Unauthorized: Valid session cookie required' },
      { status: 401 }
    )
  }

  return null
}

const hasForbiddenSecretField = (obj: unknown): boolean => {
  if (!obj || typeof obj !== 'object') {
    return false
  }
  return FORBIDDEN_SECRET_KEYS.some((key) => key in obj)
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const denied: NextResponse | null = await guardRequest(req)
  if (denied) {
    return denied
  }

  try {
    const col = await getWalletAddressesCollection()
    const docs: WalletAddressDocument[] = await col
      .find({}, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .toArray()
    return NextResponse.json({ addresses: docs.map(toPublicDto) })
  } catch (err: unknown) {
    const message: string =
      err instanceof Error ? err.message : 'Database query failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const denied: NextResponse | null = await guardRequest(req)
  if (denied) {
    return denied
  }

  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) {
      return NextResponse.json(
        {
          error:
            'Security Policy Violation: Secrets, mnemonics, and private keys are never accepted.',
        },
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
    const chainClean: string = parsed.data.chain.trim().toLowerCase()
    const addressLower: string = parsed.data.address.trim().toLowerCase()

    const duplicate = await col.findOne({
      chain: chainClean,
      addressLower,
    })
    if (duplicate) {
      return NextResponse.json(
        { error: 'Duplicate EVM address for this chain' },
        { status: 409 }
      )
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
    const message: string =
      err instanceof Error ? err.message : 'Failed to create address'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  const denied: NextResponse | null = await guardRequest(req)
  if (denied) {
    return denied
  }

  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) {
      return NextResponse.json(
        { error: 'Secrets and keys are never accepted' },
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
    if (parsed.data.label !== undefined) {
      updateFields.label = parsed.data.label.trim()
    }
    if (parsed.data.tracked !== undefined) {
      updateFields.tracked = parsed.data.tracked
    }

    const updated = await col.findOneAndUpdate(
      { id: parsed.data.id },
      { $set: updateFields },
      { returnDocument: 'after', projection: { _id: 0 } }
    )

    if (!updated) {
      return NextResponse.json({ error: 'Address not found' }, { status: 404 })
    }

    return NextResponse.json({ address: toPublicDto(updated) })
  } catch (err: unknown) {
    const message: string =
      err instanceof Error ? err.message : 'Failed to update address'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const denied: NextResponse | null = await guardRequest(req)
  if (denied) {
    return denied
  }

  try {
    const id: string | null = req.nextUrl.searchParams.get('id')
    if (!id) {
      return NextResponse.json(
        { error: 'Missing required id query parameter' },
        { status: 400 }
      )
    }

    const col = await getWalletAddressesCollection()
    const res = await col.deleteOne({ id })
    if (res.deletedCount === 0) {
      return NextResponse.json({ error: 'Address not found' }, { status: 404 })
    }
    return NextResponse.json({ deletedId: id })
  } catch (err: unknown) {
    const message: string =
      err instanceof Error ? err.message : 'Failed to delete address'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

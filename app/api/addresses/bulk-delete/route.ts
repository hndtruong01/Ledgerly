// app/api/addresses/bulk-delete/route.ts — Chunked bulk delete endpoint (max 500 IDs per request) for wallet_addresses, wallet_secrets, and deleted_wallet_ids
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { recordDeletedWalletIds } from '@/lib/db/deleted-wallets'
import { getWalletAddressesCollection } from '@/lib/db/mongo'
import { getWalletSecretsCollection } from '@/lib/db/secrets-db'

const MAX_BULK_DELETE_IDS = 500

const bulkDeletePayloadSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(160)).max(MAX_BULK_DELETE_IDS).optional(),
  addresses: z.array(z.string().trim().min(1).max(160)).max(MAX_BULK_DELETE_IDS).optional(),
  reason: z.enum(['deleted', 'migrated_to_sheet']).optional(),
}).refine((d) => (d.ids?.length ?? 0) > 0 || (d.addresses?.length ?? 0) > 0, {
  message: 'Invalid bulk delete payload (1..500 IDs or addresses required)',
})

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const raw: unknown = await req.json()
    const parsed = bulkDeletePayloadSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid bulk delete payload (1..500 IDs required)' },
        { status: 400 }
      )
    }

    const ids = Array.from(new Set(parsed.data.ids ?? []))
    const rawAddresses = Array.from(new Set(parsed.data.addresses ?? []))
    const lowerAddresses = Array.from(new Set(rawAddresses.map((a) => a.toLowerCase())))
    const allAddressVariants = Array.from(new Set([...rawAddresses, ...lowerAddresses]))

    const [addrCol, secCol] = await Promise.all([
      getWalletAddressesCollection(),
      getWalletSecretsCollection(),
    ])

    const addrOrClauses: Array<Record<string, unknown>> = []
    const secOrClauses: Array<Record<string, unknown>> = []

    if (ids.length > 0) {
      addrOrClauses.push({ id: { $in: ids } })
      secOrClauses.push({ walletId: { $in: ids } })
    }
    if (allAddressVariants.length > 0) {
      addrOrClauses.push({ address: { $in: allAddressVariants } })
      addrOrClauses.push({ addressLower: { $in: lowerAddresses } })
      secOrClauses.push({ address: { $in: allAddressVariants } })
    }

    const [addrRes, secRes] = await Promise.all([
      addrOrClauses.length > 0 ? addrCol.deleteMany({ $or: addrOrClauses }) : Promise.resolve({ deletedCount: 0 }),
      secOrClauses.length > 0 ? secCol.deleteMany({ $or: secOrClauses }) : Promise.resolve({ deletedCount: 0 }),
      recordDeletedWalletIds({
        ids,
        addresses: lowerAddresses,
        reason: parsed.data.reason ?? 'deleted',
      }),
    ])

    return NextResponse.json({
      ok: true,
      requestedCount: Math.max(ids.length, rawAddresses.length),
      deletedCount: addrRes.deletedCount ?? 0,
      deletedSecretsCount: secRes.deletedCount ?? 0,
      deletedIds: ids,
    })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Chunked bulk delete failed' },
      { status: 500 }
    )
  }
}

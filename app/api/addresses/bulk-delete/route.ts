// app/api/addresses/bulk-delete/route.ts — Chunked bulk delete endpoint (max 500 IDs per request) for wallet_addresses and wallet_secrets
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getWalletAddressesCollection, getWalletSecretsCollection } from '@/lib/db/mongo'

export const MAX_BULK_DELETE_IDS = 500

const bulkDeletePayloadSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(160)).min(1).max(MAX_BULK_DELETE_IDS),
})

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  try {
    const raw: unknown = await req.json()
    const parsed = bulkDeletePayloadSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid bulk delete payload (1..500 IDs required)' },
        { status: 400 }
      )
    }

    const ids = Array.from(new Set(parsed.data.ids))
    const userId = auth.ctx.userId
    const [addrCol, secCol] = await Promise.all([
      getWalletAddressesCollection(),
      getWalletSecretsCollection(),
    ])

    const [addrRes, secRes] = await Promise.all([
      addrCol.deleteMany({ userId, id: { $in: ids } }),
      secCol.deleteMany({ userId, walletId: { $in: ids } }),
    ])

    return NextResponse.json({
      ok: true,
      requestedCount: ids.length,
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

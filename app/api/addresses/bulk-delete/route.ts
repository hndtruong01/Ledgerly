// app/api/addresses/bulk-delete/route.ts — Chunked bulk delete endpoint recording tombstones in deleted_wallet_ids and purging wallet_secrets
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { recordDeletedWalletIds, type DeletedWalletReason } from '@/lib/db/deleted-wallets'
import { getWalletAddressesCollection } from '@/lib/db/mongo'
import { getWalletSecretsCollection } from '@/lib/db/secrets-db'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ error: 'Invalid bulk-delete payload' }, { status: 400 })
    }

    const ids: string[] = Array.isArray(rawBody.ids)
      ? rawBody.ids.filter((i): i is string => typeof i === 'string').map((i) => i.trim()).filter(Boolean)
      : []
    const addresses: string[] = Array.isArray(rawBody.addresses)
      ? rawBody.addresses.filter((a): a is string => typeof a === 'string').map((a) => a.trim()).filter(Boolean)
      : []
    const addressLowers = addresses.map((a) => a.toLowerCase())
    const reason: DeletedWalletReason = rawBody.reason === 'migrated_to_sheet' ? 'migrated_to_sheet' : 'deleted'

    if (ids.length === 0 && addresses.length === 0) {
      return NextResponse.json({ ok: true, deletedCount: 0 })
    }

    await recordDeletedWalletIds({ ids, addresses: addressLowers, reason })

    const [addrCol, secretsCol] = await Promise.all([
      getWalletAddressesCollection(),
      getWalletSecretsCollection(),
    ])

    const [addrDeleteRes] = await Promise.all([
      addrCol.deleteMany({
        $or: [
          ...(ids.length > 0 ? [{ id: { $in: ids } }] : []),
          ...(addressLowers.length > 0 ? [{ addressLower: { $in: addressLowers } }] : []),
          ...(addresses.length > 0 ? [{ address: { $in: addresses } }] : []),
        ],
      }),
      secretsCol.deleteMany({
        $or: [
          ...(ids.length > 0 ? [{ walletId: { $in: ids } }] : []),
          ...(addresses.length > 0 ? [{ address: { $in: addresses } }] : []),
        ],
      }),
    ])

    return NextResponse.json({
      ok: true,
      deletedCount: addrDeleteRes.deletedCount ?? 0,
    })
  } catch {
    return NextResponse.json({ error: 'Bulk delete failed' }, { status: 500 })
  }
}

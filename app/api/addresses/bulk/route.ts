// app/api/addresses/bulk/route.ts — Bulk public wallet address upsert endpoint delegating to guarded re-add-safe bulk processor
import { NextRequest, NextResponse } from 'next/server'
import { executeBulkAddressesUpsert } from '@/lib/addresses/bulk-upsert'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getDeletedWalletKeySets } from '@/lib/db/deleted-wallets'
import { getWalletAddressesCollection } from '@/lib/db/mongo'

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => null)
    const [col, deletedSets] = await Promise.all([
      getWalletAddressesCollection(),
      getDeletedWalletKeySets(),
    ])
    return await executeBulkAddressesUpsert({
      rawBody,
      userId: auth.ctx.userId,
      col,
      deletedSets,
    })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Bulk address write failed' },
      { status: 400 },
    )
  }
}

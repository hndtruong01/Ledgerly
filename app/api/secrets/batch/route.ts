// app/api/secrets/batch/route.ts — Paginated batch secret read (max 200 walletIds) for Wallets table in-memory display
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import { getWalletSecretsCollection, recordSecretAudit } from '@/lib/db/secrets-db'

const MAX_BATCH_IDS = 200

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    if (!(await checkSecretRateLimit(auth.ctx.clientIp, 120))) {
      return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
    }

    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody) || !Array.isArray(rawBody.walletIds)) {
      return NextResponse.json({ error: 'walletIds array is required' }, { status: 400 })
    }

    const walletIds = rawBody.walletIds
      .filter((id): id is string => typeof id === 'string')
      .map((id) => id.trim())
      .filter(Boolean)

    if (walletIds.length === 0) {
      return NextResponse.json({ ok: true, items: [] })
    }
    if (walletIds.length > MAX_BATCH_IDS) {
      return NextResponse.json({ error: `Max ${MAX_BATCH_IDS} walletIds allowed per batch` }, { status: 400 })
    }

    const col = await getWalletSecretsCollection()
    const docs = await col
      .find({
        userId: auth.ctx.userId,
        $or: [{ walletId: { $in: walletIds } }, { address: { $in: walletIds } }],
      })
      .toArray()

    await recordSecretAudit(`batch:${walletIds.length}`, auth.ctx.clientIp)

    const items = docs.map((d) => ({
      walletId: d.walletId,
      type: d.type,
      secret: d.secret,
      ...(d.address ? { address: d.address } : {}),
      createdAt: d.createdAt,
    }))

    return NextResponse.json({ ok: true, items })
  } catch {
    return NextResponse.json({ error: 'Batch secret read failed' }, { status: 500 })
  }
}

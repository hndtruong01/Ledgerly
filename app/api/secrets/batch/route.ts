// app/api/secrets/batch/route.ts — Login-protected batch secret read endpoint (up to 200 walletIds) with rate limiting and no-store headers
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import { getWalletSecretsCollection, recordSecretAudit } from '@/lib/db/secrets-db'

const MAX_BATCH_IDS = 200
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export interface BatchSecretItem {
  walletId: string
  type: 'seed' | 'key' | 'wif'
  secret: string
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const normalizeSecretType = (v: unknown): 'seed' | 'key' | 'wif' =>
  v === 'key' || v === 'wif' ? v : 'seed'

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  const isRateOk = await checkSecretRateLimit(auth.ctx.clientIp, 120)
  if (!isRateOk) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: NO_STORE_HEADERS })
  }

  try {
    const raw: unknown = await req.json().catch(() => null)
    if (!isRecord(raw)) {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400, headers: NO_STORE_HEADERS })
    }

    const rawList = Array.isArray(raw.walletIds) ? raw.walletIds : Array.isArray(raw.ids) ? raw.ids : null
    if (!rawList) {
      return NextResponse.json({ error: 'walletIds array is required' }, { status: 400, headers: NO_STORE_HEADERS })
    }
    if (rawList.length > MAX_BATCH_IDS) {
      return NextResponse.json(
        { error: `walletIds cannot exceed ${MAX_BATCH_IDS} items` },
        { status: 400, headers: NO_STORE_HEADERS },
      )
    }

    const cleanIds = Array.from(
      new Set(
        rawList
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter((id) => id.length > 0),
      ),
    )
    if (cleanIds.length === 0) {
      return NextResponse.json({ items: [] }, { status: 200, headers: NO_STORE_HEADERS })
    }

    await recordSecretAudit(`batch:${cleanIds.length}`, auth.ctx.clientIp)
    const col = await getWalletSecretsCollection()
    const docs = await col
      .find(
        {
          userId: auth.ctx.userId,
          $or: [{ walletId: { $in: cleanIds } }, { address: { $in: cleanIds } }],
        },
        { projection: { _id: 0, walletId: 1, address: 1, type: 1, secret: 1 } },
      )
      .toArray()

    const items: BatchSecretItem[] = []
    const seen = new Set<string>()
    for (const doc of docs) {
      const secret = typeof doc.secret === 'string' ? doc.secret.trim() : ''
      const walletId = typeof doc.walletId === 'string' ? doc.walletId.trim() : ''
      if (!secret || !walletId || seen.has(walletId)) continue
      seen.add(walletId)
      items.push({ walletId, type: normalizeSecretType(doc.type), secret })
    }

    return NextResponse.json({ items }, { status: 200, headers: NO_STORE_HEADERS })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load secret batch' },
      { status: 500, headers: NO_STORE_HEADERS },
    )
  }
}

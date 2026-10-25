// app/api/secrets/[id]/route.ts — Single secret GET with audit log, PATCH update, rate limiting, and no-store caching
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import { getWalletSecretsCollection, recordSecretAudit } from '@/lib/db/secrets-db'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
import type { BitcoinAddressType } from '@/lib/btc'
import type { ChainFamily } from '@/types/wallet'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  const isRateOk = await checkSecretRateLimit(auth.ctx.clientIp, 30)
  if (!isRateOk) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Cache-Control': 'no-store' } })
  }

  const { id } = await params
  const cleanId = id?.trim()
  if (!cleanId) {
    return NextResponse.json({ error: 'Missing secret id' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    await recordSecretAudit(cleanId, auth.ctx.clientIp)
    const col = await getWalletSecretsCollection()
    const doc = await col.findOne({ walletId: cleanId, userId: auth.ctx.userId }, { projection: { _id: 0, userId: 0 } })

    if (!doc) {
      return NextResponse.json({ error: 'Secret not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    }

    return NextResponse.json(
      { walletId: doc.walletId, type: doc.type, secret: doc.secret, createdAt: doc.createdAt },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to retrieve secret' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

export async function PATCH(req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  const isRateOk = await checkSecretRateLimit(auth.ctx.clientIp, 30)
  if (!isRateOk) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Cache-Control': 'no-store' } })
  }

  const { id } = await params
  const cleanId = id?.trim()
  if (!cleanId) {
    return NextResponse.json({ error: 'Missing secret id' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const raw: unknown = await req.json()
    if (!raw || typeof raw !== 'object') {
      return NextResponse.json({ error: 'Invalid update payload' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }

    const body = raw as {
      secret?: string
      type?: 'seed' | 'key' | 'wif'
      expectedAddress?: string
      chainFamily?: ChainFamily
      addressType?: BitcoinAddressType
      derivationPath?: string
    }

    const secret = body.secret?.trim()
    if (!secret) {
      return NextResponse.json({ error: 'Secret is required for update' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }

    const type = body.type === 'key' || body.type === 'wif' ? body.type : 'seed'
    if (body.expectedAddress) {
      const verifyRes = verifySecretMatchesAddress({
        secret,
        type,
        expectedAddress: body.expectedAddress,
        chainFamily: body.chainFamily,
        addressType: body.addressType,
        derivationPath: body.derivationPath,
      })
      if (!verifyRes.matches) {
        return NextResponse.json({ error: verifyRes.mismatchReason || 'Address derivation mismatch' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
      }
    }

    const col = await getWalletSecretsCollection()
    const updateResult = await col.updateOne(
      { walletId: cleanId, userId: auth.ctx.userId },
      { $set: { secret, type, updatedAt: new Date().toISOString() }, $setOnInsert: { createdAt: new Date().toISOString() } },
      { upsert: true }
    )

    return NextResponse.json({ success: true, walletId: cleanId, updated: Boolean(updateResult.acknowledged) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Secret update failed' }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}

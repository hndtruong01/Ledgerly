// app/api/secrets/[id]/route.ts — Single secret GET with audit log, PATCH update, rate limiting, and no-store caching
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import type { BitcoinAddressType } from '@/lib/btc'
import { getWalletSecretsCollection, recordSecretAudit } from '@/lib/db/secrets-db'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
import type { ChainFamily } from '@/types/wallet'

interface RouteParams {
  params: Promise<{ id: string }>
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))
const isChainFamily = (v: unknown): v is ChainFamily => v === 'evm' || v === 'bitcoin' || v === 'solana' || v === 'tron'
const isBtcAddrType = (v: unknown): v is BitcoinAddressType => v === 'p2wpkh' || v === 'p2tr' || v === 'p2sh-p2wpkh' || v === 'p2pkh'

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
    const doc = await col.findOne(
      { userId: auth.ctx.userId, $or: [{ walletId: cleanId }, { address: cleanId }] },
      { projection: { _id: 0, userId: 0 } }
    )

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
    if (!isRecord(raw)) {
      return NextResponse.json({ error: 'Invalid update payload' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }

    const secret = typeof raw.secret === 'string' ? raw.secret.trim() : ''
    if (!secret) {
      return NextResponse.json({ error: 'Secret is required for update' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }

    const type = raw.type === 'key' || raw.type === 'wif' ? raw.type : 'seed'
    const expectedAddress = typeof raw.expectedAddress === 'string' ? raw.expectedAddress.trim() : ''
    const chainFamily = isChainFamily(raw.chainFamily) ? raw.chainFamily : undefined
    const addressType = isBtcAddrType(raw.addressType) ? raw.addressType : undefined
    const derivationPath = typeof raw.derivationPath === 'string' ? raw.derivationPath.trim() : undefined

    if (expectedAddress) {
      const verifyRes = verifySecretMatchesAddress({ secret, type, expectedAddress, chainFamily, addressType, derivationPath })
      if (!verifyRes.matches) {
        return NextResponse.json({ error: verifyRes.mismatchReason || 'Address derivation mismatch' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
      }
    }

    const col = await getWalletSecretsCollection()
    const nowIso = new Date().toISOString()
    const updateResult = await col.updateOne(
      { walletId: cleanId, userId: auth.ctx.userId },
      { $set: { secret, type, updatedAt: nowIso }, $setOnInsert: { createdAt: nowIso } },
      { upsert: true }
    )

    return NextResponse.json({ success: true, walletId: cleanId, updated: Boolean(updateResult.acknowledged) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Secret update failed' }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}

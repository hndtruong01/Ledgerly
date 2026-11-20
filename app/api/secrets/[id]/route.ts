// app/api/secrets/[id]/route.ts — Single secret reveal (GET), verified update (PATCH), and delete (DELETE)
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import type { BitcoinAddressType } from '@/lib/btc'
import { getWalletSecretsCollection, recordSecretAudit } from '@/lib/db/secrets-db'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
import { nowVietnamIsoString } from '@/lib/time-vn'
import type { ChainFamily } from '@/types/wallet'

export interface SecretRouteContext {
  params: Promise<{ id: string }>
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const parseChainFamily = (v: unknown): ChainFamily =>
  v === 'bitcoin' || v === 'solana' || v === 'tron' ? v : 'evm'

const parseBtcAddressType = (v: unknown): BitcoinAddressType =>
  v === 'p2pkh' || v === 'p2sh-p2wpkh' || v === 'p2tr' ? v : 'p2wpkh'

export async function GET(req: NextRequest, context: SecretRouteContext): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    if (!(await checkSecretRateLimit(auth.ctx.clientIp, 60))) return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
    const cleanId = (await context.params).id.trim()
    if (!cleanId) return NextResponse.json({ error: 'Missing walletId' }, { status: 400 })
    const col = await getWalletSecretsCollection()
    const doc = await col.findOne({ userId: auth.ctx.userId, $or: [{ walletId: cleanId }, { address: cleanId }] })
    if (!doc) return NextResponse.json({ error: 'Secret not found' }, { status: 404 })
    await recordSecretAudit(cleanId, auth.ctx.clientIp)
    return NextResponse.json({ walletId: doc.walletId, type: doc.type, secret: doc.secret, createdAt: doc.createdAt })
  } catch {
    return NextResponse.json({ error: 'Failed to retrieve secret' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, context: SecretRouteContext): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    if (!(await checkSecretRateLimit(auth.ctx.clientIp, 30))) return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
    const cleanId = (await context.params).id.trim()
    const rawBody: unknown = await req.json().catch(() => null)
    if (!cleanId || !isRecord(rawBody) || typeof rawBody.secret !== 'string' || !rawBody.secret.trim()) {
      return NextResponse.json({ error: 'Invalid secret update payload' }, { status: 400 })
    }
    const secret = rawBody.secret.trim()
    const type: 'seed' | 'key' | 'wif' = rawBody.type === 'key' || rawBody.type === 'wif' ? rawBody.type : 'seed'
    const expectedAddress = typeof rawBody.expectedAddress === 'string' ? rawBody.expectedAddress.trim() : ''
    if (expectedAddress) {
      const check = verifySecretMatchesAddress({
        secret, type, expectedAddress, chainFamily: parseChainFamily(rawBody.chainFamily),
        addressType: parseBtcAddressType(rawBody.addressType),
        derivationPath: typeof rawBody.derivationPath === 'string' ? rawBody.derivationPath.trim() : undefined,
      })
      if (!check.matches) return NextResponse.json({ error: check.mismatchReason || 'Secret mismatch' }, { status: 400 })
    }
    const col = await getWalletSecretsCollection()
    const nowIso = nowVietnamIsoString()
    await col.updateOne(
      { walletId: cleanId, userId: auth.ctx.userId },
      { $set: { secret, type, updatedAt: nowIso }, $setOnInsert: { walletId: cleanId, userId: auth.ctx.userId, createdAt: nowIso } },
      { upsert: true },
    )
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to update secret' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest, context: SecretRouteContext): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const cleanId = (await context.params).id.trim()
    if (!cleanId) return NextResponse.json({ error: 'Missing walletId' }, { status: 400 })
    const col = await getWalletSecretsCollection()
    await col.deleteMany({ userId: auth.ctx.userId, $or: [{ walletId: cleanId }, { address: cleanId }] })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to delete secret' }, { status: 500 })
  }
}

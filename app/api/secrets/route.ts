// app/api/secrets/route.ts — POST endpoint for wallet_secrets with login middleware gate, rate limiting, and server-side address re-derivation
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import { getWalletSecretsCollection, type WalletSecretDocument } from '@/lib/db/secrets-db'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
import type { BitcoinAddressType } from '@/lib/btc'
import type { ChainFamily } from '@/types/wallet'

interface SingleSecretPayload {
  walletId: string
  type: 'seed' | 'key' | 'wif'
  secret: string
  expectedAddress?: string
  chainFamily?: ChainFamily
  addressType?: BitcoinAddressType
  derivationPath?: string
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  const isRateOk = await checkSecretRateLimit(auth.ctx.clientIp, 60)
  if (!isRateOk) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const raw: unknown = await req.json()
    if (!raw || typeof raw !== 'object') {
      return NextResponse.json({ error: 'Invalid secret payload' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }

    const payloadObj = raw as Record<string, unknown>
    const items: SingleSecretPayload[] = Array.isArray(payloadObj.items)
      ? (payloadObj.items as SingleSecretPayload[])
      : [payloadObj as unknown as SingleSecretPayload]

    const col = await getWalletSecretsCollection()
    const results: Array<{ walletId: string; verified: boolean; error?: string }> = []

    for (const item of items) {
      const walletId = item.walletId?.trim()
      const secret = item.secret?.trim()
      const type = item.type === 'key' || item.type === 'wif' ? item.type : 'seed'

      if (!walletId || !secret) {
        results.push({ walletId: walletId || 'unknown', verified: false, error: 'Missing walletId or secret' })
        continue
      }

      if (item.expectedAddress) {
        const verifyRes = verifySecretMatchesAddress({
          secret,
          type,
          expectedAddress: item.expectedAddress,
          chainFamily: item.chainFamily,
          addressType: item.addressType,
          derivationPath: item.derivationPath,
        })

        if (!verifyRes.matches) {
          results.push({ walletId, verified: false, error: verifyRes.mismatchReason || 'Address derivation mismatch' })
          continue
        }
      }

      const doc: WalletSecretDocument = {
        walletId,
        userId: auth.ctx.userId,
        type,
        secret,
        createdAt: new Date().toISOString(),
      }

      await col.updateOne({ walletId, userId: auth.ctx.userId }, { $set: doc }, { upsert: true })
      results.push({ walletId, verified: true })
    }

    const anyFailed = results.some((r) => !r.verified)
    const allFailed = results.every((r) => !r.verified)
    const status = allFailed && items.length === 1 ? 400 : 200

    return NextResponse.json(
      {
        success: !allFailed,
        uploadedCount: results.filter((r) => r.verified).length,
        failedCount: results.filter((r) => !r.verified).length,
        results: results.map((r) => ({ walletId: r.walletId, verified: r.verified, error: r.error })),
      },
      { status, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Secret storage failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    { error: 'Method Not Allowed: Bulk listing secrets is strictly prohibited' },
    { status: 405, headers: { 'Cache-Control': 'no-store' } }
  )
}

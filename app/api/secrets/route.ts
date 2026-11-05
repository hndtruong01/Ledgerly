// app/api/secrets/route.ts — POST endpoint for wallet_secrets storing plain-text secret with login gate, rate limit, and address re-derivation check
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import type { BitcoinAddressType } from '@/lib/btc'
import { getWalletSecretsCollection, type WalletSecretDocument } from '@/lib/db/secrets-db'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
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

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))
const isChainFamily = (v: unknown): v is ChainFamily => v === 'evm' || v === 'bitcoin' || v === 'solana' || v === 'tron'
const isBtcAddrType = (v: unknown): v is BitcoinAddressType => v === 'p2wpkh' || v === 'p2tr' || v === 'p2sh-p2wpkh' || v === 'p2pkh'

const parseItem = (raw: unknown): SingleSecretPayload => {
  if (!isRecord(raw)) return { walletId: '', type: 'seed', secret: '' }
  const walletId = typeof raw.walletId === 'string' ? raw.walletId.trim() : ''
  const secret = typeof raw.secret === 'string' ? raw.secret.trim() : ''
  const type = raw.type === 'key' || raw.type === 'wif' ? raw.type : 'seed'
  const expectedAddress = typeof raw.expectedAddress === 'string' && raw.expectedAddress.trim() ? raw.expectedAddress.trim() : undefined
  const chainFamily = isChainFamily(raw.chainFamily) ? raw.chainFamily : undefined
  const addressType = isBtcAddrType(raw.addressType) ? raw.addressType : undefined
  const derivationPath = typeof raw.derivationPath === 'string' && raw.derivationPath.trim() ? raw.derivationPath.trim() : undefined
  return { walletId, type, secret, expectedAddress, chainFamily, addressType, derivationPath }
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
    if (!isRecord(raw)) {
      return NextResponse.json({ error: 'Invalid secret payload' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }

    const rawList: unknown[] = Array.isArray(raw.items) ? raw.items : [raw]
    const items: SingleSecretPayload[] = rawList.map(parseItem)
    const col = await getWalletSecretsCollection()
    const nowIso = new Date().toISOString()
    const results: Array<{ walletId: string; verified: boolean; error?: string }> = []

    for (const item of items) {
      if (!item.walletId || !item.secret) {
        results.push({ walletId: item.walletId || 'unknown', verified: false, error: 'Missing walletId or secret' })
        continue
      }

      if (item.expectedAddress) {
        const verifyRes = verifySecretMatchesAddress({
          secret: item.secret,
          type: item.type,
          expectedAddress: item.expectedAddress,
          chainFamily: item.chainFamily,
          addressType: item.addressType,
          derivationPath: item.derivationPath,
        })
        if (!verifyRes.matches) {
          results.push({ walletId: item.walletId, verified: false, error: verifyRes.mismatchReason || 'Address derivation mismatch' })
          continue
        }
      }

      const doc: WalletSecretDocument = {
        walletId: item.walletId,
        userId: auth.ctx.userId,
        ...(item.chainFamily ? { family: item.chainFamily } : {}),
        ...(item.expectedAddress ? { address: item.expectedAddress } : {}),
        type: item.type,
        secret: item.secret,
        createdAt: nowIso,
        updatedAt: nowIso,
      }

      await col.updateOne({ walletId: item.walletId, userId: auth.ctx.userId }, { $set: doc }, { upsert: true })
      results.push({ walletId: item.walletId, verified: true })
    }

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

// app/api/secrets/bulk/route.ts — Bulk plain-text secret upsert endpoint (max 200 items/request, login gate, rate limit, address re-derivation check)
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import type { BitcoinAddressType } from '@/lib/btc'
import { getWalletSecretsCollection, type WalletSecretDocument } from '@/lib/db/secrets-db'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import type { ChainFamily } from '@/types/wallet'

const MAX_BULK_SECRETS = 200

interface BulkSecretItemInput {
  walletId?: string
  address?: string
  expectedAddress?: string
  chain?: string
  family?: ChainFamily
  chainFamily?: ChainFamily
  addressType?: BitcoinAddressType
  derivationPath?: string
  type: 'seed' | 'key' | 'wif'
  secret: string
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))
const isChainFamily = (v: unknown): v is ChainFamily => v === 'evm' || v === 'bitcoin' || v === 'solana' || v === 'tron'
const isBtcAddrType = (v: unknown): v is BitcoinAddressType => v === 'p2wpkh' || v === 'p2tr' || v === 'p2sh-p2wpkh' || v === 'p2pkh'

const parseBulkItem = (raw: unknown): BulkSecretItemInput => {
  if (!isRecord(raw)) return { type: 'seed', secret: '' }
  return {
    walletId: typeof raw.walletId === 'string' ? raw.walletId : undefined,
    address: typeof raw.address === 'string' ? raw.address : undefined,
    expectedAddress: typeof raw.expectedAddress === 'string' ? raw.expectedAddress : undefined,
    chain: typeof raw.chain === 'string' ? raw.chain : undefined,
    family: isChainFamily(raw.family) ? raw.family : undefined,
    chainFamily: isChainFamily(raw.chainFamily) ? raw.chainFamily : undefined,
    addressType: isBtcAddrType(raw.addressType) ? raw.addressType : undefined,
    derivationPath: typeof raw.derivationPath === 'string' ? raw.derivationPath : undefined,
    type: raw.type === 'key' || raw.type === 'wif' ? raw.type : 'seed',
    secret: typeof raw.secret === 'string' ? raw.secret : '',
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  const isRateOk = await checkSecretRateLimit(auth.ctx.clientIp, 300)
  if (!isRateOk) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const raw: unknown = await req.json()
    if (!raw || typeof raw !== 'object') {
      return NextResponse.json({ error: 'Invalid bulk secrets payload' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }
    const rawItems: unknown[] = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.items) ? raw.items : []
    const items: BulkSecretItemInput[] = rawItems.map(parseBulkItem)

    if (items.length === 0) {
      return NextResponse.json({ error: 'Items array must not be empty' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }
    if (items.length > MAX_BULK_SECRETS) {
      return NextResponse.json(
        { error: `Bulk limit exceeded: maximum ${MAX_BULK_SECRETS} items per request` },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const col = await getWalletSecretsCollection()
    const userId = auth.ctx.userId
    const nowIso = new Date().toISOString()
    let succeededCount = 0
    const failures: Array<{ index: number; walletId?: string; address?: string; error: string }> = []

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]
      const secret = item.secret.trim()
      const addr = (item.address ?? item.expectedAddress ?? '').trim()
      const walletId = (item.walletId ?? addr).trim()
      const type = item.type
      const family: ChainFamily = item.family ?? item.chainFamily ?? inferChainFamily({ chain: item.chain ?? 'ethereum', address: addr })

      if (!walletId || !secret || !addr) {
        failures.push({ index: i, walletId, address: addr, error: 'Missing walletId, address, or secret' })
        continue
      }

      const verifyRes = verifySecretMatchesAddress({
        secret,
        type,
        expectedAddress: addr,
        chainFamily: family,
        addressType: item.addressType,
        derivationPath: item.derivationPath,
      })

      if (!verifyRes.matches) {
        failures.push({ index: i, walletId, address: addr, error: verifyRes.mismatchReason || 'Address derivation mismatch' })
        continue
      }

      try {
        const doc: WalletSecretDocument = {
          walletId,
          userId,
          family,
          address: addr,
          type,
          secret,
          createdAt: nowIso,
          updatedAt: nowIso,
        }
        await col.updateOne({ userId, family, address: addr }, { $set: doc }, { upsert: true })
        succeededCount += 1
      } catch (err: unknown) {
        failures.push({ index: i, walletId, address: addr, error: err instanceof Error ? err.message : 'Secret upsert failed' })
      }
    }

    return NextResponse.json(
      { ok: failures.length === 0, total: items.length, succeededCount, failedCount: failures.length, failures },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Bulk secret storage failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

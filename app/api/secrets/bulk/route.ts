// app/api/secrets/bulk/route.ts — Bulk secret upsert endpoint (max 200 items/request, same auth, upsert by address & family, partial failure report)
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
    const items: BulkSecretItemInput[] = Array.isArray((raw as { items?: unknown[] }).items)
      ? ((raw as { items: BulkSecretItemInput[] }).items)
      : Array.isArray(raw) ? (raw as BulkSecretItemInput[]) : []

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
      const secret = item?.secret?.trim()
      const addr = (item?.address ?? item?.expectedAddress ?? '').trim()
      const walletId = (item?.walletId ?? addr)?.trim()
      const type = item?.type === 'key' || item?.type === 'wif' ? item.type : 'seed'
      const family: ChainFamily = item?.family ?? item?.chainFamily ?? inferChainFamily({ chain: item?.chain ?? 'ethereum', address: addr })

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
      {
        ok: failures.length === 0,
        total: items.length,
        succeededCount,
        failedCount: failures.length,
        failures,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Bulk secret storage failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

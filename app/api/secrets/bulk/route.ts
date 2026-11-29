// app/api/secrets/bulk/route.ts — Bulk secret upload (up to 500 items) with address re-derivation check
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import type { BitcoinAddressType } from '@/lib/btc'
import { getWalletSecretsCollection } from '@/lib/db/secrets-db'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
import { nowVietnamIsoString } from '@/lib/time-vn'
import { inferSeedWordCountFromSecret, parseOptionalVanitySeedWordCount } from '@/lib/vanity-seed-words'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import type { ChainFamily } from '@/types/wallet'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const parseBtcAddressType = (v: unknown): BitcoinAddressType =>
  v === 'p2pkh' || v === 'p2sh-p2wpkh' || v === 'p2tr' ? v : 'p2wpkh'

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    if (!(await checkSecretRateLimit(auth.ctx.clientIp, 120))) {
      return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
    }

    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody) || !Array.isArray(rawBody.items)) {
      return NextResponse.json({ error: 'items array is required' }, { status: 400 })
    }
    if (rawBody.items.length === 0 || rawBody.items.length > 500) {
      return NextResponse.json({ error: 'Bulk secret items must be between 1 and 500' }, { status: 400 })
    }

    const col = await getWalletSecretsCollection()
    const nowIso = nowVietnamIsoString()
    const ops = []
    const failures: Array<{ address?: string; error: string }> = []
    let succeededCount = 0

    for (const raw of rawBody.items) {
      if (!isRecord(raw)) {
        failures.push({ error: 'Malformed secret item' })
        continue
      }
      const walletId = typeof raw.walletId === 'string' ? raw.walletId.trim() : ''
      const secret = typeof raw.secret === 'string' ? raw.secret.trim() : ''
      const address = typeof raw.address === 'string' ? raw.address.trim() : typeof raw.expectedAddress === 'string' ? raw.expectedAddress.trim() : ''
      const type: 'seed' | 'key' | 'wif' = raw.type === 'key' || raw.type === 'wif' ? raw.type : 'seed'
      const rawFam = typeof raw.family === 'string' ? raw.family : typeof raw.chainFamily === 'string' ? raw.chainFamily : undefined
      const chainFamily: ChainFamily = rawFam === 'bitcoin' || rawFam === 'solana' || rawFam === 'tron' ? rawFam : inferChainFamily({ address })
      const addressType = parseBtcAddressType(raw.addressType)
      const derivationPath = typeof raw.derivationPath === 'string' ? raw.derivationPath.trim() : undefined

      if (!walletId || !secret) {
        failures.push({ ...(address ? { address } : {}), error: 'Missing walletId or secret' })
        continue
      }

      if (address) {
        const verified = verifySecretMatchesAddress({
          secret, type, expectedAddress: address, chainFamily, addressType, derivationPath,
        })
        if (!verified.matches) {
          failures.push({ address, error: verified.mismatchReason || 'Secret does not match address' })
          continue
        }
      }

      const wordCount = type === 'seed' ? (parseOptionalVanitySeedWordCount(raw.wordCount) ?? inferSeedWordCountFromSecret(secret)) : undefined
      ops.push({
        updateOne: {
          filter: { walletId, userId: auth.ctx.userId },
          update: {
            $set: {
              type, secret, family: chainFamily, ...(wordCount ? { wordCount } : {}),
              ...(address ? { address } : {}), updatedAt: nowIso,
            },
            $setOnInsert: { walletId, userId: auth.ctx.userId, createdAt: nowIso },
          },
          upsert: true,
        },
      })
      succeededCount += 1
    }

    if (ops.length > 0) {
      await col.bulkWrite(ops, { ordered: false })
    }

    return NextResponse.json({ ok: failures.length === 0, succeededCount, failedCount: failures.length, failures })
  } catch {
    return NextResponse.json({ error: 'Bulk secret save failed' }, { status: 500 })
  }
}

// app/api/secrets/route.ts — Single or batch secret upload with address re-derivation verification
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import type { BitcoinAddressType } from '@/lib/btc'
import { getWalletSecretsCollection } from '@/lib/db/secrets-db'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
import { nowVietnamIsoString } from '@/lib/time-vn'
import { inferSeedWordCountFromSecret, parseOptionalVanitySeedWordCount } from '@/lib/vanity-seed-words'
import type { ChainFamily } from '@/types/wallet'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const parseChainFamily = (v: unknown): ChainFamily =>
  v === 'bitcoin' || v === 'solana' || v === 'tron' ? v : 'evm'

const parseBtcAddressType = (v: unknown): BitcoinAddressType =>
  v === 'p2pkh' || v === 'p2sh-p2wpkh' || v === 'p2tr' ? v : 'p2wpkh'

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    if (!(await checkSecretRateLimit(auth.ctx.clientIp, 60))) {
      return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
    }

    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const rawItems: unknown[] = Array.isArray(rawBody.items) ? rawBody.items : [rawBody]
    if (rawItems.length === 0 || rawItems.length > 200) {
      return NextResponse.json({ error: 'Batch size must be between 1 and 200' }, { status: 400 })
    }

    const col = await getWalletSecretsCollection()
    const nowIso = nowVietnamIsoString()
    const results: Array<{ walletId: string; verified: boolean; error?: string }> = []
    let uploadedCount = 0
    let failedCount = 0

    for (const raw of rawItems) {
      if (!isRecord(raw)) {
        failedCount += 1
        results.push({ walletId: 'unknown', verified: false, error: 'Malformed item' })
        continue
      }
      const walletId = typeof raw.walletId === 'string' ? raw.walletId.trim() : ''
      const secret = typeof raw.secret === 'string' ? raw.secret.trim() : ''
      const type: 'seed' | 'key' | 'wif' = raw.type === 'key' || raw.type === 'wif' ? raw.type : 'seed'
      const expectedAddress = typeof raw.expectedAddress === 'string' ? raw.expectedAddress.trim() : ''
      const chainFamily = parseChainFamily(raw.chainFamily ?? raw.family)
      const addressType = parseBtcAddressType(raw.addressType)
      const derivationPath = typeof raw.derivationPath === 'string' ? raw.derivationPath.trim() : undefined

      if (!walletId || !secret) {
        failedCount += 1
        results.push({ walletId: walletId || 'unknown', verified: false, error: 'Missing walletId or secret' })
        continue
      }

      if (expectedAddress) {
        const check = verifySecretMatchesAddress({
          secret, type, expectedAddress, chainFamily, addressType, derivationPath,
        })
        if (!check.matches) {
          failedCount += 1
          results.push({ walletId, verified: false, error: check.mismatchReason || 'Address verification failed' })
          continue
        }
      }

      const wordCount = type === 'seed' ? (parseOptionalVanitySeedWordCount(raw.wordCount) ?? inferSeedWordCountFromSecret(secret)) : undefined
      await col.updateOne(
        { walletId, userId: auth.ctx.userId },
        {
          $set: {
            type, secret, family: chainFamily, ...(wordCount ? { wordCount } : {}),
            ...(expectedAddress ? { address: expectedAddress } : {}), updatedAt: nowIso,
          },
          $setOnInsert: { walletId, userId: auth.ctx.userId, createdAt: nowIso },
        },
        { upsert: true },
      )
      uploadedCount += 1
      results.push({ walletId, verified: true })
    }

    return NextResponse.json({ success: failedCount === 0, uploadedCount, failedCount, results })
  } catch {
    return NextResponse.json({ error: 'Failed to store secret' }, { status: 500 })
  }
}

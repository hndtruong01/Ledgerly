// app/api/vanity/matches/route.ts — Direct MongoDB persistence for discovered vanity matches (address + privateKey) and automatic wallet_addresses + wallet_secrets upsert
import { NextRequest, NextResponse } from 'next/server'
import { getVanityMatchesCollection, getWalletAddressesCollection } from '@/lib/db/mongo'
import { getWalletSecretsCollection } from '@/lib/db/secrets-db'
import { enforceMatchCap, MAX_VANITY_MATCHES_PER_USER, resolveVanityUserId, sanitizeVanityMatch } from '@/lib/vanity-db'
import { getAllEvmChainSlugs } from '@/lib/wallet-family-migration'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const col = await getVanityMatchesCollection()
    const docs = await col
      .find({ $or: [{ userId }, { userId: 'global' }] }, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .limit(MAX_VANITY_MATCHES_PER_USER)
      .toArray()
    return NextResponse.json({
      matches: docs.map((d) => ({
        id: d.id,
        address: d.address,
        privateKey: d.privateKey,
        matchedPattern: d.matchedPattern,
        ...(d.matchedLabel ? { matchedLabel: d.matchedLabel } : {}),
        highlightRanges: d.highlightRanges,
        attempts: d.attempts,
        elapsedMs: d.elapsedMs,
        createdAt: d.createdAt,
        syncStatus: 'Saved' as const,
      })),
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load vanity matches' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    const userId = resolveVanityUserId(req)
    const bodyObj = rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {}
    const rawItems: unknown[] = Array.isArray(bodyObj.items) ? bodyObj.items : [rawBody]

    const validDocs = rawItems
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, MAX_VANITY_MATCHES_PER_USER)
      .map((item) => sanitizeVanityMatch(item, userId))
      .filter((doc): doc is NonNullable<typeof doc> => doc !== null)

    if (validDocs.length === 0) {
      return NextResponse.json({ error: 'Invalid vanity match payload' }, { status: 400 })
    }

    const [matchesCol, addrCol, secretsCol] = await Promise.all([
      getVanityMatchesCollection(),
      getWalletAddressesCollection(),
      getWalletSecretsCollection(),
    ])
    const evmChains = getAllEvmChainSlugs()
    const nowIso = new Date().toISOString()

    await Promise.all(
      validDocs.map(async (doc) => {
        const label = doc.matchedLabel ? `V-${doc.matchedLabel}-${doc.address.slice(2, 6)}` : `V-${doc.matchedPattern}-${doc.address.slice(2, 6)}`
        const walletUserId = userId === 'global' ? 'site-owner' : userId
        await Promise.all([
          matchesCol.updateOne({ userId, address: doc.address }, { $set: doc }, { upsert: true }),
          addrCol.updateOne(
            { userId: walletUserId, family: 'evm', address: doc.address },
            {
              $set: {
                userId: walletUserId,
                family: 'evm',
                chainFamily: 'evm',
                label,
                chain: 'ethereum',
                chains: evmChains,
                address: doc.address,
                addressLower: doc.address.toLowerCase(),
                type: 'key',
                tracked: false,
                tags: ['vanity', doc.matchedLabel || doc.matchedPattern].slice(0, 5),
                updatedAt: nowIso,
              },
              $setOnInsert: { id: doc.id, createdAt: doc.createdAt || nowIso },
            },
            { upsert: true }
          ),
          secretsCol.updateOne(
            { userId: walletUserId, family: 'evm', address: doc.address },
            {
              $set: {
                walletId: doc.id,
                userId: walletUserId,
                family: 'evm',
                address: doc.address,
                type: 'key',
                secret: doc.privateKey,
                createdAt: doc.createdAt || nowIso,
                updatedAt: nowIso,
              },
            },
            { upsert: true }
          ),
        ])
      })
    )
    await enforceMatchCap(userId)

    return NextResponse.json({ ok: true, savedCount: validDocs.length, match: validDocs[0] }, { status: 201 })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save vanity match' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = resolveVanityUserId(req)
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')?.trim()
    const clearAll = searchParams.get('all') === '1' || !id
    const col = await getVanityMatchesCollection()
    if (clearAll) {
      await col.deleteMany({ $or: [{ userId }, { userId: 'global' }] })
      return NextResponse.json({ success: true })
    }
    await col.deleteOne({ $or: [{ userId }, { userId: 'global' }], id })
    return NextResponse.json({ success: true, id })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to delete vanity match' }, { status: 500 })
  }
}

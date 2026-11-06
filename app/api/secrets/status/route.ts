// app/api/secrets/status/route.ts — Authenticated GET endpoint returning only { walletId, present } per wallet for the user, never secret values
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import { getWalletAddressesCollection } from '@/lib/db/mongo'
import { getWalletSecretsCollection } from '@/lib/db/secrets-db'

export interface WalletSecretStatusDto {
  walletId: string
  present: boolean
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  const isRateOk = await checkSecretRateLimit(auth.ctx.clientIp, 60)
  if (!isRateOk) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const userId = auth.ctx.userId
    const [secretsCol, addressesCol] = await Promise.all([
      getWalletSecretsCollection(),
      getWalletAddressesCollection(),
    ])

    const [secretDocs, addressDocs] = await Promise.all([
      secretsCol
        .find({ userId }, { projection: { _id: 0, walletId: 1, address: 1 } })
        .toArray(),
      addressesCol
        .find(
          { $or: [{ userId }, { userId: { $exists: false } }] },
          { projection: { _id: 0, id: 1, address: 1 } }
        )
        .toArray(),
    ])

    const presentWalletIds = new Set<string>()
    const presentAddressesLower = new Set<string>()

    for (const sDoc of secretDocs) {
      const wId = typeof sDoc.walletId === 'string' ? sDoc.walletId.trim() : ''
      const addr = typeof sDoc.address === 'string' ? sDoc.address.trim() : ''
      if (wId) {
        presentWalletIds.add(wId)
        presentAddressesLower.add(wId.toLowerCase())
      }
      if (addr) {
        presentAddressesLower.add(addr.toLowerCase())
      }
    }

    const items: WalletSecretStatusDto[] = []
    const emittedIds = new Set<string>()

    for (const aDoc of addressDocs) {
      const walletId = typeof aDoc.id === 'string' ? aDoc.id.trim() : ''
      const address = typeof aDoc.address === 'string' ? aDoc.address.trim() : ''
      if (!walletId) continue

      const isPresent =
        presentWalletIds.has(walletId) ||
        presentAddressesLower.has(walletId.toLowerCase()) ||
        (Boolean(address) && presentAddressesLower.has(address.toLowerCase()))

      if (!emittedIds.has(walletId)) {
        emittedIds.add(walletId)
        items.push({ walletId, present: isPresent })
      }
      if (address && !emittedIds.has(address)) {
        emittedIds.add(address)
        items.push({ walletId: address, present: isPresent })
      }
    }

    for (const sDoc of secretDocs) {
      const wId = typeof sDoc.walletId === 'string' ? sDoc.walletId.trim() : ''
      const addr = typeof sDoc.address === 'string' ? sDoc.address.trim() : ''
      if (wId && !emittedIds.has(wId)) {
        emittedIds.add(wId)
        items.push({ walletId: wId, present: true })
      }
      if (addr && !emittedIds.has(addr)) {
        emittedIds.add(addr)
        items.push({ walletId: addr, present: true })
      }
    }

    return NextResponse.json({ items }, { status: 200, headers: { 'Cache-Control': 'no-store' } })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to query secret status' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

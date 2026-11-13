// app/api/secrets/status/route.ts — Secret presence status check returning only { walletId, present } without exposing secret values
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getWalletAddressesCollection } from '@/lib/db/mongo'
import { getWalletSecretsCollection } from '@/lib/db/secrets-db'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response

    const [secretsCol, addrCol] = await Promise.all([
      getWalletSecretsCollection(),
      getWalletAddressesCollection(),
    ])

    const [secretDocs, addrDocs] = await Promise.all([
      secretsCol.find({ userId: auth.ctx.userId }, { projection: { _id: 0, walletId: 1, address: 1 } }).toArray(),
      addrCol.find({}, { projection: { _id: 0, id: 1, address: 1 } }).toArray(),
    ])

    const items: Array<{ walletId: string; present: boolean }> = []
    const seen = new Set<string>()
    for (const doc of secretDocs) {
      if (doc.walletId && !seen.has(doc.walletId)) {
        seen.add(doc.walletId)
        items.push({ walletId: doc.walletId, present: true })
      }
      if (doc.address && !seen.has(doc.address)) {
        seen.add(doc.address)
        items.push({ walletId: doc.address, present: true })
      }
    }
    for (const addr of addrDocs) {
      if (!seen.has(addr.id) && seen.has(addr.address)) {
        seen.add(addr.id)
        items.push({ walletId: addr.id, present: true })
      }
    }

    return NextResponse.json({ items })
  } catch {
    return NextResponse.json({ items: [] })
  }
}

// app/api/portfolio/snapshots/route.ts — Daily portfolio valuation snapshot persistence and 30-day history endpoint
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getPortfolioSnapshotsCollection } from '@/lib/db/mongo'
import { toVietnamDateKey, toVietnamIsoString } from '@/lib/time-vn'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const col = await getPortfolioSnapshotsCollection()
    const docs = await col
      .find({ userId: auth.ctx.userId }, { projection: { _id: 0 } })
      .sort({ dateKey: 1 })
      .limit(90)
      .toArray()
    const snapshots = docs.map((d) => ({
      day: d.dateKey,
      totalUsd: d.totalUsd,
    }))
    return NextResponse.json({ ok: true, snapshots })
  } catch {
    return NextResponse.json({ ok: true, snapshots: [] })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => null)
    const totalUsd =
      isRecord(rawBody) && typeof rawBody.totalUsd === 'number' && Number.isFinite(rawBody.totalUsd)
        ? Math.max(0, rawBody.totalUsd)
        : 0

    const col = await getPortfolioSnapshotsCollection()
    const now = new Date()
    const dateKey = toVietnamDateKey(now)
    await col.updateOne(
      { userId: auth.ctx.userId, dateKey },
      {
        $set: {
          userId: auth.ctx.userId,
          dateKey,
          totalUsd,
          byChain: {},
          byCoin: {},
          stale: false,
          updatedAt: toVietnamIsoString(now),
        },
      },
      { upsert: true },
    )

    const docs = await col
      .find({ userId: auth.ctx.userId }, { projection: { _id: 0 } })
      .sort({ dateKey: 1 })
      .limit(90)
      .toArray()
    const snapshots = docs.map((d) => ({
      day: d.dateKey,
      totalUsd: d.totalUsd,
    }))
    return NextResponse.json({ ok: true, snapshots })
  } catch {
    return NextResponse.json({ ok: true, snapshots: [] })
  }
}

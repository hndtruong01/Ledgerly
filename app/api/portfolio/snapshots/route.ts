// app/api/portfolio/snapshots/route.ts — Daily USD portfolio snapshot persistence in MongoDB (one point per day YYYY-MM-DD)
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getMongoDb } from '@/lib/db/mongo'

export interface PortfolioDailySnapshotDoc {
  userId: string
  day: string // YYYY-MM-DD
  totalUsd: number
  updatedAt: string
}

const COLLECTION_NAME = 'portfolio_daily_snapshots'
let indexesReady = false

const ensureSnapshotIndexes = async (): Promise<void> => {
  if (indexesReady) return
  try {
    const db = await getMongoDb()
    await db.collection<PortfolioDailySnapshotDoc>(COLLECTION_NAME).createIndex(
      { userId: 1, day: 1 },
      { unique: true, name: 'idx_portfolio_snapshots_user_day_unique' }
    )
    indexesReady = true
  } catch {}
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response
  try {
    await ensureSnapshotIndexes()
    const db = await getMongoDb()
    const docs = await db
      .collection<PortfolioDailySnapshotDoc>(COLLECTION_NAME)
      .find({ userId: auth.ctx.userId }, { projection: { _id: 0 } })
      .sort({ day: 1 })
      .limit(90)
      .toArray()
    return NextResponse.json({ snapshots: docs }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load portfolio snapshots' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response
  try {
    const body = (await req.json()) as { totalUsd?: number; day?: string }
    const totalUsd = Number(body.totalUsd)
    if (!Number.isFinite(totalUsd) || totalUsd < 0) {
      return NextResponse.json({ error: 'Invalid totalUsd value' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }
    const day = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day)
      ? body.day
      : new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()

    await ensureSnapshotIndexes()
    const db = await getMongoDb()
    const col = db.collection<PortfolioDailySnapshotDoc>(COLLECTION_NAME)
    await col.updateOne(
      { userId: auth.ctx.userId, day },
      { $set: { userId: auth.ctx.userId, day, totalUsd: Number(totalUsd.toFixed(2)), updatedAt: nowIso } },
      { upsert: true }
    )

    const docs = await col
      .find({ userId: auth.ctx.userId }, { projection: { _id: 0 } })
      .sort({ day: 1 })
      .limit(90)
      .toArray()

    return NextResponse.json({ ok: true, snapshots: docs }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save portfolio snapshot' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

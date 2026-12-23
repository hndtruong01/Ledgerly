// app/api/wordlist/progress/route.ts — MongoDB fallback store for Wordlist Sequential & Permuted shard checkpoints (never stores secrets)
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getMongoDb } from '@/lib/db/mongo'
import { resolveVanityUserId } from '@/lib/vanity-db'
import { nowVietnamIsoString, toVietnamDateKey, toVietnamIsoString } from '@/lib/time-vn'
import type { DeterministicMode, SequentialWordCount, ShardCheckpoint, WordlistStreamPhase } from '@/lib/wordlist-sequential'

interface WordlistProgressDoc extends ShardCheckpoint {
  userId: string
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const sanitizeDigits = (v: unknown, fallback = '0'): string => {
  const s = typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(Math.max(0, Math.floor(v))) : ''
  return /^\d+$/.test(s) ? s.slice(0, 96) : fallback
}

const sanitizeShardDoc = (raw: Record<string, unknown>, userId: string): WordlistProgressDoc | null => {
  const shardId = typeof raw.shardId === 'string' ? raw.shardId.trim().slice(0, 120) : ''
  if (!shardId) return null
  const mode: DeterministicMode = raw.mode === 'sequential' ? 'sequential' : 'permuted'
  const wordCount: SequentialWordCount = raw.wordCount === 24 ? 24 : 12
  const dateKey = typeof raw.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateKey.trim())
    ? raw.dateKey.trim()
    : toVietnamDateKey()
  const daySlot = Math.max(0, Math.min(364, Math.floor(Number(raw.daySlot) || 0)))
  const workerCount = Math.max(1, Math.min(64, Math.floor(Number(raw.workerCount) || 1)))
  const workerId = Math.max(0, Math.min(workerCount - 1, Math.floor(Number(raw.workerId) || 0)))
  const phase: WordlistStreamPhase = raw.phase === 'weak' ? 'weak' : 'main'
  const attempts = Math.max(0, Math.floor(Number(raw.attempts) || 0))
  const updatedAt = typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))
    ? toVietnamIsoString(raw.updatedAt)
    : nowVietnamIsoString()
  return {
    userId,
    shardId,
    dateKey,
    daySlot,
    workerId,
    workerCount,
    mode,
    wordCount,
    rangeStart: sanitizeDigits(raw.rangeStart, '0'),
    rangeEnd: sanitizeDigits(raw.rangeEnd, '1'),
    rangeTotal: sanitizeDigits(raw.rangeTotal, '1'),
    visitIndex: sanitizeDigits(raw.visitIndex, '0'),
    cursor: sanitizeDigits(raw.cursor, '0'),
    total: sanitizeDigits(raw.total, '1'),
    attempts,
    phase,
    updatedAt,
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const userId = resolveVanityUserId(req)
    const modeParam = req.nextUrl.searchParams.get('mode')?.trim()
    const wordParam = req.nextUrl.searchParams.get('wordCount')?.trim()
    const dateKey = req.nextUrl.searchParams.get('dateKey')?.trim()
    const filter: Record<string, unknown> = { userId }
    if (modeParam === 'sequential' || modeParam === 'permuted') filter.mode = modeParam
    if (wordParam === '12' || wordParam === '24') filter.wordCount = Number(wordParam)
    if (dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) filter.dateKey = dateKey
    const db = await getMongoDb()
    const col = db.collection<WordlistProgressDoc>('wordlist_progress')
    const docs = await col.find(filter).sort({ updatedAt: -1 }).limit(100).toArray()
    return NextResponse.json({ ok: true, shards: docs })
  } catch {
    return NextResponse.json({ ok: false, shards: [] })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const userId = resolveVanityUserId(req)
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ ok: false, error: 'Invalid progress payload' }, { status: 400 })
    }
    const rawList: unknown[] = Array.isArray(rawBody.shards) ? rawBody.shards : [rawBody]
    const db = await getMongoDb()
    const col = db.collection<WordlistProgressDoc>('wordlist_progress')
    let saved = 0
    for (const item of rawList) {
      if (!isRecord(item)) continue
      const doc = sanitizeShardDoc(item, userId)
      if (!doc) continue
      await col.updateOne({ userId, shardId: doc.shardId }, { $set: doc }, { upsert: true })
      saved += 1
    }
    return NextResponse.json({ ok: true, saved })
  } catch {
    return NextResponse.json({ ok: false, error: 'Failed to store wordlist progress' }, { status: 500 })
  }
}

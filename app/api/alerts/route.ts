// app/api/alerts/route.ts — Tracked wallet alert rules CRUD and manual evaluation endpoint
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import {
  getAlertHistoryCollection,
  getAlertRulesCollection,
  MAX_ALERT_RULES,
  runCronAlertChecks,
  type WalletAlertRuleDocument,
} from '@/lib/db/alerts-db'
import { nowVietnamIsoString } from '@/lib/time-vn'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const [rulesCol, histCol] = await Promise.all([
      getAlertRulesCollection(),
      getAlertHistoryCollection(),
    ])
    const [rules, history] = await Promise.all([
      rulesCol.find({ userId: auth.ctx.userId }, { projection: { _id: 0 } }).limit(MAX_ALERT_RULES).toArray(),
      histCol.find({ userId: auth.ctx.userId }, { projection: { _id: 0 } }).sort({ triggeredAt: -1 }).limit(100).toArray(),
    ])
    return NextResponse.json({ rules, history })
  } catch {
    return NextResponse.json({ rules: [], history: [] })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ error: 'Invalid alert request' }, { status: 400 })
    }

    if (rawBody.action === 'run_now') {
      const result = await runCronAlertChecks(auth.ctx.userId)
      return NextResponse.json({ ok: true, ...result })
    }

    const address = typeof rawBody.address === 'string' ? rawBody.address.trim() : ''
    const chain = typeof rawBody.chain === 'string' && rawBody.chain.trim() ? rawBody.chain.trim().toLowerCase() : 'ethereum'
    if (!address) {
      return NextResponse.json({ error: 'Address is required' }, { status: 400 })
    }

    const rulesCol = await getAlertRulesCollection()
    const addressLower = address.toLowerCase()
    const nowIso = nowVietnamIsoString()
    const doc: WalletAlertRuleDocument = {
      id: typeof rawBody.id === 'string' && rawBody.id.trim() ? rawBody.id.trim() : `alr-${addressLower.slice(0, 10)}-${chain}`,
      userId: auth.ctx.userId,
      walletId: typeof rawBody.walletId === 'string' && rawBody.walletId.trim() ? rawBody.walletId.trim() : addressLower,
      address,
      addressLower,
      chain,
      label: typeof rawBody.label === 'string' ? rawBody.label.trim().slice(0, 100) : address,
      enabled: typeof rawBody.enabled === 'boolean' ? rawBody.enabled : true,
      mode: rawBody.mode === 'threshold' ? 'threshold' : 'any_increase',
      thresholdAmount: typeof rawBody.thresholdAmount === 'number' && Number.isFinite(rawBody.thresholdAmount) ? Math.max(0, rawBody.thresholdAmount) : 0,
      lastBalanceFormatted: typeof rawBody.lastBalanceFormatted === 'string' ? rawBody.lastBalanceFormatted : null,
      lastCheckedAt: null,
      updatedAt: nowIso,
    }

    await rulesCol.updateOne(
      { userId: auth.ctx.userId, addressLower, chain },
      { $set: doc },
      { upsert: true },
    )
    return NextResponse.json({ ok: true, rule: doc })
  } catch {
    return NextResponse.json({ error: 'Alert operation failed' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const id = req.nextUrl.searchParams.get('id')?.trim()
    if (!id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 })
    }
    const rulesCol = await getAlertRulesCollection()
    await rulesCol.deleteOne({ userId: auth.ctx.userId, id })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to delete alert rule' }, { status: 500 })
  }
}

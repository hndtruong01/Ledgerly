// app/api/alerts/route.ts — Authenticated CRUD for tracked wallet alert rules (max 50) and deduplicated alert history
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import {
  getAlertHistoryCollection,
  getAlertRulesCollection,
  MAX_ALERT_RULES,
  runCronAlertChecks,
  type AlertRuleMode,
} from '@/lib/db/alerts-db'

export async function GET(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response
  try {
    const [rulesCol, histCol] = await Promise.all([getAlertRulesCollection(), getAlertHistoryCollection()])
    const [rules, history] = await Promise.all([
      rulesCol.find({ userId: auth.ctx.userId }).sort({ updatedAt: -1 }).limit(MAX_ALERT_RULES).toArray(),
      histCol.find({ userId: auth.ctx.userId }).sort({ triggeredAt: -1 }).limit(100).toArray(),
    ])
    return NextResponse.json({
      rules: rules.map(({ _id: _r, ...rest }) => rest),
      history: history.map(({ _id: _h, ...rest }) => rest),
      cap: MAX_ALERT_RULES,
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load alerts' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response
  try {
    const body = (await req.json()) as {
      action?: 'run_now' | 'upsert_rule'; walletId?: string; address?: string; chain?: string
      label?: string; enabled?: boolean; mode?: AlertRuleMode; thresholdAmount?: number; lastBalanceFormatted?: string | null
    }
    if (body.action === 'run_now') {
      return NextResponse.json(await runCronAlertChecks(auth.ctx.userId))
    }
    const address = (body.address ?? '').trim()
    const chain = (body.chain ?? 'ethereum').trim().toLowerCase()
    if (!address) return NextResponse.json({ error: 'Address is required' }, { status: 400 })

    const rulesCol = await getAlertRulesCollection()
    const addressLower = address.toLowerCase()
    const existing = await rulesCol.findOne({ userId: auth.ctx.userId, addressLower, chain })
    if (!existing && (await rulesCol.countDocuments({ userId: auth.ctx.userId })) >= MAX_ALERT_RULES) {
      return NextResponse.json({ error: `Maximum ${MAX_ALERT_RULES} tracked wallet alert rules reached` }, { status: 400 })
    }

    const nowIso = new Date().toISOString()
    const mode: AlertRuleMode = body.mode === 'threshold' ? 'threshold' : 'any_increase'
    const thresholdAmount = typeof body.thresholdAmount === 'number' && body.thresholdAmount >= 0 ? body.thresholdAmount : 0
    const ruleId = existing?.id ?? `alr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

    await rulesCol.updateOne(
      { userId: auth.ctx.userId, addressLower, chain },
      {
        $set: {
          id: ruleId, userId: auth.ctx.userId, walletId: (body.walletId ?? existing?.walletId ?? ruleId).trim(),
          address, addressLower, chain, label: (body.label ?? existing?.label ?? address.slice(0, 10)).trim(),
          enabled: body.enabled ?? true, mode, thresholdAmount,
          lastBalanceFormatted: body.lastBalanceFormatted ?? existing?.lastBalanceFormatted ?? null,
          lastCheckedAt: existing?.lastCheckedAt ?? null, updatedAt: nowIso,
        },
      },
      { upsert: true }
    )
    return NextResponse.json({ ok: true, id: ruleId })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save alert rule' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response
  try {
    const id = req.nextUrl.searchParams.get('id')?.trim()
    if (!id) return NextResponse.json({ error: 'Missing rule id' }, { status: 400 })
    const rulesCol = await getAlertRulesCollection()
    await rulesCol.deleteOne({ userId: auth.ctx.userId, id })
    return NextResponse.json({ ok: true })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to delete alert rule' }, { status: 500 })
  }
}

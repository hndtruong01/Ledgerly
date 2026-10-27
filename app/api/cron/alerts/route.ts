// app/api/cron/alerts/route.ts — Manual rate-limited alert evaluation and digest endpoint (no unattended cron schedule)
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { MAX_CRON_CHECKS_PER_RUN, runCronAlertChecks } from '@/lib/db/alerts-db'
import { generateAndSendWeeklyDigest } from '@/lib/db/alerts-digest'

const MANUAL_COOLDOWN_MS = 10_000
const lastManualRunByUser = new Map<string, number>()

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  const userKey = auth.ctx.userId || 'default'
  const now = Date.now()
  const prev = lastManualRunByUser.get(userKey) ?? 0
  if (now - prev < MANUAL_COOLDOWN_MS) {
    return NextResponse.json(
      { error: 'Manual check rate limit exceeded. Wait 10 seconds before re-running.' },
      { status: 429 },
    )
  }
  lastManualRunByUser.set(userKey, now)

  const { searchParams } = new URL(req.url)
  const isWeekly = searchParams.get('type') === 'weekly'

  try {
    if (isWeekly) {
      const digest = await generateAndSendWeeklyDigest(auth.ctx.userId)
      return NextResponse.json({
        ok: true,
        mode: 'manual',
        type: 'weekly_digest',
        ...digest,
        ranAt: new Date().toISOString(),
      })
    }

    const summary = await runCronAlertChecks(auth.ctx.userId)
    return NextResponse.json({
      ok: true,
      mode: 'manual',
      type: 'alert_check',
      cap: MAX_CRON_CHECKS_PER_RUN,
      ...summary,
      ranAt: new Date().toISOString(),
    })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Manual alert check failed' },
      { status: 500 },
    )
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  return POST(req)
}

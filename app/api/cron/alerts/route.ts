// app/api/cron/alerts/route.ts — Vercel Cron route (every 15 minutes) checking alert rules and generating weekly digests
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { MAX_CRON_CHECKS_PER_RUN, runCronAlertChecks } from '@/lib/db/alerts-db'
import { generateAndSendWeeklyDigest } from '@/lib/db/alerts-digest'

const isAuthorizedCronRequest = async (req: NextRequest): Promise<{ ok: boolean; userId?: string; response?: NextResponse }> => {
  const cronSecret = process.env.CRON_SECRET?.trim()
  const authHeader = req.headers.get('authorization')?.trim()
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return { ok: true }
  }
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return { ok: false, response: auth.response }
  return { ok: true, userId: auth.ctx.userId }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const gate = await isAuthorizedCronRequest(req)
  if (!gate.ok) return gate.response!

  const { searchParams } = new URL(req.url)
  const isWeekly = searchParams.get('type') === 'weekly'

  try {
    if (isWeekly) {
      const digest = await generateAndSendWeeklyDigest(gate.userId)
      return NextResponse.json({ ok: true, type: 'weekly', ...digest, ranAt: new Date().toISOString() })
    }

    const summary = await runCronAlertChecks(gate.userId)
    return NextResponse.json({
      ok: true,
      type: '15m_check',
      cap: MAX_CRON_CHECKS_PER_RUN,
      ...summary,
      ranAt: new Date().toISOString(),
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Cron alert check failed' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  return GET(req)
}

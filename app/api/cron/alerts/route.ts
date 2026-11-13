// app/api/cron/alerts/route.ts — Scheduled and manual alert evaluation plus weekly digest endpoint
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { runCronAlertChecks } from '@/lib/db/alerts-db'
import { generateWeeklyDigest } from '@/lib/db/alerts-digest'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const isDigest = req.nextUrl.searchParams.get('digest') === '1'
    if (isDigest) {
      const digest = await generateWeeklyDigest(auth.ctx.userId)
      return NextResponse.json({ ok: true, digest })
    }
    const checkResult = await runCronAlertChecks(auth.ctx.userId)
    return NextResponse.json({ ok: true, ...checkResult })
  } catch {
    return NextResponse.json({ ok: false, error: 'Cron alert execution failed' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  return GET(req)
}

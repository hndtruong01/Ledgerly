// app/api/vanity/plans/route.ts — Authenticated POST endpoint to save 30+ pattern Vanity plans to MongoDB (30-day TTL, zero secrets)
import { NextRequest, NextResponse } from 'next/server'
import { verifyCsrfOrigin } from '@/lib/auth/cookie-policy'
import { checkSecretRateLimit, getClientIp } from '@/lib/auth/secret-auth'
import { createVanitySharedPlan, requirePlanRouteSession } from '@/lib/db/vanity-plans-db'
import { sanitizeVanitySharedPlanPayload } from '@/lib/vanity-shared-plan'

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const csrf = verifyCsrfOrigin(req)
    if (!csrf.ok) {
      return NextResponse.json({ ok: false, error: csrf.error }, { status: 403 })
    }

    const auth = await requirePlanRouteSession(req)
    if (!auth.ok) return auth.response

    const allowed = await checkSecretRateLimit(getClientIp(req), 60)
    if (!allowed) {
      return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 })
    }

    const rawBody: unknown = await req.json().catch(() => null)
    const sanitized = sanitizeVanitySharedPlanPayload(rawBody)
    if (!sanitized.ok) {
      return NextResponse.json({ ok: false, error: sanitized.error }, { status: 400 })
    }

    const saved = await createVanitySharedPlan(auth.userId, sanitized.payload)
    return NextResponse.json(
      {
        ok: true,
        id: saved.id,
        createdAt: saved.createdAt,
        expiresAt: saved.expiresAt,
        patternCount: sanitized.payload.patterns.length,
        groupCount: sanitized.payload.targetGroups.length,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return NextResponse.json({ ok: false, error: 'Failed to save shared vanity plan' }, { status: 500 })
  }
}

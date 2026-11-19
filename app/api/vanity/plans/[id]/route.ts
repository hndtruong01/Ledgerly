// app/api/vanity/plans/[id]/route.ts — Authenticated GET endpoint to load a non-expired shared Vanity plan by unguessable ID
import { NextRequest, NextResponse } from 'next/server'
import { findVanitySharedPlanById, requirePlanRouteSession } from '@/lib/db/vanity-plans-db'
import { VANITY_SHARED_PLAN_ID_RE } from '@/lib/vanity-shared-plan'

export interface VanityPlanRouteContext {
  params: Promise<{ id: string }>
}

export async function GET(req: NextRequest, context: VanityPlanRouteContext): Promise<NextResponse> {
  try {
    const auth = await requirePlanRouteSession(req)
    if (!auth.ok) return auth.response

    const { id } = await context.params
    const cleanId = typeof id === 'string' ? id.trim() : ''
    if (!VANITY_SHARED_PLAN_ID_RE.test(cleanId)) {
      return NextResponse.json({ ok: false, error: 'Invalid plan ID format' }, { status: 400 })
    }

    const plan = await findVanitySharedPlanById(cleanId, auth.userId)
    if (!plan) {
      return NextResponse.json({ ok: false, error: 'Shared plan not found or expired' }, { status: 404 })
    }

    return NextResponse.json(
      { ok: true, plan },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return NextResponse.json({ ok: false, error: 'Failed to load shared vanity plan' }, { status: 500 })
  }
}

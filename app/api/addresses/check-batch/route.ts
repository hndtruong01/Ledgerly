// app/api/addresses/check-batch/route.ts — Server-side batch balance check job status, start, and cancel endpoint
import { NextRequest, NextResponse } from 'next/server'
import {
  cancelCheckBatchJob,
  getCheckBatchJob,
  startCheckBatchJob,
  startCheckBatchSchema,
} from '@/lib/addresses/check-batch-job'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const jobId = req.nextUrl.searchParams.get('jobId')?.trim() ?? ''
    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
    }
    const snapshot = getCheckBatchJob(jobId)
    if (!snapshot) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 })
    }
    return NextResponse.json({ job: snapshot })
  } catch {
    return NextResponse.json({ error: 'Failed to inspect batch check job' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => ({}))
    if (isRecord(rawBody) && rawBody.action === 'cancel' && typeof rawBody.jobId === 'string') {
      const cancelled = cancelCheckBatchJob(rawBody.jobId)
      if (!cancelled) {
        return NextResponse.json({ error: 'Job not found' }, { status: 404 })
      }
      return NextResponse.json({ job: cancelled })
    }

    const parsed = startCheckBatchSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid batch check input' }, { status: 400 })
    }

    const snapshot = await startCheckBatchJob(parsed.data)
    return NextResponse.json({ job: snapshot })
  } catch {
    return NextResponse.json({ error: 'Failed to start batch balance check' }, { status: 500 })
  }
}

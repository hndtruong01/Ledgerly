// app/api/addresses/check-batch/route.ts — Authenticated programmatic batch balance check endpoint with sequential 20-wallet chunking and job polling
/**
 * Programmatic Batch Balance Check API (`/api/addresses/check-batch`)
 *
 * Authentication:
 *   Requires an active login session via `Cookie: ledgerly_session=<token>` or `Authorization: Bearer <token>`
 *   (authenticated via the existing session store / `authenticateSecretRoute`).
 *
 * 1. Start a Batch Check Job (or Poll/Cancel via POST):
 *    Method: POST /api/addresses/check-batch
 *    Request Body:
 *      {
 *        "walletIds"?: string[],         // Optional list of wallet IDs, addresses, or "chain:address" keys
 *        "filter"?: {                    // Optional UI-equivalent filter query (used when walletIds is omitted)
 *          "q"?: string,                 // Search substring (label, address, batchTag, runId)
 *          "chain"?: string,             // Chain slug ("all", "ethereum", "bitcoin", etc.)
 *          "type"?: "all" | "seed" | "key" | "watch" | "eoa" | "contract" | "btc-address" | "unknown",
 *          "batch"?: string,             // Batch / group tag ("all", "ungrouped", or tag name)
 *          "runId"?: string,             // Specific generator runId
 *          "status"?: "all" | "funded" | "zero" | "empty" | "fresh" | "active" | "not-checked" | "unchecked" | "errors" | "tracked",
 *          "trackedOnly"?: boolean       // Restrict to Watchlist tracked wallets
 *        },
 *        "chainOverride"?: string,       // Optional target chain to check all matched wallets against
 *        "includeTokens"?: boolean,      // Optional EVM Multicall3 USDT/USDC check (default: false)
 *        "awaitCompletion"?: boolean     // Optional: wait for all chunks to finish before returning (default: false)
 *      }
 *    Response (202 Accepted when running, 200 OK when completed):
 *      {
 *        "ok": true,
 *        "jobId": "chk_a1b2c3d4e5f60718",
 *        "job": {
 *          "jobId": "chk_a1b2c3d4e5f60718",
 *          "status": "running" | "completed" | "cancelled" | "quota_exhausted" | "failed",
 *          "createdAt": "2025-05-01T12:00:00.000Z",
 *          "updatedAt": "2025-05-01T12:00:02.000Z",
 *          "completedAt": null | "2025-05-01T12:00:15.000Z",
 *          "total": 140,
 *          "completed": 20,
 *          "chunkSize": 20,
 *          "currentChunk": 1,
 *          "totalChunks": 7,
 *          "progressText": "Checked 20/140",
 *          "funded": 2,
 *          "zero": 18,
 *          "errors": 0,
 *          "cachedHits": 4,
 *          "hourlyQuotaRemaining": 44,
 *          "hourlyQuotaCap": 60,
 *          "results": [
 *            {
 *              "id": "...", "address": "0x...", "label": "...", "chain": "ethereum",
 *              "status": "OK" | "Rate limited" | "Offline",
 *              "eth": "0.1250", "usdt": null, "usdc": null,
 *              "activityState": "Fresh" | "Active",
 *              "endpointUsed": "https://...", "updatedAt": "2025-05-01T12:00:01.000Z", "error": null
 *            }
 *          ]
 *        }
 *      }
 *
 * 2. Poll Job Progress & Results:
 *    Method: GET /api/addresses/check-batch?jobId=chk_a1b2c3d4e5f60718
 *    Response (200 OK): { "ok": true, "jobId": "...", "job": CheckBatchJobSnapshot }
 *
 * 3. Cancel Running Job:
 *    Method: DELETE /api/addresses/check-batch?jobId=chk_a1b2c3d4e5f60718
 *    Response (200 OK): { "ok": true, "jobId": "...", "job": CheckBatchJobSnapshot }
 */

import { NextRequest, NextResponse } from 'next/server'
import { cancelCheckBatchJob, getCheckBatchJob, startCheckBatchJob, startCheckBatchSchema } from '@/lib/addresses/check-batch-job'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { SESSION_COOKIE_NAME, validateSessionToken } from '@/lib/auth/session'

const verifyBatchSessionAuth = async (req: NextRequest): Promise<NextResponse | null> => {
  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  const authHeader = req.headers.get('authorization')
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined
  const token = cookieToken || bearerToken

  if (token) {
    const valid = await validateSessionToken(token)
    if (!valid) {
      return NextResponse.json({ ok: false, error: 'Unauthorized: Invalid or expired login session' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
    }
    return null
  }
  if (process.env.SITE_PASSCODE && process.env.SITE_PASSCODE.trim().length > 0) {
    return NextResponse.json({ ok: false, error: 'Unauthorized: Active login session required' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }
  const fallback = await authenticateSecretRoute(req)
  if (!fallback.success) return fallback.response
  return null
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const denied = await verifyBatchSessionAuth(req)
  if (denied) return denied

  const jobId = req.nextUrl.searchParams.get('jobId')?.trim()
  if (!jobId) {
    return NextResponse.json({ ok: false, error: 'Missing required jobId query parameter' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }
  const job = getCheckBatchJob(jobId)
  if (!job) {
    return NextResponse.json({ ok: false, error: `Job "${jobId}" not found` }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }
  return NextResponse.json({ ok: true, jobId: job.jobId, job }, { status: 200, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const denied = await verifyBatchSessionAuth(req)
  if (denied) return denied

  try {
    const rawBody: unknown = await req.json().catch(() => ({}))
    if (rawBody && typeof rawBody === 'object' && 'jobId' in rawBody && typeof (rawBody as { jobId?: unknown }).jobId === 'string') {
      const pollId = ((rawBody as { jobId: string }).jobId).trim()
      const action = 'action' in rawBody && typeof (rawBody as { action?: unknown }).action === 'string' ? (rawBody as { action: string }).action : 'status'
      const job = action === 'cancel' ? cancelCheckBatchJob(pollId) : getCheckBatchJob(pollId)
      if (!job) return NextResponse.json({ ok: false, error: `Job "${pollId}" not found` }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
      return NextResponse.json({ ok: true, jobId: job.jobId, job }, { status: 200, headers: { 'Cache-Control': 'no-store' } })
    }

    const parsed = startCheckBatchSchema.safeParse(rawBody ?? {})
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid check-batch request payload' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const job = await startCheckBatchJob(parsed.data)
    const statusCode = job.status === 'running' ? 202 : 200
    return NextResponse.json({ ok: true, jobId: job.jobId, job }, { status: statusCode, headers: { 'Cache-Control': 'no-store' } })
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to start batch balance check' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const denied = await verifyBatchSessionAuth(req)
  if (denied) return denied

  const jobId = req.nextUrl.searchParams.get('jobId')?.trim()
  if (!jobId) {
    return NextResponse.json({ ok: false, error: 'Missing required jobId query parameter' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }
  const job = cancelCheckBatchJob(jobId)
  if (!job) {
    return NextResponse.json({ ok: false, error: `Job "${jobId}" not found` }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }
  return NextResponse.json({ ok: true, jobId: job.jobId, job }, { status: 200, headers: { 'Cache-Control': 'no-store' } })
}

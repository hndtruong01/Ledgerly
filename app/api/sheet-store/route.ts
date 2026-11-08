// app/api/sheet-store/route.ts — Login-protected proxy forwarding { action, ...payload } to SHEETS_WEBAPP_URL with server-side SHEETS_TOKEN, 30s timeout, 2x 'busy' retry, and 200-item chunking
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute, checkSecretRateLimit } from '@/lib/auth/secret-auth'
import {
  isRecord,
  isSheetBusyResponse,
  isSheetStoreAction,
  SHEET_CHUNK_SIZE,
  SHEET_MAX_BUSY_RETRIES,
  SHEET_TIMEOUT_MS,
} from '@/lib/sheets/client'

const NO_STORE = { 'Cache-Control': 'no-store' }
const sleepMs = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

const forwardWithRetry = async (
  webappUrl: string,
  bodyWithToken: Record<string, unknown>,
): Promise<{ status: number; body: Record<string, unknown> }> => {
  for (let attempt = 0; attempt <= SHEET_MAX_BUSY_RETRIES; attempt += 1) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), SHEET_TIMEOUT_MS)
    try {
      const upstream = await fetch(webappUrl, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(bodyWithToken), signal: ctrl.signal,
      })
      const parsed: unknown = await upstream.json().catch(() => null)
      const rec: Record<string, unknown> = isRecord(parsed) ? parsed : { ok: upstream.ok }
      const busy = isSheetBusyResponse(rec, upstream.status)
      if (busy && attempt < SHEET_MAX_BUSY_RETRIES) { await sleepMs(250 * (attempt + 1)); continue }
      return { status: upstream.ok && !busy ? 200 : upstream.status || 502, body: rec }
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === 'AbortError'
      return { status: isTimeout ? 504 : 502, body: { ok: false, error: isTimeout ? 'Upstream Sheet web app timed out (30s)' : 'Upstream Sheet web app unreachable' } }
    } finally { clearTimeout(timer) }
  }
  return { status: 503, body: { ok: false, busy: true, error: 'busy' } }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response
  if (!(await checkSecretRateLimit(auth.ctx.clientIp, 300))) {
    return NextResponse.json({ ok: false, error: 'Too many requests' }, { status: 429, headers: NO_STORE })
  }

  const webappUrl = (process.env.SHEETS_WEBAPP_URL ?? '').trim()
  const sheetsToken = (process.env.SHEETS_TOKEN ?? '').trim()
  if (!webappUrl || !sheetsToken) {
    return NextResponse.json({ ok: false, error: 'Sheet store is not configured on the server' }, { status: 503, headers: NO_STORE })
  }

  const rawBody: unknown = await req.json().catch(() => null)
  if (!isRecord(rawBody) || !isSheetStoreAction(rawBody.action)) {
    return NextResponse.json({ ok: false, error: 'Invalid or unsupported Sheet store action' }, { status: 400, headers: NO_STORE })
  }

  const { action, token: _ignoredToken, ...restPayload } = rawBody
  void _ignoredToken
  if (action === 'revealSecretsBatch') {
    const ids = Array.isArray(restPayload.walletIds) ? restPayload.walletIds : null
    if (!ids || ids.length > SHEET_CHUNK_SIZE) {
      return NextResponse.json({ ok: false, error: `walletIds array (max ${SHEET_CHUNK_SIZE}) is required` }, { status: 400, headers: NO_STORE })
    }
  }
  const rawItems = Array.isArray(restPayload.items) ? restPayload.items : null
  if (!rawItems || rawItems.length <= SHEET_CHUNK_SIZE) {
    const single = await forwardWithRetry(webappUrl, { ...restPayload, action, token: sheetsToken })
    return NextResponse.json(single.body, { status: single.status, headers: NO_STORE })
  }

  let succeededCount = 0, failedCount = 0
  const failures: unknown[] = []
  for (let offset = 0; offset < rawItems.length; offset += SHEET_CHUNK_SIZE) {
    const chunk = rawItems.slice(offset, offset + SHEET_CHUNK_SIZE)
    const res = await forwardWithRetry(webappUrl, { ...restPayload, items: chunk, action, token: sheetsToken })
    const chunkOk = res.status >= 200 && res.status < 300 && res.body.ok !== false
    succeededCount += typeof res.body.succeededCount === 'number' ? res.body.succeededCount : chunkOk ? chunk.length : 0
    failedCount += typeof res.body.failedCount === 'number' ? res.body.failedCount : chunkOk ? 0 : chunk.length
    if (Array.isArray(res.body.failures)) failures.push(...res.body.failures)
    else if (!chunkOk) failures.push({ error: typeof res.body.error === 'string' ? res.body.error : `HTTP ${res.status}` })
  }

  return NextResponse.json(
    { ok: failedCount === 0, total: rawItems.length, succeededCount, failedCount, failures },
    { status: failedCount === 0 ? 200 : 207, headers: NO_STORE },
  )
}

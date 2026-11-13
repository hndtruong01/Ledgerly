// app/api/sheet-store/route.ts — Server proxy for Google Sheets Apps Script web app using SHEETS_WEBAPP_URL and SHEETS_TOKEN
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { isRecord, isSheetStoreAction } from '@/lib/sheets/client'
import { forwardSheetActionWithRetry, validateSheetProxyPayload } from '@/lib/sheets/runs-proxy'

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response

    const webappUrl = (process.env.SHEETS_WEBAPP_URL ?? '').trim()
    const sheetsToken = (process.env.SHEETS_TOKEN ?? '').trim()
    if (!webappUrl || !sheetsToken) {
      return NextResponse.json(
        { ok: false, error: 'SHEETS_WEBAPP_URL or SHEETS_TOKEN is not configured on the server' },
        { status: 503 },
      )
    }

    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody) || !isSheetStoreAction(rawBody.action)) {
      return NextResponse.json({ ok: false, error: 'Invalid or unsupported Sheet store action' }, { status: 400 })
    }

    const action = rawBody.action
    const validation = validateSheetProxyPayload(action, rawBody)
    if (!validation.valid) {
      return NextResponse.json({ ok: false, error: validation.error }, { status: 400 })
    }

    const bodyWithToken: Record<string, unknown> = {
      ...rawBody,
      token: sheetsToken,
    }
    const result = await forwardSheetActionWithRetry(webappUrl, bodyWithToken, action)
    return NextResponse.json(result.body, { status: result.status })
  } catch {
    return NextResponse.json({ ok: false, error: 'Sheet store proxy error' }, { status: 500 })
  }
}

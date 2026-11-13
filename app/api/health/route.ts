// app/api/health/route.ts — Lightweight container and server health check endpoint
import { NextResponse } from 'next/server'

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    ok: true,
    status: 'ok',
    timestamp: new Date().toISOString(),
  })
}

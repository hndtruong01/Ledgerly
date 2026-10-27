// app/api/health/route.ts — Lightweight health check endpoint for offline detection and readiness probing
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function HEAD(): Promise<Response> {
  return new Response(null, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  })
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    { status: 'ok', time: new Date().toISOString() },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  )
}

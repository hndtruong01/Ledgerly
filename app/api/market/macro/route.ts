// app/api/market/macro/route.ts — Server-side GET endpoint for Markets Macro Context (FRED FEDFUNDS/DFF correlations & DXY status)

import { NextResponse } from 'next/server'
import { getMacroContextData } from '@/lib/macro-data'

export async function GET(): Promise<NextResponse> {
  try {
    const data = await getMacroContextData()
    return NextResponse.json({ ok: true, data })
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load macro correlation data',
      },
      { status: 500 }
    )
  }
}

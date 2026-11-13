// app/api/market/macro/route.ts — FRED macro series (FEDFUNDS, DFF) and BTC daily return correlations endpoint
import { NextResponse } from 'next/server'
import { getMacroContextData } from '@/lib/macro-data'

export async function GET(): Promise<NextResponse> {
  try {
    const data = await getMacroContextData()
    return NextResponse.json(data)
  } catch {
    return NextResponse.json(
      {
        updatedAt: new Date().toISOString(),
        disclaimer: 'historical correlation, not predictive, and can break down without warning',
        apiTermsNote: 'Macro series temporarily unavailable.',
        series: [],
      },
      { status: 200 },
    )
  }
}

// app/markets/[symbol]/page.tsx — Pair detail page with allowlist symbol validation, chart, and order book
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { AlertTriangle, ArrowLeft } from 'lucide-react'
import { MarketPairDetail } from '@/components/markets/market-pair-detail'
import { isValidMarketSymbol, MARKET_SYMBOL_ALLOWLIST } from '@/lib/markets-data'
import type { MarketInterval } from '@/lib/url-state/markets-url'

export default function MarketSymbolDetailPage(): React.ReactElement {
  const params = useParams<{ symbol?: string }>()
  const router = useRouter()
  const rawSymbol = String(params?.symbol ?? '').trim().toUpperCase()
  const valid = isValidMarketSymbol(rawSymbol)
  const [interval, setIntervalState] = useState<MarketInterval>('1h')

  if (!valid) {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-4">
        <Link
          href="/markets"
          className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Markets</span>
        </Link>
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-5 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Unsupported Market Symbol: {rawSymbol || 'Unknown'}</span>
          </div>
          <p className="text-xs text-slate-300">
            Only pairs in the verified Top 20 allowlist are supported: {MARKET_SYMBOL_ALLOWLIST.join(', ')}.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/markets"
          className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Markets Hub</span>
        </Link>
        <span className="text-[11px] text-slate-500 font-mono">
          Spot Pair Detail · {rawSymbol}/USDT · Live WS only while tab visible
        </span>
      </div>

      <MarketPairDetail
        symbol={rawSymbol}
        interval={interval}
        onSelectSymbol={(nextSymbol) => router.push(`/markets/${nextSymbol}`)}
        onSelectInterval={(nextInterval) => setIntervalState(nextInterval)}
      />
    </main>
  )
}

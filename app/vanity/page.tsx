// app/vanity/page.tsx — Vanity EVM address generator page with Suspense boundary for query parameter prefill
import { Suspense } from 'react'
import { SheetRoutingToggle } from '@/components/vault/sheet-routing-toggle'
import { VanityPanel } from '@/components/vault/vanity-panel'

const VanityPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
            Vanity Address Generator
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Generate custom EVM (0x) and Base58/Bech32 (BTC, SOL, TRX) addresses in isolated Web Workers. Private keys remain inside the worker until matched and are gated behind a 60-second auto-hide reveal.
          </p>
        </div>
        <SheetRoutingToggle compact />
      </div>

      <Suspense
        fallback={
          <div className="p-6 rounded-lg border border-slate-800 bg-slate-900/50 text-xs font-mono text-slate-400">
            Loading Vanity Generator…
          </div>
        }
      >
        <VanityPanel />
      </Suspense>
    </main>
  )
}

export default VanityPage

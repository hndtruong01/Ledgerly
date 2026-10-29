// app/vanity/page.tsx — Vanity EVM address generator page with Suspense boundary for query parameter prefill
import { Suspense } from 'react'
import { VanityPanel } from '@/components/vault/vanity-panel'

const VanityPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8 overflow-x-hidden">
      <div className="space-y-1 border-b border-slate-800 pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
          Vanity EVM Address Generator
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Generate custom hexadecimal prefix and suffix EVM addresses in an
          isolated Web Worker using CSPRNG entropy and viem derivation. Private
          keys remain strictly inside the worker until matched and are gated
          behind a 15-second auto-hide reveal.
        </p>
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

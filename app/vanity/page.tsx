// app/vanity/page.tsx — Vanity EVM address generator page utilizing lib/vanity.ts and Web Worker execution
import { VanityPanel } from '@/components/vault/vanity-panel'

const VanityPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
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

      <VanityPanel />
    </main>
  )
}

export default VanityPage

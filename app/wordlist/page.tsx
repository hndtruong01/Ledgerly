// app/wordlist/page.tsx — Wordlist & Phrase Tools page with Generate, Inspect, and Directory tabs wrapped in Suspense
import { Suspense } from 'react'
import { WordlistPanel } from '@/components/vault/wordlist-panel'

const WordlistPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 min-w-[320px]">
      <div className="space-y-1.5 border-b border-slate-800 pb-5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
          Wordlist &amp; Phrase Tools
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
          Batch-generate BIP-39 wallets, inspect mnemonic phrases and final-word checksums, or browse all 2,048 canonical words offline.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-xs text-slate-400 font-mono">
            Loading Wordlist workbench...
          </div>
        }
      >
        <WordlistPanel />
      </Suspense>
    </main>
  )
}

export default WordlistPage

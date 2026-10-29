// app/recover/page.tsx — Offline BIP-39 mnemonic recovery workbench (missing words, wrong word, or adjacent swap)
import { RecoveryPanel } from '@/components/vault/recovery-panel'

const RecoverPage = (): React.ReactElement => {
  return (
    <main className="max-w-5xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8 overflow-x-hidden">
      <div className="space-y-1 border-b border-slate-800 pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
          Seed Phrase Word Recovery
        </h1>
        <p className="text-sm text-slate-400 max-w-3xl">
          Recover a 12 or 24-word BIP-39 mnemonic offline in a single background worker: search up to 2 missing words
          (<span className="font-mono text-amber-400 font-semibold">?</span>) with checksum prefiltering, 1 wrong word at a known position,
          or 2 adjacent swapped words across MetaMask, Ledger Live, and legacy derivation paths.
        </p>
      </div>

      <RecoveryPanel />
    </main>
  )
}

export default RecoverPage

// app/recover/page.tsx — Offline BIP-39 mnemonic missing word recovery workbench
import { RecoveryPanel } from '@/components/vault/recovery-panel'

const RecoverPage = (): React.ReactElement => {
  return (
    <main className="max-w-5xl mx-auto px-6 py-8 space-y-8">
      <div className="space-y-1 border-b border-slate-800 pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
          Seed Phrase Word Recovery
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Recover up to 2 missing words from a 12 or 24-word BIP-39 mnemonic phrase.
          Enter known words, use <span className="font-mono text-amber-400 font-semibold">?</span> for unknown positions,
          and provide the target EVM wallet address to search offline in a background worker.
        </p>
      </div>

      <RecoveryPanel />
    </main>
  )
}

export default RecoverPage

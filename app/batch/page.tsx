// app/batch/page.tsx — Batch HD wallet generator view with live table and CSV export
import { BatchPanel } from '@/components/vault/batch-panel'

const BatchPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      <div className="space-y-1 border-b border-slate-800 pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
          Batch Wallet Generator
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Automated batch creation of BIP-39 mnemonic wallets using CSPRNG entropy.
          Each wallet is derived at index 0 and stored encrypted in your local vault.
          Secrets never leave the browser.
        </p>
      </div>

      <BatchPanel />
    </main>
  )
}

export default BatchPage

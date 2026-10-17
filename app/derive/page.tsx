// app/derive/page.tsx — Derive page for generating indexed child addresses (0..N) and marking tracked addresses
import { DeriveWorkbench } from '@/components/vault/derive-workbench'

const DerivePage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      <div className="space-y-1 border-b border-slate-800 pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
          HD Address Derivation Explorer
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Choose a saved wallet, customize the BIP-44 derivation path template,
          and derive child addresses from index 0 to N. Displays public address
          and index only; mark addresses as tracked without storing secrets.
        </p>
      </div>

      <DeriveWorkbench />
    </main>
  )
}

export default DerivePage

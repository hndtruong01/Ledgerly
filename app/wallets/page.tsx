// app/wallets/page.tsx — Wallets management page with natural-language AI search, BIP-39 generation, derivation, and 15s reveal gate
import Link from 'next/link'
import { WalletForm } from '@/components/vault/wallet-form'
import { VaultList } from '@/components/vault/vault-list'
import { WalletsNlSearchCard } from '@/components/vault/wallets-nl-search-card'

const WalletsPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8 overflow-x-hidden">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
            HD Wallet Directory & Ephemeral Vault
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Generate or import BIP-39 mnemonics and derive EVM addresses locally.
            Public metadata persists in localStorage; raw seed phrases reside
            exclusively in volatile memory behind a 15-second auto-hiding reveal
            gate.
          </p>
        </div>

        <Link
          href="/balances"
          className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          Inspect Chain Balances
        </Link>
      </div>

      <WalletsNlSearchCard />
      <WalletForm />
      <VaultList />
    </main>
  )
}

export default WalletsPage

// app/wallets/page.tsx — Wallets management page structured into 4 URL-synced lazy-loaded tabs (My Wallets, Create / Import, Batches, Compatibility)
import Link from 'next/link'
import { WalletsTabsShell } from '@/components/vault/wallets-tabs-shell'

const WalletsPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6 overflow-x-hidden">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
            HD Wallet Directory &amp; Ephemeral Vault
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Manage multi-chain wallets, balances, and named lists across MongoDB and Google Sheets. Public metadata and secrets sync to your configured store and load in memory for authenticated sessions.
          </p>
        </div>

        <Link
          href="/balances"
          className="wallets-btn-press inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          Inspect Chain Balances
        </Link>
      </div>

      <WalletsTabsShell />
    </main>
  )
}

export default WalletsPage

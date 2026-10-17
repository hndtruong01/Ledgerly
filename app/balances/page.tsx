// app/balances/page.tsx — Balances page with chain selector, all-chains view, native and ERC-20 token balances
import Link from 'next/link'
import { BalancesTable } from '@/components/vault/balances-table'

const BalancesPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
            Multi-Chain Native & ERC-20 Balances
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Inspect native and ERC-20 token balances across saved wallets and
            tracked addresses. Strict address-only RPC boundary guarantees
            mnemonics and keys are never transmitted.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/settings"
            className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Configure Chains & Tokens
          </Link>
        </div>
      </div>

      <BalancesTable />
    </main>
  )
}

export default BalancesPage

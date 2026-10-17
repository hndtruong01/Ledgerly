// app/balances/page.tsx — Balances page for configuring public RPC endpoints and querying address balances
import Link from 'next/link'
import { RpcConfigPanel } from '@/components/vault/rpc-config-panel'
import { BalancesTable } from '@/components/vault/balances-table'

const BalancesPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
            Multi-Chain Native Balances
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Query native balances across user-configurable public JSON-RPC
            endpoints. Strict boundary enforcement guarantees only 42-character
            public 0x addresses are transmitted over the network.
          </p>
        </div>

        <Link
          href="/wallets"
          className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          Manage Wallets
        </Link>
      </div>

      <RpcConfigPanel />
      <BalancesTable />
    </main>
  )
}

export default BalancesPage

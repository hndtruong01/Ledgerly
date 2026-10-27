// components/vault/wallets-nl-search-card.tsx — Natural-language wallet search bar with Gemini AI structured query translation and chip controls
'use client'

import { useState } from 'react'
import { WalletAiFilter, WalletNlSearch } from '@/components/vault/wallet-nl-search'

export const WalletsNlSearchCard = (): React.ReactElement => {
  const [activeFilter, setActiveFilter] = useState<WalletAiFilter | null>(null)

  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            Natural-Language Wallet Search (AI-Powered)
          </h2>
          <p className="text-xs text-slate-400">
            Ask in plain English or Vietnamese (e.g. &ldquo;find funded wallets on Arbitrum&rdquo; or &ldquo;ví watch trên Polygon&rdquo;). Only the query and filter schema are sent to the model—never private keys or wallet data.
          </p>
        </div>
      </div>

      <WalletNlSearch
        activeFilter={activeFilter}
        onApplyFilter={(filter) => setActiveFilter(filter)}
        onClearFilter={() => setActiveFilter(null)}
      />
    </div>
  )
}

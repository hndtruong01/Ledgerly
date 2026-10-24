// components/vault/activity-panel.tsx — Activity container with Address Lookup and Network Feed tabs
'use client'

import { useState } from 'react'
import { Radio, Search } from 'lucide-react'
import { ActivityLookupTab } from '@/components/vault/activity-lookup-tab'
import { ActivityNetworkFeedTab } from '@/components/vault/activity-network-feed-tab'

export const ActivityPanel = (): React.ReactElement => {
  const [activeTab, setActiveTab] = useState<'lookup' | 'feed'>('lookup')

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">On-Chain Activity &amp; Explorer</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Inspect any public EVM address via server-side Explorer V2 proxy + hardened RPC fallback, or monitor live blocks and top transfers.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-slate-900 border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('lookup')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              activeTab === 'lookup' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Lookup</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              activeTab === 'feed' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Network feed</span>
          </button>
        </div>
      </div>

      {activeTab === 'lookup' ? <ActivityLookupTab /> : <ActivityNetworkFeedTab />}
    </section>
  )
}

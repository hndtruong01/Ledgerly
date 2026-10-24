// components/vault/activity-panel.tsx — Activity container with Network Feed, History, and Address Lookup tabs
'use client'

import { useState } from 'react'
import { History, Radio, Search } from 'lucide-react'
import { ActivityHistoryTab } from '@/components/vault/activity-history-tab'
import { ActivityLookupTab } from '@/components/vault/activity-lookup-tab'
import { ActivityNetworkFeedTab } from '@/components/vault/activity-network-feed-tab'

export const ActivityPanel = (): React.ReactElement => {
  const [activeTab, setActiveTab] = useState<'feed' | 'history' | 'lookup'>('feed')
  const [lookupTarget, setLookupTarget] = useState<{ address: string; chain: string; nonce: number } | null>(null)

  const handleLookupFromFeed = (address: string, chain: string): void => {
    setLookupTarget({ address, chain, nonce: Date.now() })
    setActiveTab('lookup')
  }

  return (
    <section className="space-y-6 w-full max-w-full overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">On-Chain Activity &amp; Explorer</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Monitor live transfers across the last N blocks, inspect merged wallet History &amp; Counterparties, or look up any EVM address.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-slate-900 border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              activeTab === 'feed' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Network feed</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              activeTab === 'history' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lookup')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              activeTab === 'lookup' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Lookup</span>
          </button>
        </div>
      </div>

      {activeTab === 'feed' && <ActivityNetworkFeedTab onLookupAddress={handleLookupFromFeed} />}
      {activeTab === 'history' && <ActivityHistoryTab />}
      {activeTab === 'lookup' && (
        <ActivityLookupTab
          initialAddress={lookupTarget?.address}
          initialChain={lookupTarget?.chain}
          lookupNonce={lookupTarget?.nonce}
        />
      )}
    </section>
  )
}

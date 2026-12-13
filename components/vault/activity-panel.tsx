// components/vault/activity-panel.tsx — Activity container with Network Feed, History, and Address Lookup tabs synced via URL state
'use client'

import { useCallback, useMemo, useState } from 'react'
import { History, Radio, Search } from 'lucide-react'
import { Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { ActivityHistoryTab } from '@/components/vault/activity-history-tab'
import { ActivityLookupTab } from '@/components/vault/activity-lookup-tab'
import { ActivityNetworkFeedTab } from '@/components/vault/activity-network-feed-tab'
import { type ActivityUrlState, parseUrlStateForPage, type ParsedUrlStateResult, useUrlState } from '@/lib/url-state'

export const ActivityPanel = (): React.ReactElement => {
  const [initUrl] = useState(() =>
    parseUrlStateForPage('activity', '').state
  )
  const [activeTab, setActiveTab] = useState<'feed' | 'history' | 'lookup'>(() => initUrl.tab || 'feed')
  const [sortParam, setSortParam] = useState<string>(() => initUrl.sort || 'time:desc')
  const [lookupTarget, setLookupTarget] = useState<{ address: string; chain: string; nonce: number } | null>(() =>
    initUrl.addr ? { address: initUrl.addr, chain: initUrl.chain || 'ethereum', nonce: 1 } : null
  )

  const handleInitialUrlLoad = useCallback((parsed: ParsedUrlStateResult<'activity'>) => {
    if (parsed.state.tab) setActiveTab(parsed.state.tab)
    if (parsed.state.sort) setSortParam(parsed.state.sort)
    if (parsed.state.addr) {
      setLookupTarget({
        address: parsed.state.addr,
        chain: parsed.state.chain || 'ethereum',
        nonce: Date.now(),
      })
    }
  }, [])

  const activityUrlState = useMemo<Partial<ActivityUrlState>>(
    () => ({
      tab: activeTab,
      sort: sortParam,
      ...(lookupTarget?.address ? { addr: lookupTarget.address, chain: lookupTarget.chain } : {}),
    }),
    [activeTab, sortParam, lookupTarget]
  )
  useUrlState('activity', activityUrlState, handleInitialUrlLoad)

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

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <Eip8117ToggleButton compact />
          <div className="inline-flex flex-wrap p-1 rounded-lg bg-slate-900 border border-slate-800 max-w-full">
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                activeTab === 'feed' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Network feed</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                activeTab === 'history' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>History</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('lookup')}
              className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                activeTab === 'lookup' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Lookup</span>
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'feed' && (
        <ActivityNetworkFeedTab
          onLookupAddress={handleLookupFromFeed}
          sortParam={sortParam}
          onSortParamChange={setSortParam}
        />
      )}
      {activeTab === 'history' && (
        <ActivityHistoryTab
          initialAddress={lookupTarget?.address}
          initialChain={lookupTarget?.chain}
          sortParam={sortParam}
          onSortParamChange={setSortParam}
          onAddressChainChange={(addr, chain) => setLookupTarget({ address: addr, chain, nonce: Date.now() })}
        />
      )}
      {activeTab === 'lookup' && (
        <ActivityLookupTab
          initialAddress={lookupTarget?.address}
          initialChain={lookupTarget?.chain}
          lookupNonce={lookupTarget?.nonce}
          sortParam={sortParam}
          onSortParamChange={setSortParam}
        />
      )}
    </section>
  )
}


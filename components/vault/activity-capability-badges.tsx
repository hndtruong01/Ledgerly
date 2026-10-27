// components/vault/activity-capability-badges.tsx — Capability chips for chains: RPC Feed, History, and Balance Lookup
'use client'

import { Activity, Database, History } from 'lucide-react'
import type { ChainCapabilities } from '@/lib/chains/registry-data'

interface ActivityCapabilityBadgesProps {
  capabilities?: ChainCapabilities
  className?: string
}

export const ActivityCapabilityBadges = ({
  capabilities = { feed: true, history: true, lookup: true },
  className = '',
}: ActivityCapabilityBadgesProps): React.ReactElement => {
  return (
    <div className={`inline-flex items-center gap-1.5 flex-wrap ${className}`}>
      {/* RPC Feed */}
      <span
        title={capabilities.feed ? 'Live block scanning supported via RPC' : 'RPC feed not supported on this chain'}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border ${
          capabilities.feed
            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
            : 'bg-slate-800/50 text-slate-500 border-slate-700/50 line-through'
        }`}
      >
        <Activity className="w-2.5 h-2.5" />
        <span>Feed {capabilities.feed ? 'RPC' : 'N/A'}</span>
      </span>

      {/* History */}
      <span
        title={capabilities.history ? 'Transaction history supported via Explorer API' : 'No Explorer API configured; history unavailable'}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border ${
          capabilities.history
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
            : 'bg-amber-500/15 text-amber-300/80 border-amber-500/30'
        }`}
      >
        <History className="w-2.5 h-2.5" />
        <span>{capabilities.history ? 'Explorer API' : 'RPC-only'}</span>
      </span>

      {/* Balance Lookup */}
      <span
        title={capabilities.lookup ? 'Direct balance/state lookup supported' : 'Lookup not supported'}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border ${
          capabilities.lookup
            ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
            : 'bg-slate-800/50 text-slate-500 border-slate-700/50'
        }`}
      >
        <Database className="w-2.5 h-2.5" />
        <span>Lookup</span>
      </span>
    </div>
  )
}

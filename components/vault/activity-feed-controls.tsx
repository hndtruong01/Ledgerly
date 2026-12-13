// components/vault/activity-feed-controls.tsx — Controls bar for Activity feed: chain selector, block depth, filters, and batch type check
'use client'

import { CheckCircle2, Filter, Loader2, Play, Square } from 'lucide-react'
import { ActivityCapabilityBadges } from '@/components/vault/activity-capability-badges'
import { ACTIVITY_BLOCK_DEPTHS, validateActivityBlockDepth, type ActivityBlockDepth } from '@/lib/activity-rpc'
import type { ChainRegistryEntry } from '@/lib/chains/registry-data'

export type AddressTypeFilter = 'all' | 'eoa' | 'contract' | 'btc-address' | 'unknown' | 'labeled'
export type DirectionFilter = 'all' | 'in' | 'out'

export const validateAddressTypeFilter = (value: string): AddressTypeFilter => {
  if (value === 'all' || value === 'eoa' || value === 'contract' || value === 'btc-address' || value === 'unknown' || value === 'labeled') return value
  return 'all'
}

export const validateDirectionFilter = (value: string): DirectionFilter => {
  if (value === 'all' || value === 'in' || value === 'out') return value
  return 'all'
}

interface ActivityFeedControlsProps {
  chains: ChainRegistryEntry[]; selectedChain: string; onSelectChain: (chain: string) => void
  currentChainEntry: ChainRegistryEntry; blockDepth: ActivityBlockDepth; onSelectBlockDepth: (depth: ActivityBlockDepth) => void
  directionFilter: DirectionFilter; onSelectDirection: (d: DirectionFilter) => void
  typeFilter: AddressTypeFilter; onSelectTypeFilter: (f: AddressTypeFilter) => void
  mineOnly: boolean; onToggleMineOnly: (val: boolean) => void
  hideContractCalls: boolean; onToggleHideContractCalls: (val: boolean) => void
  isLive: boolean; onToggleLive: () => void; secondsRemaining: number
  onCheckVisibleTypes: () => void; isCheckingTypes: boolean
}

export const ActivityFeedControls = ({
  chains, selectedChain, onSelectChain, currentChainEntry, blockDepth, onSelectBlockDepth,
  directionFilter, onSelectDirection, typeFilter, onSelectTypeFilter, mineOnly, onToggleMineOnly,
  hideContractCalls, onToggleHideContractCalls, isLive, onToggleLive, secondsRemaining,
  onCheckVisibleTypes, isCheckingTypes,
}: ActivityFeedControlsProps): React.ReactElement => {
  return (
    <div className="space-y-3 bg-slate-900/60 border border-slate-800 rounded-xl p-3 sm:p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <label className="text-xs font-medium text-slate-300">Chain:</label>
          <select
            value={selectedChain}
            onChange={(e) => onSelectChain(e.target.value)}
            className="flex-1 sm:flex-none min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-xs rounded-md px-2.5 py-2 sm:py-1.5 focus:outline-none focus:ring-1 focus:ring-sky-500"
          >
            {chains.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>
            ))}
          </select>
          <ActivityCapabilityBadges capabilities={currentChainEntry.capabilities} />
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <button
            type="button"
            onClick={onToggleLive}
            className={`flex-1 sm:flex-none min-h-[44px] sm:min-h-0 justify-center inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
              isLive
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30'
                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
            }`}
          >
            {isLive ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isLive ? `Live (${secondsRemaining}s)` : 'Start live polling'}</span>
          </button>

          <button
            type="button"
            onClick={onCheckVisibleTypes}
            disabled={isCheckingTypes}
            title="Batch classify visible page addresses (max 50 per click)"
            className="flex-1 sm:flex-none min-h-[44px] sm:min-h-0 justify-center inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer disabled:opacity-50"
          >
            {isCheckingTypes ? <Loader2 className="w-3 h-3 animate-spin text-sky-400" /> : <CheckCircle2 className="w-3 h-3 text-sky-400" />}
            <span>Check visible types (max 50)</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-2 border-t border-slate-800/80 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-400">Blocks:</span>
          {ACTIVITY_BLOCK_DEPTHS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onSelectBlockDepth(validateActivityBlockDepth(d))}
              className={`min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-1 sm:px-2 sm:py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                blockDepth === d ? 'bg-sky-400 text-slate-950 font-bold' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {d}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <Filter className="w-3 h-3 text-slate-400" />
          <span className="text-slate-400">Type:</span>
          <select
            value={typeFilter}
            onChange={(e) => onSelectTypeFilter(validateAddressTypeFilter(e.target.value))}
            className="min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-[11px] rounded px-2 py-1.5 sm:py-1"
          >
            <option value="all">All types</option>
            <option value="eoa">EOA only</option>
            <option value="contract">Contract only</option>
            <option value="btc-address">Address (BTC)</option>
            <option value="unknown">Unknown</option>
            <option value="labeled">Labeled only</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-slate-400">Dir:</span>
          <select
            value={directionFilter}
            onChange={(e) => onSelectDirection(validateDirectionFilter(e.target.value))}
            className="min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-[11px] rounded px-2 py-1.5 sm:py-1"
          >
            <option value="all">All directions</option>
            <option value="in">IN only</option>
            <option value="out">OUT only</option>
          </select>
        </div>

        <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-slate-300 cursor-pointer py-0.5">
          <input type="checkbox" checked={mineOnly} onChange={(e) => onToggleMineOnly(e.target.checked)} className="rounded border-slate-700 text-sky-500 focus:ring-0 cursor-pointer" />
          <span>Mine only</span>
        </label>

        <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-slate-300 cursor-pointer py-0.5">
          <input type="checkbox" checked={hideContractCalls} onChange={(e) => onToggleHideContractCalls(e.target.checked)} className="rounded border-slate-700 text-sky-500 focus:ring-0 cursor-pointer" />
          <span>Hide calls</span>
        </label>
      </div>
    </div>
  )
}

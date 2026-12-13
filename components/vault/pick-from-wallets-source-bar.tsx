// components/vault/pick-from-wallets-source-bar.tsx — Segmented interactive source filter (All / MongoDB / Sheet) with live counts
'use client'

import React from 'react'
import { Database } from 'lucide-react'
import type { AddressPlanSourceCounts, AddressPlanSourceFilter } from '@/lib/vanity-plan/address-input'

export interface PickFromWalletsSourceBarProps {
  sourceFilter: AddressPlanSourceFilter
  counts: AddressPlanSourceCounts
  onChange: (next: AddressPlanSourceFilter) => void
}

const SOURCE_TABS: ReadonlyArray<{ id: AddressPlanSourceFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'mongodb', label: 'MongoDB' },
  { id: 'sheet', label: 'Sheet' },
]

export const PickFromWalletsSourceBar = ({
  sourceFilter,
  counts,
  onChange,
}: PickFromWalletsSourceBarProps): React.ReactElement => (
  <div className="flex flex-wrap items-center justify-between gap-1.5 px-1">
    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 shrink-0">
      <Database className="w-3 h-3 text-sky-400" />
      <span>Source</span>
    </span>
    <div
      role="group"
      aria-label="Filter wallets by storage source"
      className="flex flex-wrap items-center gap-1 bg-slate-950 border border-slate-800 rounded p-0.5 flex-1 justify-end"
    >
      {SOURCE_TABS.map((tab) => {
        const active = sourceFilter === tab.id
        const count =
          tab.id === 'all' ? counts.total : tab.id === 'mongodb' ? counts.mongodb : counts.sheet
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.id)}
            className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded text-[11px] font-mono tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
              active
                ? 'bg-sky-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-slate-900'
            }`}
          >
            {tab.label} ({count})
          </button>
        )
      })}
    </div>
  </div>
)

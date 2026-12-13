// components/vault/pick-from-wallets-row.tsx — Option row renderer for PickFromWallets dropdown
'use client'

import React from 'react'
import { Check } from 'lucide-react'
import type { PickableWalletOption } from '@/lib/pickable-wallets'

export interface PickFromWalletsOptionRowProps {
  item: PickableWalletOption
  isSelected: boolean
  capReached: boolean
  onSelect: () => void
}

export const PickFromWalletsOptionRow = ({
  item,
  isSelected,
  capReached,
  onSelect,
}: PickFromWalletsOptionRowProps): React.ReactElement => (
  <button
    type="button"
    role="option"
    aria-selected={isSelected}
    disabled={capReached}
    onClick={onSelect}
    className={`w-full min-h-[44px] sm:min-h-0 px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-40 ${
      isSelected ? 'bg-sky-950/60 text-sky-200' : 'hover:bg-slate-900 text-slate-200'
    }`}
  >
    <div className="min-w-0 flex-1 space-y-0.5">
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="font-semibold text-slate-100 truncate max-w-[145px]">{item.label}</span>
        <span className="px-1 py-0.2 text-[9px] font-mono uppercase rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">
          {item.chain}
        </span>
        {item.storageOrigin === 'sheet' && (
          <span className="px-1 py-0.2 text-[9px] font-mono uppercase rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 shrink-0">
            Sheet
          </span>
        )}
        {item.isFunded && (
          <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
            Funded
          </span>
        )}
        {item.isWatch && (
          <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold uppercase rounded bg-sky-500/15 text-sky-300 border border-sky-500/40 shrink-0">
            Watch
          </span>
        )}
      </div>
      <div className="font-mono text-[11px] text-slate-400 truncate" title={item.address}>
        {item.address.length > 20 ? `${item.address.slice(0, 10)}…${item.address.slice(-8)}` : item.address}
      </div>
    </div>
    {isSelected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
  </button>
)

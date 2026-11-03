// components/vault/wallet-detail-char-card.tsx — Character count breakdown card with Quick Use → Vanity trigger for Wallet Detail drawer
'use client'

import React from 'react'
import { Hash, Sparkles } from 'lucide-react'
import type { WalletAddressProfile } from '@/lib/wallet-analytics'

interface WalletDetailCharCardProps {
  profile: WalletAddressProfile
  onQuickUse: () => void
}

export const WalletDetailCharCard = ({
  profile,
  onQuickUse,
}: WalletDetailCharCardProps): React.ReactElement => {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
          <Hash className="w-3.5 h-3.5 text-sky-400" />
          <span>Hex Character Count Breakdown</span>
        </span>
        <button
          type="button"
          onClick={onQuickUse}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer"
        >
          <Sparkles className="w-3 h-3" />
          <span>Quick Use → Vanity</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5 font-mono text-xs">
        {profile.charCounts.map((c) => (
          <span
            key={c.char}
            className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
          >
            <strong className={c.char >= '0' && c.char <= '9' ? 'text-sky-300' : 'text-amber-300'}>
              {c.char}
            </strong>
            <span className="text-slate-400">: {c.count}</span>
          </span>
        ))}
      </div>

      <p className="text-[10px] font-mono text-slate-400">
        {profile.distinctCharCount} distinct characters across {profile.charLength} hex nibbles (excluding 0x), sorted descending by count.
      </p>
    </div>
  )
}

// components/vault/wallet-detail-distinctive-card.tsx — Distinctive traits & 1-of-1 n-grams card scoped to cohort
'use client'

import React, { useMemo } from 'react'
import { Sparkles, Trophy } from 'lucide-react'
import { computeDistinctiveTraits } from '@/lib/wallet-analytics-distinctive'
import type { WalletAddressProfile } from '@/lib/wallet-analytics-types'

interface WalletDetailDistinctiveCardProps {
  profile: WalletAddressProfile
  scopedProfiles: WalletAddressProfile[]
}

export const WalletDetailDistinctiveCard = ({
  profile,
  scopedProfiles,
}: WalletDetailDistinctiveCardProps): React.ReactElement => {
  const distinctiveTraits = useMemo(
    () => computeDistinctiveTraits(profile, scopedProfiles),
    [profile, scopedProfiles]
  )

  const cohortCount = scopedProfiles.length

  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
          <Trophy className="w-4 h-4 text-amber-400" />
          <span>Distinctive Traits (Unique to this Wallet)</span>
        </span>
        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
          {distinctiveTraits.length} Unique {distinctiveTraits.length === 1 ? 'Trait' : 'Traits'}
        </span>
      </div>

      <p className="text-[11px] text-slate-300 font-sans">
        Features and substrings present in this address that are <strong>not shared by any other wallet</strong> in the current {cohortCount}-wallet cohort scope, ranked rarest first:
      </p>

      {distinctiveTraits.length > 0 ? (
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
          {distinctiveTraits.map((item) => (
            <div
              key={item.id}
              className="p-2 rounded bg-slate-950/90 border border-amber-500/25 text-xs flex flex-col gap-1"
            >
              <div className="flex items-center justify-between font-mono">
                <span className="font-semibold text-amber-200 flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>{item.title}</span>
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded font-mono bg-amber-900/40 text-amber-300 border border-amber-500/30">
                  {item.badge}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>{item.subtitle}</span>
                <span className="text-amber-300 font-semibold shrink-0">
                  1 in {item.probabilityOneIn.toLocaleString('en-US')}
                </span>
              </div>
              <p className="text-[10px] text-slate-500 italic">{item.description}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-3 rounded bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
          No unique 1-of-1 traits or substrings found when compared against other addresses in this cohort.
        </div>
      )}
    </div>
  )
}

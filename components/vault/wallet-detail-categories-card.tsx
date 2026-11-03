// components/vault/wallet-detail-categories-card.tsx — Full categories audit for individual wallet view with real probabilities
'use client'

import React, { useMemo } from 'react'
import { CheckCircle2, CircleDashed, ListChecks } from 'lucide-react'
import { computeFullWalletCategoryAudit } from '@/lib/wallet-analytics-distinctive'
import type { WalletAddressProfile } from '@/lib/wallet-analytics-types'

interface WalletDetailCategoriesCardProps {
  profile: WalletAddressProfile
}

export const WalletDetailCategoriesCard = ({
  profile,
}: WalletDetailCategoriesCardProps): React.ReactElement => {
  const auditItems = useMemo(
    () => computeFullWalletCategoryAudit(profile),
    [profile]
  )

  const detectedCount = auditItems.filter((i) => i.detected).length

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
          <ListChecks className="w-3.5 h-3.5 text-sky-400" />
          <span>Complete Detection Category Audit</span>
        </span>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300">
          {detectedCount}/{auditItems.length} Categories Active
        </span>
      </div>

      <p className="text-[11px] text-slate-400">
        Per-category evaluation across all special number, symmetry, checksum, and vocabulary patterns with calculated odds:
      </p>

      <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
        {auditItems.map((item) => (
          <div
            key={item.id}
            className={`p-2 rounded border text-xs flex flex-col gap-0.5 ${item.accentClass}`}
          >
            <div className="flex items-center justify-between font-mono">
              <span className="font-semibold flex items-center gap-1.5">
                {item.detected ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <CircleDashed className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                )}
                <span>{item.title}</span>
              </span>
              <span className={`text-[10px] font-mono ${item.detected ? 'text-amber-300 font-bold' : 'text-slate-500'}`}>
                {item.detected ? `1 in ${item.probabilityOneIn.toLocaleString('en-US')}` : 'Base Odds'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 pl-5">
              <span>{item.valueDisplay}</span>
            </div>
            <p className="text-[10px] text-slate-400 pl-5">{item.description}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

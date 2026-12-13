// components/vault/analytics-insights-cohort.tsx — Cohort-relative rarity explorer across all trait categories (not only n-grams)
'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import { ALL_TRAIT_KINDS, TRAIT_KIND_META, type CohortTraitIndex, type TraitKind } from '@/lib/address-traits'
import { buildVanityQuickUseUrl } from '@/lib/vanity-quick-use'

interface AnalyticsInsightsCohortProps {
  cohortIndex: CohortTraitIndex
  selectedTraitKind: TraitKind | null
  onSelectTraitKind: (kind: TraitKind | null) => void
}

const isTraitKindOption = (v: string): v is TraitKind =>
  ALL_TRAIT_KINDS.some((k) => k === v)

export const AnalyticsInsightsCohort = ({
  cohortIndex,
  selectedTraitKind,
  onSelectTraitKind,
}: AnalyticsInsightsCohortProps): React.ReactElement => {
  const [uniqueOnly, setUniqueOnly] = useState<boolean>(false)
  const [categoryFilter, setCategoryFilter] = useState<'all' | TraitKind>(selectedTraitKind ?? 'all')

  const visibleRows = useMemo(() => {
    const activeCat = selectedTraitKind ?? (categoryFilter === 'all' ? null : categoryFilter)
    return cohortIndex.sortedSignatures
      .filter((s) => !activeCat || s.kind === activeCat)
      .filter((s) => !uniqueOnly || s.walletCount === 1)
      .slice(0, 40)
  }, [cohortIndex.sortedSignatures, categoryFilter, selectedTraitKind, uniqueOnly])

  const activeCategory = selectedTraitKind ?? (categoryFilter === 'all' ? null : categoryFilter)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <label className="inline-flex items-center gap-1.5">
            <span className="text-slate-400">Category</span>
            <select
              aria-label="Filter cohort rarity by trait category"
              value={activeCategory ?? 'all'}
              onChange={(e) => {
                const v = e.target.value
                if (v === 'all') {
                  setCategoryFilter('all')
                  onSelectTraitKind(null)
                } else if (isTraitKindOption(v)) {
                  setCategoryFilter(v)
                  onSelectTraitKind(v)
                }
              }}
              className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-base sm:text-xs text-slate-100 font-mono"
            >
              <option value="all">All 13 Categories ({cohortIndex.totalUniqueSignatures} 1-of-1)</option>
              {ALL_TRAIT_KINDS.map((k) => {
                const st = cohortIndex.categoryStats[k]
                return (
                  <option key={k} value={k}>
                    {st.title} ({st.uniqueOneOfOneSignatures} 1-of-1 / {st.distinctSignatures})
                  </option>
                )
              })}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setUniqueOnly((u) => !u)}
            className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border ${
              uniqueOnly
                ? 'border-amber-500/60 bg-amber-950/40 text-amber-200'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
            }`}
          >
            {uniqueOnly ? 'Showing 1-of-1 Only' : 'Show 1-of-1 Only'}
          </button>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-400">
          {cohortIndex.totalUniqueSignatures.toLocaleString('en-US')} unique traits across{' '}
          {cohortIndex.totalWallets.toLocaleString('en-US')} wallets
        </span>
      </div>

      {visibleRows.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">
          No trait signatures match the current category and uniqueness filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2 pr-3 font-medium">Trait Signature</th>
                <th className="py-2 px-3 font-medium">Category</th>
                <th className="py-2 px-3 font-medium text-right">Cohort Share</th>
                <th className="py-2 px-3 font-medium text-right">Global Odds</th>
                <th className="py-2 pl-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {visibleRows.map((sig) => (
                <tr key={sig.signatureKey} className="hover:bg-slate-900/50">
                  <td className="py-2 pr-3">
                    <div className="font-mono font-semibold text-slate-100">{sig.label}</div>
                    {sig.ownerLabels.length > 0 && (
                      <div className="text-[11px] text-slate-400 truncate max-w-xs">
                        {sig.ownerLabels.slice(0, 2).join(' · ')}
                        {sig.walletCount > 2 ? ` · +${sig.walletCount - 2} more` : ''}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                    {TRAIT_KIND_META[sig.kind].title}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <span className={sig.walletCount === 1 && sig.totalWallets > 1 ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
                      {sig.exclusivityLabel}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    1 in {sig.probabilityOneIn.toLocaleString('en-US')}
                  </td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => onSelectTraitKind(selectedTraitKind === sig.kind ? null : sig.kind)}
                      className="text-[11px] font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      {selectedTraitKind === sig.kind ? 'Clear filter' : 'Filter table'}
                    </button>
                    {sig.isSearchable && sig.samplePattern && (
                      <Link
                        href={buildVanityQuickUseUrl(sig.samplePattern)}
                        className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                      >
                        Search
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

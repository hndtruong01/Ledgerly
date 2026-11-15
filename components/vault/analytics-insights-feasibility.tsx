// components/vault/analytics-insights-feasibility.tsx — Cross-references mathematical rarity against search feasibility at measured speed
'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  TRAIT_KIND_META,
  type FeasibilityCrossRefItem,
  type FeasibilityQuadrant,
  type TraitSpeedCalibration,
} from '@/lib/address-traits'
import { buildVanityQuickUseUrl } from '@/lib/vanity-quick-use'

interface AnalyticsInsightsFeasibilityProps {
  items: FeasibilityCrossRefItem[]
  speedCalibration: TraitSpeedCalibration
}

type QuadrantFilter = 'all' | FeasibilityQuadrant

const QUADRANT_TABS: ReadonlyArray<{ id: QuadrantFilter; label: string }> = [
  { id: 'all', label: 'All Traits' },
  { id: 'high-value', label: 'High-Value Targets' },
  { id: 'trivial-quirk', label: 'Trivial Quirks' },
  { id: 'rare-luck', label: 'Hard / Observational' },
  { id: 'impractical', label: 'Impractical (>24h)' },
]

export const AnalyticsInsightsFeasibility = ({
  items,
  speedCalibration,
}: AnalyticsInsightsFeasibilityProps): React.ReactElement => {
  const [quadrant, setQuadrant] = useState<QuadrantFilter>('all')

  const counts = useMemo(() => {
    const map: Record<FeasibilityQuadrant, number> = {
      'high-value': 0,
      'trivial-quirk': 0,
      'rare-luck': 0,
      impractical: 0,
    }
    for (const item of items) map[item.quadrant] += 1
    return map
  }, [items])

  const filtered = useMemo(
    () => (quadrant === 'all' ? items : items.filter((i) => i.quadrant === quadrant)).slice(0, 40),
    [items, quadrant]
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
          {QUADRANT_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setQuadrant(t.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                quadrant === t.id ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label} ({t.id === 'all' ? items.length : counts[t.id]})
            </button>
          ))}
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-400">
          {speedCalibration.speed.toLocaleString('en-US')} addr/s ·{' '}
          {speedCalibration.source === 'measured-benchmark'
            ? 'Saved benchmark'
            : speedCalibration.source === 'recent-run'
              ? 'Recent run speed'
              : 'Baseline fallback'}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">
          No discovered traits fall into this rarity × feasibility quadrant yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2 pr-3 font-medium">Trait</th>
                <th className="py-2 px-3 font-medium text-right">Global Odds</th>
                <th className="py-2 px-3 font-medium text-right">Cohort Count</th>
                <th className="py-2 px-3 font-medium text-right">Est. Search Time</th>
                <th className="py-2 px-3 font-medium">Quadrant</th>
                <th className="py-2 pl-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((item) => (
                <tr key={item.signatureKey} className="hover:bg-slate-900/50">
                  <td className="py-2 pr-3">
                    <div className="font-mono font-semibold text-slate-100">{item.label}</div>
                    <div className="text-[11px] text-slate-400">{TRAIT_KIND_META[item.kind].title}</div>
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    1 in {item.probabilityOneIn.toLocaleString('en-US')}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <span className={item.isUniqueInCohort ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
                      {item.cohortCount} / {item.totalWallets.toLocaleString('en-US')}
                    </span>
                  </td>
                  <td className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                    item.band === 'green' ? 'text-emerald-300' : item.band === 'yellow' ? 'text-amber-300' : 'text-rose-300'
                  }`}>
                    {item.formattedTime}
                  </td>
                  <td className="py-2 px-3 text-slate-300 whitespace-nowrap">{item.quadrantLabel}</td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap">
                    {item.isSearchable && item.pattern ? (
                      <Link
                        href={buildVanityQuickUseUrl(item.pattern)}
                        className="text-[11px] font-medium text-sky-400 hover:text-sky-300"
                      >
                        Search in Vanity
                      </Link>
                    ) : (
                      <span className="text-[11px] text-slate-500">Post-check only</span>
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

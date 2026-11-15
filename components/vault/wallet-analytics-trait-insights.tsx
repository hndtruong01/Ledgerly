// components/vault/wallet-analytics-trait-insights.tsx — Unified Trait Insights section with Cohort Rarity, Rarity Drift, and Feasibility sub-views
'use client'

import React, { useMemo, useState } from 'react'
import { AnalyticsInsightsCohort } from '@/components/vault/analytics-insights-cohort'
import { AnalyticsInsightsDrift } from '@/components/vault/analytics-insights-drift'
import { AnalyticsInsightsFeasibility } from '@/components/vault/analytics-insights-feasibility'
import { useAddressTraitContext } from '@/hooks/use-address-trait-context'
import {
  buildCohortTraitIndex,
  buildFeasibilityCrossRef,
  computeRarityDrift,
  type TraitKind,
} from '@/lib/address-traits'
import type { AnalyzableWalletInput } from '@/lib/wallet-analytics'

type InsightsTab = 'cohort' | 'drift' | 'feasibility'

interface WalletAnalyticsTraitInsightsProps {
  scopedInputs: readonly AnalyzableWalletInput[]
  selectedTraitKind: TraitKind | null
  onSelectTraitKind: (kind: TraitKind | null) => void
}

const INSIGHTS_TABS: ReadonlyArray<{ id: InsightsTab; label: string }> = [
  { id: 'cohort', label: 'Cohort Rarity' },
  { id: 'drift', label: 'Rarity Drift' },
  { id: 'feasibility', label: 'Rarity × Feasibility' },
]

export const WalletAnalyticsTraitInsights = ({
  scopedInputs,
  selectedTraitKind,
  onSelectTraitKind,
}: WalletAnalyticsTraitInsightsProps): React.ReactElement => {
  const [activeTab, setActiveTab] = useState<InsightsTab>('cohort')
  const { cohortWallets, cohortIndex, speedCalibration, mergedRuns } = useAddressTraitContext()

  const activeCohortIndex = useMemo(
    () => (cohortIndex.totalWallets > 0 ? cohortIndex : buildCohortTraitIndex(scopedInputs)),
    [cohortIndex, scopedInputs]
  )

  const driftReport = useMemo(() => {
    const walletsForDrift = cohortWallets.length > 0 ? cohortWallets : scopedInputs
    return computeRarityDrift({ wallets: walletsForDrift, runs: mergedRuns })
  }, [cohortWallets, scopedInputs, mergedRuns])

  const crossRefItems = useMemo(
    () => buildFeasibilityCrossRef(activeCohortIndex, speedCalibration),
    [activeCohortIndex, speedCalibration]
  )

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Unified Trait Insights</h3>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            {activeCohortIndex.totalWallets.toLocaleString('en-US')} Vault, Watchlist &amp; Sheet wallets
            {' · '}
            {activeCohortIndex.totalUniqueSignatures.toLocaleString('en-US')} 1-of-1 signatures
            {' · '}
            {Math.round(speedCalibration.speed / 1000).toLocaleString('en-US')}k addr/s
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
          {INSIGHTS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === tab.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'cohort' && (
        <AnalyticsInsightsCohort
          cohortIndex={activeCohortIndex}
          selectedTraitKind={selectedTraitKind}
          onSelectTraitKind={onSelectTraitKind}
        />
      )}
      {activeTab === 'drift' && <AnalyticsInsightsDrift drift={driftReport} />}
      {activeTab === 'feasibility' && (
        <AnalyticsInsightsFeasibility items={crossRefItems} speedCalibration={speedCalibration} />
      )}
    </section>
  )
}

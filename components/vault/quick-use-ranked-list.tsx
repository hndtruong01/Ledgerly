// components/vault/quick-use-ranked-list.tsx — Primary ranked Quick Use suggestion list weighted by cohort rarity x measured search feasibility
'use client'

import React from 'react'
import { ExternalLink } from 'lucide-react'
import { TRAIT_KIND_META, type RankedTraitHit, type TraitSpeedCalibration } from '@/lib/address-traits'
import { buildVanityQuickUseUrl } from '@/lib/vanity-quick-use'
import type { VanityPatternInput } from '@/lib/vanity-rules'

interface QuickUseRankedListProps {
  rankedHits: RankedTraitHit[]
  totalCohortWallets: number
  speedCalibration: TraitSpeedCalibration
  onOpenSameTab: (pattern: VanityPatternInput) => void
  onNewTabClick?: () => void
}

export const QuickUseRankedList = ({
  rankedHits,
  totalCohortWallets,
  speedCalibration,
  onOpenSameTab,
  onNewTabClick,
}: QuickUseRankedListProps): React.ReactElement => {
  const speedText = `${Math.round(speedCalibration.speed / 1000).toLocaleString('en-US')}k/s`
  const speedLabel = speedCalibration.source === 'measured-benchmark'
    ? `benchmark ${speedText}`
    : speedCalibration.source === 'recent-run'
      ? `recent run ${speedText}`
      : `baseline ${speedText}`

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-slate-800">
        <h4 className="text-xs font-semibold text-slate-100">
          Ranked Search Suggestions ({rankedHits.length})
        </h4>
        <span className="text-[11px] font-mono tabular-nums text-slate-400">
          Scored vs {totalCohortWallets.toLocaleString('en-US')} wallets · {speedLabel}
        </span>
      </div>

      {rankedHits.length === 0 ? (
        <div className="py-5 px-3 border border-slate-800 rounded-lg text-center text-xs text-slate-400">
          No searchable special traits detected on this address. Use Pick Positions or Custom Character Distribution below to target custom hex patterns.
        </div>
      ) : (
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800 rounded-lg bg-slate-900/40">
          {rankedHits.map((entry) => {
            const pat = entry.hit.pattern
            if (!pat) return null
            const href = buildVanityQuickUseUrl(pat)
            const timeColor =
              entry.feasibility.band === 'green'
                ? 'text-emerald-300'
                : entry.feasibility.band === 'yellow'
                  ? 'text-amber-300'
                  : 'text-rose-300'

            return (
              <div key={`${entry.hit.signatureKey}-${entry.rankIndex}`} className="p-3 space-y-2 hover:bg-slate-900/70">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-100">
                    <span className="font-mono text-sky-400 mr-1.5">#{entry.rankIndex}</span>
                    <span>{entry.hit.label}</span>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-300">
                    Score {entry.score.toFixed(2)}
                  </span>
                </div>

                <div className="text-[11px] font-mono tabular-nums text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="text-slate-300">{TRAIT_KIND_META[entry.hit.kind].title}</span>
                  <span aria-hidden="true">·</span>
                  <span className={entry.isUniqueInCohort || entry.isNovelToCohort ? 'text-amber-300' : 'text-slate-300'}>
                    {entry.exclusivityLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>1 in {entry.hit.probabilityOneIn.toLocaleString('en-US')}</span>
                  <span aria-hidden="true">·</span>
                  <span className={timeColor}>Est. {entry.feasibility.formattedTime}</span>
                  <span aria-hidden="true">·</span>
                  <span>{entry.quadrantLabel}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onOpenSameTab(pat)}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Search in Vanity
                  </button>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onNewTabClick?.()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 text-xs whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in New Tab</span>
                  </a>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

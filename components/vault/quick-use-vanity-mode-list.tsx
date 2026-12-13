// components/vault/quick-use-vanity-mode-list.tsx — Multi-mode Vanity pattern selector and quick-use cards for all 12 Vanity types
'use client'

import { useMemo, useState } from 'react'
import { CheckCircle2, ExternalLink, Filter, Sparkles, Wand2 } from 'lucide-react'
import { QUICK_USE_VANITY_MODES, type QuickUseVanityCandidate } from '@/lib/vanity-quick-use'
import type { VanityPatternInput, VanityPatternMode } from '@/lib/vanity-rules'

type FilterView = 'matched' | 'special' | 'all' | VanityPatternMode

interface QuickUseVanityModeListProps {
  candidates: QuickUseVanityCandidate[]
  onOpenSameTab: (pattern: VanityPatternInput) => void
  onOpenNewTab: (pattern: VanityPatternInput) => void
}

const isModeFilter = (v: string): v is FilterView =>
  v === 'matched' || v === 'special' || v === 'all' || QUICK_USE_VANITY_MODES.some((m) => m.value === v)

export const QuickUseVanityModeList = ({
  candidates,
  onOpenSameTab,
  onOpenNewTab,
}: QuickUseVanityModeListProps): React.ReactElement => {
  const [filterView, setFilterView] = useState<FilterView>('matched')
  const specialCount = useMemo(() => candidates.filter((c) => c.isSpecialTrait).length, [candidates])
  const matchedCount = useMemo(() => candidates.filter((c) => c.isAddressMatch).length, [candidates])

  const visibleCandidates = useMemo(() => {
    if (filterView === 'special') return candidates.filter((c) => c.isSpecialTrait)
    if (filterView === 'matched') return candidates.filter((c) => c.isAddressMatch)
    if (filterView === 'all') return candidates
    return candidates.filter((c) => c.mode === filterView)
  }, [candidates, filterView])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterView('matched')}
            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
              filterView === 'matched' ? 'bg-amber-400 text-slate-950 font-semibold' : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700'
            }`}
          >
            Matched in Address ({matchedCount})
          </button>
          {specialCount > 0 && (
            <button
              type="button"
              onClick={() => setFilterView('special')}
              className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                filterView === 'special' ? 'bg-amber-400 text-slate-950 font-semibold' : 'bg-slate-950 text-amber-300 border border-amber-500/40 hover:border-amber-400'
              }`}
            >
              Special Traits ({specialCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => setFilterView('all')}
            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
              filterView === 'all' ? 'bg-sky-400 text-slate-950 font-semibold' : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700'
            }`}
          >
            All 12 Vanity Types ({candidates.length})
          </button>
        </div>

        <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
          <Filter className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <select
            aria-label="Filter by Vanity pattern type"
            value={filterView}
            onChange={(e) => { if (isModeFilter(e.target.value)) setFilterView(e.target.value) }}
            className="min-h-[44px] sm:min-h-0 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-base sm:text-xs text-slate-100 font-mono"
          >
            <option value="matched">All Matched Types ({matchedCount})</option>
            {specialCount > 0 && <option value="special">Special Traits Only ({specialCount})</option>}
            <option value="all">All 12 Vanity Modes ({candidates.length})</option>
            <optgroup label="Vanity Pattern Types">
              {QUICK_USE_VANITY_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label} {candidates.some((c) => c.mode === m.value && c.isAddressMatch) ? '✓' : ''}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>

      <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
        {visibleCandidates.map((cand) => (
          <div
            key={cand.id}
            className={`rounded-xl border p-3 space-y-2 ${
              cand.isSpecialTrait ? 'border-amber-500/40 bg-amber-950/15' : cand.isAddressMatch ? 'border-sky-500/30 bg-slate-900/75' : 'border-slate-800 bg-slate-900/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                {cand.isSpecialTrait ? (
                  <><Wand2 className="w-3.5 h-3.5 text-amber-300" /><span className="text-amber-200">Notable Trait · {cand.modeLabel}</span></>
                ) : cand.isAddressMatch ? (
                  <><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /><span className="text-sky-200">{cand.modeLabel}</span></>
                ) : (
                  <><Sparkles className="w-3.5 h-3.5 text-slate-400" /><span className="text-slate-300">{cand.modeLabel}</span></>
                )}
              </div>
              <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${cand.isSpecialTrait ? 'bg-amber-950/70 border-amber-500/40 text-amber-300' : 'bg-slate-950 border-slate-700 text-sky-300'}`}>
                {cand.badge}
              </span>
            </div>

            <div className="text-xs font-mono text-slate-200 bg-slate-950/80 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="font-semibold text-sky-300">{cand.title}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{cand.description}</div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenSameTab(cand.pattern)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${cand.isSpecialTrait ? 'bg-amber-400 hover:bg-amber-300 text-slate-950' : 'bg-sky-400 hover:bg-sky-300 text-slate-950'}`}
              >
                Open in Vanity
              </button>
              <button
                type="button"
                onClick={() => onOpenNewTab(cand.pattern)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open in New Tab
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

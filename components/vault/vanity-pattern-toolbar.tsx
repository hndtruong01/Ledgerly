// components/vault/vanity-pattern-toolbar.tsx — Phone-first full-list search, mode/group/has-results/invalid/empty filters, view-mode override & compact toggle
'use client'

import React from 'react'
import { Rows3, Search, X } from 'lucide-react'
import { MODE_OPTIONS } from '@/components/vault/vanity-pattern-row'
import {
  DEFAULT_PATTERN_FILTER_STATE, hasActivePatternFilters,
  type PatternFilterCounts, type PatternModeFilter, type VanityPatternFilterState,
} from '@/lib/vanity-pattern-list-helpers'
import type { PatternsViewOverride, ResolvedPatternsViewMode } from '@/lib/vanity-patterns-data'
import type { VanityTargetGroup } from '@/lib/vanity-rules'

const isPatternModeFilter = (v: string): v is PatternModeFilter => v === 'all' || MODE_OPTIONS.some((m) => m.value === v)

export interface VanityPatternToolbarProps {
  filter: VanityPatternFilterState
  counts: PatternFilterCounts
  targetGroups: readonly VanityTargetGroup[]
  compactRows: boolean
  viewOverride: PatternsViewOverride
  resolvedViewMode: ResolvedPatternsViewMode
  disabled?: boolean
  onChangeFilter: (next: VanityPatternFilterState) => void
  onToggleCompactRows: () => void
  onChangeViewOverride: (next: PatternsViewOverride) => void
}

export const VanityPatternToolbar = ({
  filter, counts, targetGroups, compactRows, viewOverride, resolvedViewMode, disabled = false,
  onChangeFilter, onToggleCompactRows, onChangeViewOverride,
}: VanityPatternToolbarProps): React.ReactElement => {
  const activeFilter = hasActivePatternFilters(filter)
  const resultsBtnClass = filter.onlyHasResults
    ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200 font-semibold'
    : counts.withResults > 0 ? 'border-emerald-800/60 bg-slate-900 text-emerald-300 hover:bg-slate-800' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
  const invalidBtnClass = filter.onlyInvalid
    ? 'border-rose-500/70 bg-rose-950/60 text-rose-200 font-semibold'
    : counts.invalid > 0 ? 'border-rose-800/60 bg-slate-900 text-rose-300 hover:bg-slate-800' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
  const emptyBtnClass = filter.onlyEmpty ? 'border-amber-500/70 bg-amber-950/60 text-amber-200 font-semibold' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
  const compactBtnClass = compactRows ? 'border-sky-500/70 bg-sky-950/60 text-sky-200' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'

  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between p-2.5 rounded-md border border-slate-800 bg-slate-950/80 text-xs">
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
        <div className="relative w-full min-w-0 sm:flex-1 sm:min-w-[170px] sm:max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text" value={filter.search} disabled={disabled} aria-label="Search pattern list"
            onChange={(e) => onChangeFilter({ ...filter, search: e.target.value })}
            placeholder="Search prefix, suffix, #label, mode…"
            className="w-full min-h-[44px] sm:min-h-0 pl-8 pr-8 py-1.5 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500"
          />
          {filter.search && (
            <button type="button" onClick={() => onChangeFilter({ ...filter, search: '' })} aria-label="Clear pattern search" className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-slate-100 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <select aria-label="Filter by mode" disabled={disabled} value={filter.mode} onChange={(e) => { if (isPatternModeFilter(e.target.value)) onChangeFilter({ ...filter, mode: e.target.value }) }} className="min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-full sm:max-w-[155px]">
          <option value="all">All modes</option>
          {MODE_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>

        <select aria-label="Filter by target group" disabled={disabled} value={filter.group} onChange={(e) => onChangeFilter({ ...filter, group: e.target.value })} className="min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-full sm:max-w-[155px]">
          <option value="all">All groups</option>
          <option value="ungrouped">Standalone (OR)</option>
          {targetGroups.map((g) => <option key={g.id} value={g.id}>Target: {g.label}</option>)}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-pressed={Boolean(filter.onlyHasResults)} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyHasResults: !filter.onlyHasResults })} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${resultsBtnClass}`}>
          Has results ({counts.withResults})
        </button>
        <button type="button" aria-pressed={filter.onlyInvalid} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyInvalid: !filter.onlyInvalid })} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${invalidBtnClass}`}>
          Invalid ({counts.invalid})
        </button>
        <button type="button" aria-pressed={filter.onlyEmpty} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyEmpty: !filter.onlyEmpty })} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${emptyBtnClass}`}>
          Empty ({counts.empty})
        </button>
        <div role="group" aria-label="Pattern view mode" className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5 text-[11px]">
          {(['auto', 'full', 'summary'] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              disabled={disabled}
              aria-pressed={viewOverride === opt}
              onClick={() => onChangeViewOverride(opt)}
              title={opt === 'auto' ? `Auto (${resolvedViewMode})` : opt}
              className={`min-h-[44px] sm:min-h-0 px-2 sm:px-1.5 py-0.5 rounded font-mono capitalize cursor-pointer ${viewOverride === opt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}
            >
              {opt}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={compactRows} disabled={disabled} onClick={onToggleCompactRows} title="Toggle compact single-line row layout" className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${compactBtnClass}`}>
          <Rows3 className="w-3 h-3" /><span>Compact</span>
        </button>
        {activeFilter && (
          <button type="button" disabled={disabled} onClick={() => onChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] text-sky-300 hover:text-sky-200 whitespace-nowrap shrink-0 cursor-pointer">
            Reset
          </button>
        )}
      </div>
    </div>
  )
}

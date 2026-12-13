// components/vault/vanity-history-filters.tsx — Top totals bar, refresh button, and filter controls for Vanity & Sheet Run History
'use client'

import { History, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { SheetRoutingToggle } from '@/components/vault/sheet-routing-toggle'
import type { VanityStopReason } from '@/lib/vanity-rules'

export type RunSourceFilter = 'all' | 'vanity' | 'wordlist'
export type RunMatchesFilter = 'all' | 'with-matches' | 'no-matches'

export interface VanityHistoryTotals {
  runs: number
  totalAttempts: number
  avgSpeed: number
  totalMatches: number
  totalSaved: number
}

export interface VanityHistoryFiltersProps {
  title?: string
  totalMergedCount: number
  filteredCount: number
  selectedCount: number
  allSelected: boolean
  isRefreshing: boolean
  totals: VanityHistoryTotals
  dateFrom: string
  dateTo: string
  sourceFilter: RunSourceFilter
  reasonFilter: 'all' | VanityStopReason
  matchesFilter: RunMatchesFilter
  searchQuery: string
  onChangeDateFrom: (v: string) => void
  onChangeDateTo: (v: string) => void
  onChangeSourceFilter: (v: RunSourceFilter) => void
  onChangeReasonFilter: (v: 'all' | VanityStopReason) => void
  onChangeMatchesFilter: (v: RunMatchesFilter) => void
  onChangeSearchQuery: (v: string) => void
  onResetFilters: () => void
  onRefresh: () => void
  sheetDates?: readonly string[]
  selectedSheetDate?: string
  onSelectSheetDate?: (date: string) => void
  onToggleSelectAll: () => void
  onDeleteSelected: () => void
  onClearAll: () => void
}

const STOP_REASONS: readonly ('all' | VanityStopReason)[] = [
  'all', 'Target matches reached', 'Time limit reached', 'Attempts limit reached', 'User stop', 'Interrupted by reload',
]

export const VanityHistoryFilters = ({
  title = 'Vanity & Sheet Run History', totalMergedCount, filteredCount, selectedCount, allSelected, isRefreshing, totals,
  dateFrom, dateTo, sourceFilter, reasonFilter, matchesFilter, searchQuery,
  onChangeDateFrom, onChangeDateTo, onChangeSourceFilter, onChangeReasonFilter,
  onChangeMatchesFilter, onChangeSearchQuery, onResetFilters, onRefresh,
  sheetDates = [], selectedSheetDate = '', onSelectSheetDate,
  onToggleSelectAll, onDeleteSelected, onClearAll,
}: VanityHistoryFiltersProps): React.ReactElement => {
  const hasActiveFilters = Boolean(dateFrom || dateTo || sourceFilter !== 'all' || reasonFilter !== 'all' || matchesFilter !== 'all' || searchQuery.trim())
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-sky-400 shrink-0" />
          <div>
            <h2 className="text-base font-semibold text-slate-100">{title} ({totalMergedCount})</h2>
            <p className="text-xs text-slate-400">Merged MongoDB and Google Sheet runs deduped by runId. Expand any run to inspect its wallets.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SheetRoutingToggle compact />
          {sheetDates.length > 0 && onSelectSheetDate && (
            <select value={selectedSheetDate} disabled={isRefreshing} onChange={(e) => onSelectSheetDate(e.target.value)} aria-label="Select Sheet runs date file" className="min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-700 rounded text-slate-100 disabled:opacity-50">
              {sheetDates.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          )}
          <button type="button" onClick={onRefresh} disabled={isRefreshing} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-sky-950/40 border border-sky-700/60 hover:bg-sky-900/50 disabled:opacity-50 rounded cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} /><span>{isRefreshing ? 'Refreshing…' : 'Refresh Runs'}</span>
          </button>
          {filteredCount > 0 && (
            <button type="button" onClick={onToggleSelectAll} className="min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
              {allSelected ? `Deselect all (${selectedCount})` : `Select all (${filteredCount})`}
            </button>
          )}
          {selectedCount > 0 && (
            <button type="button" onClick={onDeleteSelected} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-800/60 hover:bg-rose-900/50 rounded cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" /><span>Delete selected ({selectedCount})</span>
            </button>
          )}
          <button type="button" disabled={totalMergedCount === 0} onClick={onClearAll} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-rose-300 bg-slate-950 border border-slate-800 hover:bg-rose-950/40 disabled:opacity-40 rounded cursor-pointer">
            <Trash2 className="w-3.5 h-3.5" /><span>Clear all</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-md border border-slate-800 bg-slate-950/70 font-mono text-xs">
        <div className="min-w-0"><span className="text-slate-400 block">Total Runs</span><strong className="text-base text-slate-100">{totals.runs.toLocaleString()}</strong></div>
        <div className="min-w-0"><span className="text-slate-400 block">Total Attempts</span><strong className="text-base text-sky-300">{totals.totalAttempts.toLocaleString()}</strong></div>
        <div className="min-w-0"><span className="text-slate-400 block">Average Speed</span><strong className="text-base text-emerald-300">{totals.avgSpeed.toLocaleString()} /s</strong></div>
        <div className="min-w-0"><span className="text-slate-400 block">Matches &amp; Saved</span><strong className="text-base text-amber-300 break-words">{totals.totalMatches.toLocaleString()} found, {totals.totalSaved.toLocaleString()} saved</strong></div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-3 rounded-md border border-slate-800/80 bg-slate-950/50 text-xs font-mono">
        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
          <span>From Date</span>
          <input type="date" value={dateFrom} onChange={(e) => onChangeDateFrom(e.target.value)} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-base sm:text-xs text-slate-100" />
        </label>
        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
          <span>To Date</span>
          <input type="date" value={dateTo} onChange={(e) => onChangeDateTo(e.target.value)} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-base sm:text-xs text-slate-100" />
        </label>
        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
          <span>Source</span>
          <select value={sourceFilter} onChange={(e) => { const v = e.target.value; onChangeSourceFilter(v === 'vanity' || v === 'wordlist' ? v : 'all') }} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-base sm:text-xs text-slate-100">
            <option value="all">All sources</option>
            <option value="vanity">Vanity</option>
            <option value="wordlist">Wordlist</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
          <span>Stop Reason</span>
          <select value={reasonFilter} onChange={(e) => { const found = STOP_REASONS.find((r) => r === e.target.value); onChangeReasonFilter(found ?? 'all') }} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-base sm:text-xs text-slate-100">
            {STOP_REASONS.map((r) => <option key={r} value={r}>{r === 'all' ? 'All stop reasons' : r}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
          <span>Has Matches</span>
          <select value={matchesFilter} onChange={(e) => { const v = e.target.value; onChangeMatchesFilter(v === 'with-matches' || v === 'no-matches' ? v : 'all') }} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-base sm:text-xs text-slate-100">
            <option value="all">All runs</option>
            <option value="with-matches">Has matches (&gt; 0)</option>
            <option value="no-matches">0 matches</option>
          </select>
        </label>
        <div className="flex flex-col gap-1 text-slate-400 min-w-0">
          <span>Pattern / Run ID</span>
          <div className="flex items-center gap-1.5">
            <input type="text" value={searchQuery} onChange={(e) => onChangeSearchQuery(e.target.value)} placeholder="Search pattern or id…" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-base sm:text-xs text-slate-100" />
            {hasActiveFilters && (
              <button type="button" onClick={onResetFilters} title="Reset filters" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center px-2 py-1 text-slate-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer shrink-0">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

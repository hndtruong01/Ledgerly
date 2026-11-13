// components/vault/vanity-history-tab.tsx — Merged MongoDB & Sheet Vanity run history tab with in-memory cache, filters, pagination, and expandable run wallets
'use client'

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { BookmarkPlus, ChevronDown, ChevronRight, RotateCcw, Trash2 } from 'lucide-react'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { VanityHistoryExpandedRow } from '@/components/vault/vanity-history-expanded-row'
import { VanityHistoryFilters, type RunMatchesFilter, type RunSourceFilter } from '@/components/vault/vanity-history-filters'
import { VaultListPagination } from '@/components/vault/vault-list-pagination'
import { getInMemorySheetRuns, loadRunsFromSheetCached, mergeMongoAndSheetRuns, type MergedVanityRunEntry, type SheetRunPayload } from '@/lib/sheets/runs-client'
import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
import type { VanityRunHistoryEntry } from '@/lib/vanity-presets'
import type { VanityStopReason } from '@/lib/vanity-rules'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

type RunHistSortCol = 'time' | 'source' | 'pattern' | 'workers' | 'attempts' | 'duration' | 'speed' | 'reason' | 'matches'
const RUN_HIST_SORT_COLS: readonly RunHistSortCol[] = ['time', 'source', 'pattern', 'workers', 'attempts', 'duration', 'speed', 'reason', 'matches']
const PAGE_SIZE = 20
const HIST_COLUMNS: ReadonlyArray<SortableColumnDef<MergedVanityRunEntry, RunHistSortCol>> = [
  { key: 'time', kind: 'date', defaultDirection: 'desc', getValue: (e) => e.timestamp },
  { key: 'source', kind: 'string', defaultDirection: 'asc', getValue: (e) => e.source },
  { key: 'pattern', kind: 'string', defaultDirection: 'asc', getValue: (e) => e.patternSummary },
  { key: 'workers', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.workerCount },
  { key: 'attempts', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.attempts },
  { key: 'duration', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.durationSec },
  { key: 'speed', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.speed },
  { key: 'reason', kind: 'string', defaultDirection: 'asc', getValue: (e) => e.stopReason },
  { key: 'matches', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.matchCount },
]

interface VanityHistoryTabProps {
  history: VanityRunHistoryEntry[]
  title?: string
  defaultSourceFilter?: RunSourceFilter
  sheetRefreshKey?: number
  sortParam?: string
  onSortParamChange?: (next: string) => void
  onRerunEntry?: (entry: VanityRunHistoryEntry) => void
  onSaveEntryAsPreset?: (entry: VanityRunHistoryEntry) => void
  onDeleteEntry: (id: string) => void
  onClearHistory: () => void
}

export const VanityHistoryTab = ({
  history, title, defaultSourceFilter = 'all', sheetRefreshKey = 0, sortParam, onSortParamChange, onRerunEntry, onSaveEntryAsPreset, onDeleteEntry, onClearHistory,
}: VanityHistoryTabProps): React.ReactElement => {
  const wallets = useWalletStore(selectWallets), trackedAddresses = useWalletStore(selectTrackedAddresses)
  const [sheetRuns, setSheetRuns] = useState<SheetRunPayload[]>(() => getInMemorySheetRuns()), [isRefreshing, setIsRefreshing] = useState<boolean>(false)
  const [dateFrom, setDateFrom] = useState<string>(''), [dateTo, setDateTo] = useState<string>('')
  const [sourceFilter, setSourceFilter] = useState<RunSourceFilter>(defaultSourceFilter), [reasonFilter, setReasonFilter] = useState<'all' | VanityStopReason>('all')
  const [matchesFilter, setMatchesFilter] = useState<RunMatchesFilter>('all'), [searchQuery, setSearchQuery] = useState<string>('')
  const [page, setPage] = useState<number>(1), [expandedRunIds, setExpandedRunIds] = useState<Set<string>>(new Set())
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null), [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const refreshSheetRuns = useCallback(async (force: boolean): Promise<void> => {
    setIsRefreshing(true); try { setSheetRuns(await loadRunsFromSheetCached(force)) } finally { setIsRefreshing(false) }
  }, [])
  useEffect(() => { void refreshSheetRuns(sheetRefreshKey > 0) }, [refreshSheetRuns, sheetRefreshKey])

  const localSavedByRunId = useMemo(() => {
    const counts = new Map<string, Set<string>>(), out = new Map<string, number>()
    const add = (runId: string | undefined, addr: string): void => { if (runId) { const s = counts.get(runId) ?? new Set<string>(); s.add(addr.toLowerCase()); counts.set(runId, s) } }
    for (const w of wallets) { add(w.runId, w.address); add(w.batchId, w.address) }
    for (const t of trackedAddresses) { add(t.runId, t.address); add(t.batchId, t.address) }
    for (const [k, s] of counts.entries()) out.set(k, s.size)
    return out
  }, [wallets, trackedAddresses])

  const mergedRuns = useMemo(() => mergeMongoAndSheetRuns(history, sheetRuns, localSavedByRunId), [history, sheetRuns, localSavedByRunId])
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase(), fromMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00`) : null, toMs = dateTo ? Date.parse(`${dateTo}T23:59:59.999`) : null
    return mergedRuns.filter((item) => {
      const tMs = Date.parse(item.timestamp)
      if ((fromMs !== null && Number.isFinite(fromMs) && tMs < fromMs) || (toMs !== null && Number.isFinite(toMs) && tMs > toMs)) return false
      if ((sourceFilter !== 'all' && item.source !== sourceFilter) || (reasonFilter !== 'all' && item.stopReason !== reasonFilter)) return false
      if ((matchesFilter === 'with-matches' && item.matchCount <= 0) || (matchesFilter === 'no-matches' && item.matchCount > 0)) return false
      return !q || item.patternSummary.toLowerCase().includes(q) || item.mode.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)
    })
  }, [mergedRuns, dateFrom, dateTo, sourceFilter, reasonFilter, matchesFilter, searchQuery])

  const totals = useMemo(() => ({
    runs: filtered.length, totalAttempts: filtered.reduce((s, h) => s + h.attempts, 0),
    avgSpeed: filtered.length > 0 ? Math.round(filtered.reduce((s, h) => s + h.speed, 0) / filtered.length) : 0,
    totalMatches: filtered.reduce((s, h) => s + h.matchCount, 0), totalSaved: filtered.reduce((s, h) => s + h.savedCount, 0),
  }), [filtered])

  const externalSort = useMemo(() => sortParam ? parseSortParam(sortParam, RUN_HIST_SORT_COLS, { column: 'time', direction: 'desc' }) : undefined, [sortParam])
  const { sortedRows, sort: activeSort, toggleSort } = useSortableTable({
    rows: filtered, columns: HIST_COLUMNS, defaultSort: { column: 'time', direction: 'desc' }, externalSort,
    onSortChange: (next) => onSortParamChange?.(serializeSortParam(next)),
  })

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE)), safePage = Math.min(page, totalPages)
  const pagedRows = useMemo(() => sortedRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [sortedRows, safePage])
  const allSelected = sortedRows.length > 0 && sortedRows.every((r) => selectedIds.has(r.id))
  const toggleExpand = (id: string): void => setExpandedRunIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
      <VanityHistoryFilters
        title={title} totalMergedCount={mergedRuns.length} filteredCount={sortedRows.length} selectedCount={selectedIds.size} allSelected={allSelected}
        isRefreshing={isRefreshing} totals={totals} dateFrom={dateFrom} dateTo={dateTo} sourceFilter={sourceFilter} reasonFilter={reasonFilter}
        matchesFilter={matchesFilter} searchQuery={searchQuery} onChangeDateFrom={(v) => { setDateFrom(v); setPage(1) }} onChangeDateTo={(v) => { setDateTo(v); setPage(1) }}
        onChangeSourceFilter={(v) => { setSourceFilter(v); setPage(1) }} onChangeReasonFilter={(v) => { setReasonFilter(v); setPage(1) }}
        onChangeMatchesFilter={(v) => { setMatchesFilter(v); setPage(1) }} onChangeSearchQuery={(v) => { setSearchQuery(v); setPage(1) }}
        onResetFilters={() => { setDateFrom(''); setDateTo(''); setSourceFilter(defaultSourceFilter); setReasonFilter('all'); setMatchesFilter('all'); setSearchQuery(''); setPage(1) }}
        onRefresh={() => void refreshSheetRuns(true)} onToggleSelectAll={() => setSelectedIds(allSelected ? new Set() : new Set(sortedRows.map((r) => r.id)))}
        onDeleteSelected={() => { for (const id of selectedIds) onDeleteEntry(id); setSelectedIds(new Set()) }} onClearAll={() => { setSelectedIds(new Set()); onClearHistory() }}
      />
      {pagedRows.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-md">No runs recorded matching the current filter.</div>
      ) : (
        <div className="overflow-x-auto border border-slate-800 rounded-md">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950 text-slate-400 font-medium">
                <th className="py-2.5 px-2 w-8"><input type="checkbox" aria-label="Select all history rows" checked={allSelected} onChange={() => setSelectedIds(allSelected ? new Set() : new Set(sortedRows.map((r) => r.id)))} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></th>
                <th className="py-2.5 px-2 w-8" />
                <SortableColumnHeader column="time" label="Time" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="source" label="Source" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="pattern" label="Patterns & Mode" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="workers" label="Workers" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="attempts" label="Attempts" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="duration" label="Duration" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="speed" label="Speed" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="reason" label="Stop Reason" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="matches" label="Matches / Saved" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <th className="py-2.5 px-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-mono">
              {pagedRows.map((entry) => {
                const isExpanded = expandedRunIds.has(entry.id)
                return (
                  <Fragment key={entry.id}>
                    <tr className={`hover:bg-slate-900/70 ${selectedIds.has(entry.id) ? 'bg-sky-950/20' : ''}`}>
                      <td className="py-2.5 px-2 w-8"><input type="checkbox" aria-label={`Select run ${entry.patternSummary}`} checked={selectedIds.has(entry.id)} onChange={() => setSelectedIds((prev) => { const n = new Set(prev); if (n.has(entry.id)) n.delete(entry.id); else n.add(entry.id); return n })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></td>
                      <td className="py-2.5 px-2 w-8"><button type="button" onClick={() => toggleExpand(entry.id)} aria-label={`Expand run ${entry.id}`} className="p-1 text-slate-400 hover:text-sky-300 cursor-pointer">{isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}</button></td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap text-slate-300">{new Date(entry.timestamp).toLocaleString()}</td>
                      <td className="py-2.5 px-2.5"><span className={`px-1.5 py-0.5 rounded border text-[10px] uppercase ${entry.source === 'wordlist' ? 'border-purple-700/60 bg-purple-950/40 text-purple-300' : 'border-sky-700/60 bg-sky-950/40 text-sky-300'}`}>{entry.source}</span></td>
                      <td className="py-2.5 px-2.5"><button type="button" onClick={() => toggleExpand(entry.id)} className="text-slate-100 font-semibold hover:text-sky-300 text-left cursor-pointer">{entry.patternSummary}</button><div className="text-[10px] text-slate-400">Mode: {entry.mode} · ID: {entry.id}</div></td>
                      <td className="py-2.5 px-2.5 text-slate-300">{entry.workerCount}</td>
                      <td className="py-2.5 px-2.5 text-slate-200 tabular-nums">{entry.attempts.toLocaleString()}</td>
                      <td className="py-2.5 px-2.5 text-slate-300 tabular-nums">{entry.durationSec.toFixed(2)}s</td>
                      <td className="py-2.5 px-2.5 text-sky-300 tabular-nums">{entry.speed.toLocaleString()} /s</td>
                      <td className="py-2.5 px-2.5"><span className={`px-2 py-0.5 rounded border text-[11px] ${entry.interrupted ? 'bg-rose-950/60 border-rose-700/60 text-rose-300' : 'bg-slate-950 border-slate-800 text-amber-300'}`}>{entry.stopReason}</span></td>
                      <td className="py-2.5 px-2.5"><span className={entry.matchCount > 0 && entry.savedCount === 0 ? 'text-amber-300 font-semibold' : 'text-emerald-300 font-semibold'}>{entry.matchCount} found, {entry.savedCount} saved</span></td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap"><div className="inline-flex items-center justify-end gap-1.5 font-sans">{onRerunEntry && <button type="button" onClick={() => onRerunEntry(entry)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"><RotateCcw className="w-3 h-3" /><span>Re-run</span></button>}{onSaveEntryAsPreset && <button type="button" onClick={() => { onSaveEntryAsPreset(entry); setSavedNoticeId(entry.id); setTimeout(() => setSavedNoticeId(null), 1800) }} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-sky-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"><BookmarkPlus className="w-3 h-3" /><span>{savedNoticeId === entry.id ? 'Saved!' : 'Save as preset'}</span></button>}<button type="button" onClick={() => onDeleteEntry(entry.id)} className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer" title="Delete run"><Trash2 className="w-3.5 h-3.5" /></button></div></td>
                    </tr>
                    {isExpanded && <tr><td colSpan={12} className="p-0"><VanityHistoryExpandedRow run={entry} /></td></tr>}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          <VaultListPagination page={safePage} totalPages={totalPages} pageSize={PAGE_SIZE} onPrev={() => setPage((p) => Math.max(1, p - 1))} onNext={() => setPage((p) => Math.min(totalPages, p + 1))} />
        </div>
      )}
    </section>
  )
}

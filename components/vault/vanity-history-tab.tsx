// components/vault/vanity-history-tab.tsx — Merged MongoDB & Sheet Vanity run history tab with in-memory cache, filters, pagination, and expandable run wallets
'use client'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookmarkPlus, CheckCircle2, ChevronDown, ChevronRight, RotateCcw, Trash2 } from 'lucide-react'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { PlainBulkDeleteConfirm } from '@/components/vault/plain-bulk-delete-confirm'
import { VanityHistoryExpandedRow } from '@/components/vault/vanity-history-expanded-row'
import { VanityHistoryFilters, type RunMatchesFilter, type RunSourceFilter } from '@/components/vault/vanity-history-filters'
import { VaultListPagination } from '@/components/vault/vault-list-pagination'
import { needsDeleteConfirmation } from '@/lib/delete-confirmation'
import { getInMemorySheetRuns, getSheetRunsMeta, loadRunsFromSheetCached, markRunsDeletedInCache, mergeMongoAndSheetRuns, type MergedVanityRunEntry, type SheetRunPayload } from '@/lib/sheets/runs-client'
import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
import type { VanityRunHistoryEntry } from '@/lib/vanity-presets'
import type { VanityStopReason } from '@/lib/vanity-rules'
import { formatVietnamDisplayDateTime } from '@/lib/vietnam-time'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

type RunHistSortCol = 'time' | 'source' | 'pattern' | 'workers' | 'attempts' | 'duration' | 'speed' | 'reason' | 'matches'
const RUN_HIST_SORT_COLS: readonly RunHistSortCol[] = ['time', 'source', 'pattern', 'workers', 'attempts', 'duration', 'speed', 'reason', 'matches']
const PAGE_SIZE = 20
const HIST_COLUMNS: ReadonlyArray<SortableColumnDef<MergedVanityRunEntry, RunHistSortCol>> = [
  { key: 'time', kind: 'date', defaultDirection: 'desc', getValue: (e) => e.timestamp }, { key: 'source', kind: 'string', defaultDirection: 'asc', getValue: (e) => e.source },
  { key: 'pattern', kind: 'string', defaultDirection: 'asc', getValue: (e) => e.patternSummary }, { key: 'workers', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.workerCount },
  { key: 'attempts', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.attempts }, { key: 'duration', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.durationSec },
  { key: 'speed', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.speed }, { key: 'reason', kind: 'string', defaultDirection: 'asc', getValue: (e) => e.stopReason },
  { key: 'matches', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.matchCount },
]

interface VanityHistoryTabProps {
  history: VanityRunHistoryEntry[]; title?: string; defaultSourceFilter?: RunSourceFilter; sheetRefreshKey?: number; autoLoadSheet?: boolean
  sortParam?: string; onSortParamChange?: (next: string) => void; onRerunEntry?: (entry: VanityRunHistoryEntry) => void
  onSaveEntryAsPreset?: (entry: VanityRunHistoryEntry) => void; onDeleteEntry: (id: string) => void; onClearHistory: () => void
}

export const VanityHistoryTab = ({
  history, title, defaultSourceFilter = 'all', sheetRefreshKey = 0, autoLoadSheet = false, sortParam, onSortParamChange, onRerunEntry, onSaveEntryAsPreset, onDeleteEntry, onClearHistory,
}: VanityHistoryTabProps): React.ReactElement => {
  const wallets = useWalletStore(selectWallets), trackedAddresses = useWalletStore(selectTrackedAddresses)
  const [sheetRuns, setSheetRuns] = useState<SheetRunPayload[]>(() => getInMemorySheetRuns()), [isRefreshing, setIsRefreshing] = useState<boolean>(false)
  const [sheetDates, setSheetDates] = useState<string[]>(() => getSheetRunsMeta().availableDates), [selectedSheetDate, setSelectedSheetDate] = useState<string>(() => getSheetRunsMeta().activeDate ?? '')
  const [dateFrom, setDateFrom] = useState<string>(''), [dateTo, setDateTo] = useState<string>('')
  const [sourceFilter, setSourceFilter] = useState<RunSourceFilter>(defaultSourceFilter), [reasonFilter, setReasonFilter] = useState<'all' | VanityStopReason>('all')
  const [matchesFilter, setMatchesFilter] = useState<RunMatchesFilter>('all'), [searchQuery, setSearchQuery] = useState<string>('')
  const [page, setPage] = useState<number>(1), [expandedRunIds, setExpandedRunIds] = useState<Set<string>>(new Set())
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null), [deleteNotice, setDeleteNotice] = useState<string | null>(null), [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [pendingBulkDelete, setPendingBulkDelete] = useState<{ clearAll: boolean; count: number } | null>(null)
  const selectedSheetDateRef = useRef<string>(selectedSheetDate); selectedSheetDateRef.current = selectedSheetDate

  const refreshSheetRuns = useCallback(async (force: boolean, targetDate?: string): Promise<void> => {
    setIsRefreshing(true)
    try {
      const dateArg = targetDate ?? selectedSheetDateRef.current
      setSheetRuns(await loadRunsFromSheetCached({ ...(dateArg ? { date: dateArg } : {}), forceRefresh: force }))
      const meta = getSheetRunsMeta()
      setSheetDates(meta.availableDates); setSelectedSheetDate(meta.activeDate ?? dateArg ?? '')
    } finally { setIsRefreshing(false) }
  }, [])
  useEffect(() => { if (autoLoadSheet) void refreshSheetRuns(sheetRefreshKey > 0) }, [autoLoadSheet, sheetRefreshKey, refreshSheetRuns])
  useEffect(() => { if (!deleteNotice) return; const t = setTimeout(() => setDeleteNotice(null), 2500); return () => clearTimeout(t) }, [deleteNotice])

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
    const q = searchQuery.trim().toLowerCase(), fromMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00+07:00`) : null, toMs = dateTo ? Date.parse(`${dateTo}T23:59:59.999+07:00`) : null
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
  const handleRemoveRuns = (ids: readonly string[], clearAll = false): void => {
    const targetIds = clearAll ? mergedRuns.map((r) => r.id) : [...ids]
    markRunsDeletedInCache(targetIds)
    const idSet = new Set(targetIds)
    setSheetRuns((prev) => clearAll ? [] : prev.filter((r) => !idSet.has(r.runId)))
    setSelectedIds((prev) => clearAll ? new Set() : new Set(Array.from(prev).filter((x) => !idSet.has(x))))
    setExpandedRunIds((prev) => clearAll ? new Set() : new Set(Array.from(prev).filter((x) => !idSet.has(x))))
    if (clearAll) onClearHistory(); else for (const id of targetIds) onDeleteEntry(id)
    setDeleteNotice(clearAll ? 'Cleared all run history' : targetIds.length === 1 ? `Deleted run ${targetIds[0]}` : `Deleted ${targetIds.length} runs`)
  }

  return (
    <section className="p-3.5 sm:p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
      <PlainBulkDeleteConfirm
        open={Boolean(pendingBulkDelete)}
        count={pendingBulkDelete?.count ?? 0}
        itemLabel={pendingBulkDelete?.clearAll ? 'run history entries' : 'selected run history entries'}
        onCancel={() => setPendingBulkDelete(null)}
        onConfirm={() => { if (!pendingBulkDelete) return; const act = pendingBulkDelete; setPendingBulkDelete(null); handleRemoveRuns(act.clearAll ? [] : Array.from(selectedIds), act.clearAll) }}
      />
      <VanityHistoryFilters
        title={title} totalMergedCount={mergedRuns.length} filteredCount={sortedRows.length} selectedCount={selectedIds.size} allSelected={allSelected} isRefreshing={isRefreshing}
        totals={totals} dateFrom={dateFrom} dateTo={dateTo} sourceFilter={sourceFilter} reasonFilter={reasonFilter} matchesFilter={matchesFilter} searchQuery={searchQuery}
        onChangeDateFrom={(v) => { setDateFrom(v); setPage(1) }} onChangeDateTo={(v) => { setDateTo(v); setPage(1) }} onChangeSourceFilter={(v) => { setSourceFilter(v); setPage(1) }}
        onChangeReasonFilter={(v) => { setReasonFilter(v); setPage(1) }} onChangeMatchesFilter={(v) => { setMatchesFilter(v); setPage(1) }} onChangeSearchQuery={(v) => { setSearchQuery(v); setPage(1) }}
        onResetFilters={() => { setDateFrom(''); setDateTo(''); setSourceFilter(defaultSourceFilter); setReasonFilter('all'); setMatchesFilter('all'); setSearchQuery(''); setPage(1) }}
        sheetDates={sheetDates} selectedSheetDate={selectedSheetDate} onSelectSheetDate={(d) => { setSelectedSheetDate(d); void refreshSheetRuns(false, d) }}
        onRefresh={() => void refreshSheetRuns(true)} onToggleSelectAll={() => setSelectedIds(allSelected ? new Set() : new Set(sortedRows.map((r) => r.id)))}
        onDeleteSelected={() => { if (needsDeleteConfirmation(selectedIds.size)) setPendingBulkDelete({ clearAll: false, count: selectedIds.size }); else handleRemoveRuns(Array.from(selectedIds)) }}
        onClearAll={() => { if (needsDeleteConfirmation(mergedRuns.length)) setPendingBulkDelete({ clearAll: true, count: mergedRuns.length }); else handleRemoveRuns([], true) }}
      />
      {deleteNotice && (
        <div role="status" aria-live="polite" className="px-3.5 py-2 rounded-md border border-emerald-500/40 bg-emerald-950/30 text-xs font-mono text-emerald-200 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" /><span>{deleteNotice}</span></span>
          <button type="button" onClick={() => setDeleteNotice(null)} className="text-slate-400 hover:text-white cursor-pointer">Dismiss</button>
        </div>
      )}
      {pagedRows.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-md">No runs recorded matching the current filter.</div>
      ) : (
        <div className="overflow-x-auto border border-slate-800 rounded-md">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950 text-slate-400 font-medium">
                <th className="py-2.5 px-2 w-8"><input type="checkbox" aria-label="Select all history rows" checked={allSelected} onChange={() => setSelectedIds(allSelected ? new Set() : new Set(sortedRows.map((r) => r.id)))} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></th><th className="py-2.5 px-2 w-8" />
                <SortableColumnHeader column="time" label="Time" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" /><SortableColumnHeader column="source" label="Source" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="pattern" label="Patterns & Mode" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" /><SortableColumnHeader column="workers" label="Workers" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="attempts" label="Attempts" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" /><SortableColumnHeader column="duration" label="Duration" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="speed" label="Speed" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" /><SortableColumnHeader column="reason" label="Stop Reason" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" />
                <SortableColumnHeader column="matches" label="Matches / Saved" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2.5" /><th className="py-2.5 px-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-mono">
              {pagedRows.map((entry) => (
                <Fragment key={entry.id}>
                  <tr className={`hover:bg-slate-900/70 ${selectedIds.has(entry.id) ? 'bg-sky-950/20' : ''}`}>
                    <td className="py-2.5 px-2 w-8"><input type="checkbox" aria-label={`Select run ${entry.patternSummary}`} checked={selectedIds.has(entry.id)} onChange={() => setSelectedIds((prev) => { const n = new Set(prev); if (n.has(entry.id)) n.delete(entry.id); else n.add(entry.id); return n })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></td>
                    <td className="py-2.5 px-2 w-8"><button type="button" onClick={() => toggleExpand(entry.id)} aria-label={`Expand run ${entry.id}`} className="p-1 text-slate-400 hover:text-sky-300 cursor-pointer">{expandedRunIds.has(entry.id) ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}</button></td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap text-slate-300" title={entry.timestamp}>{formatVietnamDisplayDateTime(entry.timestamp)}</td>
                    <td className="py-2.5 px-2.5"><span className={`px-1.5 py-0.5 rounded border text-[10px] uppercase ${entry.source === 'wordlist' ? 'border-purple-700/60 bg-purple-950/40 text-purple-300' : 'border-sky-700/60 bg-sky-950/40 text-sky-300'}`}>{entry.source}</span></td>
                    <td className="py-2.5 px-2.5"><button type="button" onClick={() => toggleExpand(entry.id)} className="text-slate-100 font-semibold hover:text-sky-300 text-left cursor-pointer">{entry.patternSummary}</button><div className="text-[10px] text-slate-400">Mode: {entry.mode}{entry.seedWordCount ? ` (${entry.seedWordCount}w)` : ''} · ID: {entry.id}</div></td>
                    <td className="py-2.5 px-2.5 text-slate-300">{entry.workerCount}</td>
                    <td className="py-2.5 px-2.5 text-slate-200 tabular-nums">{entry.attempts.toLocaleString()}</td>
                    <td className="py-2.5 px-2.5 text-slate-300 tabular-nums">{entry.durationSec.toFixed(2)}s</td>
                    <td className="py-2.5 px-2.5 text-sky-300 tabular-nums">{entry.speed.toLocaleString()} /s</td>
                    <td className="py-2.5 px-2.5"><span className={`px-2 py-0.5 rounded border text-[11px] ${entry.interrupted ? 'bg-rose-950/60 border-rose-700/60 text-rose-300' : 'bg-slate-950 border-slate-800 text-amber-300'}`}>{entry.stopReason}</span></td>
                    <td className="py-2.5 px-2.5"><span className={entry.matchCount > 0 && entry.savedCount === 0 ? 'text-amber-300 font-semibold' : 'text-emerald-300 font-semibold'}>{entry.matchCount} found, {entry.savedCount} saved</span></td>
                    <td className="py-2.5 px-2.5 text-right whitespace-nowrap"><div className="inline-flex items-center justify-end gap-1.5 font-sans">{onRerunEntry && <button type="button" onClick={() => onRerunEntry(entry)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"><RotateCcw className="w-3 h-3" /><span>Re-run</span></button>}{onSaveEntryAsPreset && <button type="button" onClick={() => { onSaveEntryAsPreset(entry); setSavedNoticeId(entry.id); setTimeout(() => setSavedNoticeId(null), 1800) }} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] text-sky-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"><BookmarkPlus className="w-3 h-3" /><span>{savedNoticeId === entry.id ? 'Saved!' : 'Save preset'}</span></button>}<button type="button" onClick={(e) => { e.stopPropagation(); handleRemoveRuns([entry.id]) }} aria-label={`Delete run ${entry.id}`} title="Delete run" className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-medium text-rose-300 bg-rose-950/30 border border-rose-800/60 hover:bg-rose-900/50 rounded cursor-pointer"><Trash2 className="w-3 h-3" /><span>Delete</span></button></div></td>
                  </tr>
                  {expandedRunIds.has(entry.id) && <tr><td colSpan={12} className="p-0"><VanityHistoryExpandedRow run={entry} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
          <VaultListPagination page={safePage} totalPages={totalPages} pageSize={PAGE_SIZE} onPrev={() => setPage((p) => Math.max(1, p - 1))} onNext={() => setPage((p) => Math.min(totalPages, p + 1))} />
        </div>
      )}
    </section>
  )
}

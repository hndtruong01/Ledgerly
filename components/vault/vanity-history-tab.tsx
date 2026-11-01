// components/vault/vanity-history-tab.tsx — Vanity run history tab (max 50, no keys/addresses) with totals, filters, Re-run, and Save as preset
'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { BookmarkPlus, ExternalLink, History, RotateCcw, Trash2 } from 'lucide-react'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
import { MAX_HISTORY_ENTRIES, type VanityRunHistoryEntry } from '@/lib/vanity-presets'
import type { VanityStopReason } from '@/lib/vanity-rules'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

type RunHistSortCol = 'time' | 'pattern' | 'workers' | 'attempts' | 'duration' | 'speed' | 'reason' | 'matches'
const RUN_HIST_SORT_COLS: readonly RunHistSortCol[] = ['time', 'pattern', 'workers', 'attempts', 'duration', 'speed', 'reason', 'matches']

interface VanityHistoryTabProps {
  history: VanityRunHistoryEntry[]
  sortParam?: string
  onSortParamChange?: (next: string) => void
  onRerunEntry: (entry: VanityRunHistoryEntry) => void
  onSaveEntryAsPreset: (entry: VanityRunHistoryEntry) => void
  onDeleteEntry: (id: string) => void
  onClearHistory: () => void
}

export const VanityHistoryTab = ({
  history, sortParam, onSortParamChange, onRerunEntry, onSaveEntryAsPreset, onDeleteEntry, onClearHistory,
}: VanityHistoryTabProps): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const [reasonFilter, setReasonFilter] = useState<'all' | VanityStopReason>('all')
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const savedCountByRunId = useMemo(() => {
    const counts = new Map<string, Set<string>>()
    const addAddr = (runId: string | undefined, addr: string): void => {
      if (!runId) return
      const cur = counts.get(runId) ?? new Set<string>()
      cur.add(addr.toLowerCase())
      counts.set(runId, cur)
    }
    for (const w of wallets) { addAddr(w.runId, w.address); addAddr(w.batchId, w.address) }
    for (const t of trackedAddresses) { addAddr(t.runId, t.address); addAddr(t.batchId, t.address) }
    const result = new Map<string, number>()
    for (const [k, set] of counts.entries()) result.set(k, set.size)
    return result
  }, [wallets, trackedAddresses])

  const totals = useMemo(() => {
    const runs = history.length
    const totalAttempts = history.reduce((sum, h) => sum + h.attempts, 0)
    const avgSpeed = runs > 0 ? Math.round(history.reduce((sum, h) => sum + h.speed, 0) / runs) : 0
    return { runs, totalAttempts, avgSpeed }
  }, [history])

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return history.filter((item) => {
      if (reasonFilter !== 'all' && item.stopReason !== reasonFilter) return false
      if (q && !item.patternSummary.toLowerCase().includes(q) && !item.mode.toLowerCase().includes(q)) return false
      return true
    })
  }, [history, reasonFilter, searchQuery])

  const histColumns = useMemo<ReadonlyArray<SortableColumnDef<VanityRunHistoryEntry, RunHistSortCol>>>(() => [
    { key: 'time', kind: 'date', defaultDirection: 'desc', getValue: (e) => e.timestamp },
    { key: 'pattern', kind: 'string', defaultDirection: 'asc', getValue: (e) => e.patternSummary },
    { key: 'workers', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.workerCount },
    { key: 'attempts', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.attempts },
    { key: 'duration', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.durationMs },
    { key: 'speed', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.speed },
    { key: 'reason', kind: 'string', defaultDirection: 'asc', getValue: (e) => e.stopReason },
    { key: 'matches', kind: 'number', defaultDirection: 'desc', getValue: (e) => e.matchCount },
  ], [])

  const externalSort = useMemo(() => sortParam ? parseSortParam(sortParam, RUN_HIST_SORT_COLS, { column: 'time', direction: 'desc' }) : undefined, [sortParam])
  const { sortedRows, sort: activeSort, toggleSort } = useSortableTable({
    rows: filtered,
    columns: histColumns,
    defaultSort: { column: 'time', direction: 'desc' },
    externalSort,
    onSortChange: (next) => onSortParamChange?.(serializeSortParam(next)),
  })

  const allSelected = sortedRows.length > 0 && sortedRows.every((r) => selectedIds.has(r.id))
  const handleToggleSelectAll = (): void => {
    setSelectedIds(allSelected ? new Set() : new Set(sortedRows.map((r) => r.id)))
  }
  const handleDeleteSelected = (): void => {
    for (const id of selectedIds) onDeleteEntry(id)
    setSelectedIds(new Set())
  }

  return (
    <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-sky-400 shrink-0" />
          <div>
            <h2 className="text-base font-semibold text-slate-100">Vanity Run History ({history.length}/{MAX_HISTORY_ENTRIES})</h2>
            <p className="text-xs text-slate-400">MongoDB &amp; offline-cached run metrics (time, patterns, mode, workers, attempts, duration, speed, stop reason, matches). Never stores addresses or keys.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sortedRows.length > 0 && (
            <button type="button" onClick={handleToggleSelectAll} className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
              {allSelected ? `Deselect all (${selectedIds.size})` : `Select all (${sortedRows.length})`}
            </button>
          )}
          {selectedIds.size > 0 && (
            <button type="button" onClick={handleDeleteSelected} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-800/60 hover:bg-rose-900/50 rounded cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" /><span>Delete selected ({selectedIds.size})</span>
            </button>
          )}
          <button type="button" disabled={history.length === 0} onClick={() => { setSelectedIds(new Set()); onClearHistory() }} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 bg-slate-950 border border-slate-800 hover:bg-rose-950/40 disabled:opacity-40 rounded cursor-pointer">
            <Trash2 className="w-3.5 h-3.5" /><span>Clear all</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-md border border-slate-800 bg-slate-950/70 font-mono text-xs">
        <div><span className="text-slate-400 block">Total Runs</span><strong className="text-base text-slate-100">{totals.runs.toLocaleString()}</strong></div>
        <div><span className="text-slate-400 block">Total Attempts</span><strong className="text-base text-sky-300">{totals.totalAttempts.toLocaleString()}</strong></div>
        <div><span className="text-slate-400 block">Average Speed</span><strong className="text-base text-emerald-300">{totals.avgSpeed.toLocaleString()} /s</strong></div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'Target matches reached', 'Time limit reached', 'Attempts limit reached', 'User stop', 'Interrupted by reload'] as const).map((r) => (
            <button key={r} type="button" onClick={() => setReasonFilter(r)} className={`px-2.5 py-1 text-xs font-mono rounded border cursor-pointer ${reasonFilter === r ? 'bg-sky-400 text-slate-950 border-sky-400 font-semibold' : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-900'}`}>
              {r === 'all' ? 'All reasons' : r}
            </button>
          ))}
        </div>
        <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Filter by pattern or mode…" className="w-60 px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
      </div>

      {sortedRows.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-md">
          No vanity runs recorded matching the current filter.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-800 rounded-md">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950 text-slate-400 font-medium">
                <th className="py-2.5 px-2.5 w-8">
                  <input type="checkbox" aria-label="Select all history rows" checked={allSelected} onChange={handleToggleSelectAll} title="Select all rows" className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
                </th>
                <SortableColumnHeader column="time" label="Time" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="pattern" label="Patterns & Mode" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="workers" label="Workers" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="attempts" label="Attempts" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="duration" label="Duration" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="speed" label="Speed" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="reason" label="Stop Reason" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                <SortableColumnHeader column="matches" label="Matches" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-mono">
              {sortedRows.map((entry) => {
                const savedCount = savedCountByRunId.get(entry.id) ?? 0
                return (
                <tr key={entry.id} className={`hover:bg-slate-900/70 ${selectedIds.has(entry.id) ? 'bg-sky-950/20' : ''}`}>
                  <td className="py-2.5 px-2.5 w-8">
                    <input type="checkbox" aria-label={`Select run ${entry.patternSummary}`} checked={selectedIds.has(entry.id)} onChange={() => setSelectedIds((prev) => { const n = new Set(prev); if (n.has(entry.id)) n.delete(entry.id); else n.add(entry.id); return n })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-slate-300">{new Date(entry.timestamp).toLocaleString()}</td>
                  <td className="py-2.5 px-3">
                    <div className="text-slate-100 font-semibold">{entry.patternSummary}</div>
                    <div className="text-[10px] text-slate-400">Mode: {entry.mode} · Stop: {entry.stopMode}</div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-300">{entry.workerCount}</td>
                  <td className="py-2.5 px-3 text-slate-200 tabular-nums">{entry.attempts.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-slate-300 tabular-nums">{(entry.durationMs / 1000).toFixed(2)}s</td>
                  <td className="py-2.5 px-3 text-sky-300 tabular-nums">{entry.speed.toLocaleString()} /s</td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded border text-[11px] ${entry.interrupted ? 'bg-rose-950/60 border-rose-700/60 text-rose-300' : 'bg-slate-950 border-slate-800 text-amber-300'}`}>
                      {entry.stopReason}{entry.interrupted && entry.stopReason !== 'Interrupted by reload' ? ' (Interrupted)' : ''}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="text-emerald-300 font-semibold">{entry.matchCount} found</div>
                    {savedCount > 0 ? (
                      <Link href={`/wallets?v=1&runId=${encodeURIComponent(entry.id)}`} className="inline-flex items-center gap-1 mt-0.5 text-[11px] font-sans text-sky-400 hover:text-sky-300 underline underline-offset-2">
                        <span>View {savedCount} wallet{savedCount === 1 ? '' : 's'} saved from this run</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </Link>
                    ) : (
                      <span className="block mt-0.5 text-[11px] font-sans text-slate-500">0 wallets saved</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5 font-sans">
                      <button type="button" onClick={() => onRerunEntry(entry)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer">
                        <RotateCcw className="w-3 h-3" /><span>Re-run</span>
                      </button>
                      <button type="button" onClick={() => { onSaveEntryAsPreset(entry); setSavedNoticeId(entry.id); setTimeout(() => setSavedNoticeId(null), 1800) }} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-sky-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
                        <BookmarkPlus className="w-3 h-3" /><span>{savedNoticeId === entry.id ? 'Saved!' : 'Save as preset'}</span>
                      </button>
                      <button type="button" onClick={() => onDeleteEntry(entry.id)} className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer" title="Delete run">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

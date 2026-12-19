// components/vault/partial-key-recovery-history-panel.tsx — Searchable Key Recovery history panel with opt-in local template toggle and sync controls
'use client'

import React, { useMemo, useState } from 'react'
import { History, Play, RefreshCw, RotateCcw, Search, Trash2, AlertTriangle } from 'lucide-react'
import {
  filterRecoveryHistory, isRecordResumable,
  type RecoveryHistoryFilter, type RecoveryHistoryRecord, type RecoveryHistorySyncState,
} from '@/lib/partial-key-recovery'

export interface PartialKeyRecoveryHistoryPanelProps {
  readonly history: readonly RecoveryHistoryRecord[]
  readonly saveTemplatesLocally: boolean
  readonly syncState: RecoveryHistorySyncState
  readonly syncError: string | null
  readonly isLoadingRemote: boolean
  readonly notice: string | null
  readonly disabled: boolean
  readonly onToggleSaveTemplates: (enabled: boolean) => void
  readonly onSyncNow: () => void
  readonly onResumeRecord: (record: RecoveryHistoryRecord) => void
  readonly onLoadRerunRecord: (record: RecoveryHistoryRecord) => void
  readonly onDeleteRecord: (id: string) => void
  readonly hasLocalTemplate: (signature: string) => boolean
}

const FILTERS: ReadonlyArray<{ id: RecoveryHistoryFilter; label: string }> = [
  { id: 'all', label: 'All' }, { id: 'resumable', label: 'Resumable' },
  { id: 'linear', label: 'Linear' }, { id: 'bsgs', label: 'BSGS' }, { id: 'kangaroo', label: 'Kangaroo' },
]

const STATUS_META: Record<RecoveryHistoryRecord['status'], { label: string; cls: string }> = {
  running: { label: 'Running', cls: 'text-sky-300' },
  paused: { label: 'Paused', cls: 'text-amber-300' },
  stopped: { label: 'Stopped', cls: 'text-slate-300' },
  finished: { label: 'Finished', cls: 'text-emerald-300' },
  matched: { label: 'Match Found', cls: 'text-emerald-400' },
}

const formatTimestamp = (iso: string): string => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().replace('T', ' ').slice(0, 16)
}

export const PartialKeyRecoveryHistoryPanel = ({
  history, saveTemplatesLocally, syncState, syncError, isLoadingRemote, notice,
  disabled, onToggleSaveTemplates, onSyncNow, onResumeRecord, onLoadRerunRecord,
  onDeleteRecord, hasLocalTemplate,
}: PartialKeyRecoveryHistoryPanelProps): React.ReactElement => {
  const [filter, setFilter] = useState<RecoveryHistoryFilter>('all')
  const [query, setQuery] = useState<string>('')
  const visible = useMemo(() => filterRecoveryHistory(history, filter, query), [history, filter, query])

  return (
    <section aria-label="Key Recovery Run History" className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2 text-xs">
          <History className="w-4 h-4 text-sky-400 shrink-0" />
          <h3 className="font-semibold text-slate-100">Run History &amp; Checkpoints</h3>
          <span className="font-mono tabular-nums text-slate-400">({history.length})</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          {syncState === 'offline' && <span className="text-amber-300">{syncError ?? 'Sync offline · saved locally'}</span>}
          {syncState === 'synced' && <span className="text-emerald-400">Synced</span>}
          {syncState === 'syncing' && <span className="text-sky-300">Syncing…</span>}
          <button
            type="button"
            onClick={onSyncNow}
            disabled={syncState === 'syncing'}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-slate-200 bg-slate-950 border border-slate-800 hover:border-slate-600 disabled:opacity-50 rounded-md cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
            <span>Sync Now</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-slate-800/70">
        <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none min-h-[36px]">
          <input
            type="checkbox"
            checked={saveTemplatesLocally}
            onChange={(e) => onToggleSaveTemplates(e.target.checked)}
            className="w-4 h-4 accent-sky-400 cursor-pointer"
          />
          <span className="font-medium">Save template on this device</span>
        </label>
        <p className="inline-flex items-center gap-1.5 text-[11px] font-mono text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Known key characters stay in browser storage only and never sync to the server. Turning off clears cached templates immediately.</span>
        </p>
      </div>

      {notice && <p role="status" className="text-[11px] font-mono text-emerald-300">{notice}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filter recovery runs">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`min-h-[44px] sm:min-h-[32px] px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                filter === f.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-slate-100 bg-slate-950 border border-slate-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative flex-1 sm:flex-none sm:w-64 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search preview, address, offset…"
            aria-label="Search recovery run history"
            className="w-full min-h-[44px] sm:min-h-[34px] pl-8 pr-2.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 focus:border-sky-400 rounded-md text-slate-100 placeholder:text-slate-500 outline-none"
          />
        </div>
      </div>

      {isLoadingRemote && history.length === 0 ? (
        <div className="space-y-2 py-2" aria-label="Loading recovery history">
          {[0, 1].map((i) => <div key={i} className="h-10 rounded bg-slate-800/50 animate-pulse" />)}
        </div>
      ) : visible.length === 0 ? (
        <p className="text-xs font-mono text-slate-400 py-4 text-center">
          {history.length === 0
            ? 'No recovery runs recorded yet. Start a search to save progress and history.'
            : 'No runs match the current filter or search.'}
        </p>
      ) : (
        <div className="divide-y divide-slate-800/80 border-t border-slate-800/80 max-h-80 overflow-y-auto">
          {visible.map((run) => {
            const st = STATUS_META[run.status]
            const resumable = isRecordResumable(run)
            const localTpl = hasLocalTemplate(run.templateSignature)
            return (
              <div key={run.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5 min-w-0 font-mono tabular-nums">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span className={`font-semibold ${st.cls}`}>{st.label}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-200">
                      {run.engineMode === 'kangaroo' ? 'Kangaroo' : run.engineMode === 'bsgs' ? 'BSGS' : 'Linear'}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400">{run.granularity}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-300">
                      {run.engineMode === 'kangaroo'
                        ? `${run.testedCount.toLocaleString()} jumps · ${run.kangarooMeta?.dpCount ?? 0} DPs`
                        : run.engineMode === 'bsgs'
                          ? `${run.bsgsMeta?.babySteps?.toLocaleString() ?? run.testedCount.toLocaleString()} baby · ${((run.bsgsMeta?.estMemoryKb ?? 0) / 1024).toFixed(2)} MB`
                          : run.overallNextStartIndex !== null ? `Next ${run.overallNextStartIndex}` : 'Complete'}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400">{formatTimestamp(run.updatedAt)}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className={run.source === 'synced' ? 'text-emerald-400' : 'text-slate-400'}>
                      {run.source === 'synced' ? 'Synced' : 'Local'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">
                    {run.maskedPreview}
                    {run.targetAddress ? ` · ${run.targetAddress.slice(0, 10)}…` : ''}
                    {!localTpl && saveTemplatesLocally ? ' · paste template to load' : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {resumable && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onResumeRecord(run)}
                      className="min-h-[44px] sm:min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-200 bg-emerald-950/40 border border-emerald-500/40 hover:bg-emerald-900/40 disabled:opacity-40 rounded cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3 h-3" />
                      <span>Resume</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={disabled || !localTpl}
                    onClick={() => onLoadRerunRecord(run)}
                    title={localTpl ? 'Load saved template & re-run from 0' : 'Enable local template saving to re-run without retyping'}
                    className="min-h-[44px] sm:min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-200 bg-slate-950 border border-slate-800 hover:border-slate-600 disabled:opacity-40 rounded cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Load &amp; Re-run</span>
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onDeleteRecord(run.id)}
                    aria-label={`Delete run ${run.id}`}
                    className="min-h-[44px] sm:min-h-[30px] inline-flex items-center gap-1 px-2 py-1 text-xs text-rose-400 hover:text-rose-300 bg-slate-950 border border-slate-800 hover:border-rose-500/40 disabled:opacity-40 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="sm:hidden">Delete</span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

// components/vault/wallets-ownership-tabs-bar.tsx — Wallets page ownership sub-tabs ("Mine", "Run results", "All") with run filter, Vanity history link, and "Add to list"
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ExternalLink, FolderPlus, Layers, ShieldCheck, Sparkles } from 'lucide-react'
import { getNamedLists, WATCHLIST_LIST_ID } from '@/lib/named-lists'
import type { RunResultGroupOption, WalletOwnershipCounts, WalletOwnershipTab } from '@/lib/wallet-ownership-tabs'

export interface WalletsOwnershipTabsBarProps {
  activeOwnershipTab: WalletOwnershipTab
  counts: WalletOwnershipCounts
  runGroups: readonly RunResultGroupOption[]
  runIdFilter: string
  selectedCount: number
  sheetDates?: readonly string[]
  selectedSheetDate?: string
  isLoadingSheet?: boolean
  onSelectSheetDate?: (date: string) => void
  onSelectOwnershipTab: (tab: WalletOwnershipTab) => void
  onChangeRunIdFilter: (runId: string) => void
  onAddSelectedToList: (listId: string) => void
}

export const WalletsOwnershipTabsBar = ({
  activeOwnershipTab,
  counts,
  runGroups,
  runIdFilter,
  selectedCount,
  sheetDates = [],
  selectedSheetDate = '',
  isLoadingSheet = false,
  onSelectSheetDate,
  onSelectOwnershipTab,
  onChangeRunIdFilter,
  onAddSelectedToList,
}: WalletsOwnershipTabsBarProps): React.ReactElement => {
  const lists = getNamedLists()
  const [targetListId, setTargetListId] = useState<string>(lists[0]?.id ?? WATCHLIST_LIST_ID)
  const effectiveRunId = runIdFilter.trim() || (runGroups.length === 1 ? runGroups[0]?.runId ?? '' : '')
  const vanityHistoryHref = effectiveRunId
    ? `/vanity?tab=presets-history&runId=${encodeURIComponent(effectiveRunId)}`
    : '/vanity?tab=presets-history'

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5 border-b border-slate-800 bg-slate-950/80 text-xs">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Wallet ownership filter">
        <button
          type="button"
          role="tab"
          aria-selected={activeOwnershipTab === 'mine'}
          onClick={() => onSelectOwnershipTab('mine')}
          className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
            activeOwnershipTab === 'mine'
              ? 'bg-sky-400 text-slate-950'
              : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Mine</span>
          <span className={`font-mono text-[11px] tabular-nums ${activeOwnershipTab === 'mine' ? 'text-slate-900' : 'text-slate-400'}`}>
            ({counts.mine.toLocaleString()})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeOwnershipTab === 'run-results'}
          onClick={() => onSelectOwnershipTab('run-results')}
          className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
            activeOwnershipTab === 'run-results'
              ? 'bg-sky-400 text-slate-950'
              : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>Run results</span>
          <span className={`font-mono text-[11px] tabular-nums ${activeOwnershipTab === 'run-results' ? 'text-slate-900' : 'text-slate-400'}`}>
            ({counts.runResults.toLocaleString()})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeOwnershipTab === 'all'}
          onClick={() => onSelectOwnershipTab('all')}
          className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
            activeOwnershipTab === 'all'
              ? 'bg-sky-400 text-slate-950'
              : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span>All</span>
          <span className={`font-mono text-[11px] tabular-nums ${activeOwnershipTab === 'all' ? 'text-slate-900' : 'text-slate-400'}`}>
            ({counts.all.toLocaleString()})
          </span>
        </button>
      </div>

      {activeOwnershipTab === 'run-results' && (
        <div className="flex flex-wrap items-center gap-2 font-mono w-full lg:w-auto min-w-0">
          {sheetDates.length > 0 && onSelectSheetDate && (
            <label className="inline-flex items-center gap-1.5 text-slate-300 max-w-full">
              <span>Date:</span>
              <select
                value={selectedSheetDate}
                disabled={isLoadingSheet}
                onChange={(e) => onSelectSheetDate(e.target.value)}
                aria-label="Select Google Sheet date file"
                className="min-h-[44px] sm:min-h-0 max-w-full px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-base sm:text-xs disabled:opacity-50"
              >
                {sheetDates.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>
          )}
          <label className="inline-flex items-center gap-1.5 text-slate-300 max-w-full min-w-0">
            <span>Run:</span>
            <select
              value={runIdFilter}
              onChange={(e) => onChangeRunIdFilter(e.target.value === 'all' ? '' : e.target.value)}
              aria-label="Filter Run results by runId"
              className="min-h-[44px] sm:min-h-0 max-w-[200px] sm:max-w-none px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-base sm:text-xs"
            >
              <option value="">All runs ({counts.runResults})</option>
              {runGroups.map((g) => (
                <option key={g.runId} value={g.runId}>
                  {g.runId} · {g.source} ({g.count})
                </option>
              ))}
            </select>
          </label>

          <Link
            href={vanityHistoryHref}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-300 hover:bg-sky-900/50 font-sans max-w-full"
          >
            <span className="truncate">{effectiveRunId ? `View run ${effectiveRunId} in Vanity history` : 'Open Vanity history'}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </Link>

          <div className="inline-flex flex-wrap items-center gap-1.5 font-sans max-w-full">
            <select
              value={targetListId}
              onChange={(e) => setTargetListId(e.target.value)}
              aria-label="Select list to add run wallets to"
              className="min-h-[44px] sm:min-h-0 max-w-full px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-base sm:text-xs"
            >
              {lists.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={() => onAddSelectedToList(targetListId)}
              title="Add selected run wallets to list (moves them to Mine)"
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-400 text-slate-950 font-semibold hover:bg-emerald-300 disabled:opacity-40 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Add to list ({selectedCount})</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

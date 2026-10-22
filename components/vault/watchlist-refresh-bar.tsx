// components/vault/watchlist-refresh-bar.tsx — Watchlist view toggle (max 50), manual Refresh watchlist with 2m cooldown, progress bar, cancel, summary counts, and Track/Untrack batch controls
'use client'

import { useState } from 'react'
import { BookmarkCheck,BookmarkMinus, Clock, Layers, RefreshCw, XCircle } from 'lucide-react'

export const MAX_WATCHLIST_WALLETS = 50

export interface WatchlistRefreshSummary {
  total: number
  completed: number
  ok: number
  rateLimited: number
  offline: number
  cancelled?: boolean
}

export interface WatchlistRefreshBarProps {
  viewMode: 'all' | 'watchlist'
  onViewModeChange: (mode: 'all' | 'watchlist') => void
  totalWalletsCount: number
  trackedCount: number
  isRefreshingWatchlist: boolean
  cooldownSec: number
  summary: WatchlistRefreshSummary | null
  onRefreshWatchlist: () => void
  onCancelWatchlist: () => void
  batchFilter: string
  batchTotalCount: number
  batchTrackedCount: number
  onTrackBatchSlice: (startIndex: number, endIndex: number) => void
  onUntrackBatch: () => void
}

const formatCooldown = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}m ${secs.toString().padStart(2, '0')}s` : `${secs}s`
}

export const WatchlistRefreshBar = ({
  viewMode,
  onViewModeChange,
  totalWalletsCount,
  trackedCount,
  isRefreshingWatchlist,
  cooldownSec,
  summary,
  onRefreshWatchlist,
  onCancelWatchlist,
  batchFilter,
  batchTotalCount,
  batchTrackedCount,
  onTrackBatchSlice,
  onUntrackBatch,
}: WatchlistRefreshBarProps): React.ReactElement => {
  const [selectedSliceIndex, setSelectedSliceIndex] = useState<number>(0)

  const sliceOptions = Array.from(
    { length: Math.max(1, Math.ceil(batchTotalCount / MAX_WATCHLIST_WALLETS)) },
    (_, idx) => {
      const start = idx * MAX_WATCHLIST_WALLETS
      const end = Math.min(start + MAX_WATCHLIST_WALLETS, batchTotalCount)
      return { index: idx, start, end, label: `${start + 1}–${end}${idx === 0 ? ' (First 50 · Default)' : ''}` }
    }
  )
  const safeSlice = sliceOptions[selectedSliceIndex] ?? sliceOptions[0]
  const progressPct = summary && summary.total > 0 ? Math.min(100, Math.round((summary.completed / summary.total) * 100)) : 0

  return (
    <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/60 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-md border border-slate-800 bg-slate-900/90 p-0.5">
          <button
            type="button"
            onClick={() => onViewModeChange('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
              viewMode === 'all' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            All Wallets ({totalWalletsCount})
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('watchlist')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
              viewMode === 'watchlist' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <BookmarkCheck className="w-3.5 h-3.5" />
            <span>Watchlist ({trackedCount}/{MAX_WATCHLIST_WALLETS})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cooldownSec > 0 && !isRefreshingWatchlist && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded tabular-nums">
              <Clock className="w-3 h-3 text-amber-400" />
              <span>Next watchlist refresh in {formatCooldown(cooldownSec)}</span>
            </span>
          )}

          <button
            type="button"
            disabled={trackedCount === 0 || isRefreshingWatchlist || cooldownSec > 0}
            onClick={onRefreshWatchlist}
            title="Manually refresh ETH, USDT, and USDC for all tracked wallets (max 50, min 2m between full refreshes)"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-md cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingWatchlist ? 'animate-spin' : ''}`} />
            <span>
              {isRefreshingWatchlist
                ? `Refreshing watchlist (${summary?.completed ?? 0}/${summary?.total ?? trackedCount})...`
                : cooldownSec > 0
                  ? `Refresh watchlist (${formatCooldown(cooldownSec)})`
                  : `Refresh watchlist (${Math.min(trackedCount, MAX_WATCHLIST_WALLETS)})`}
            </span>
          </button>

          {isRefreshingWatchlist && (
            <button
              type="button"
              onClick={onCancelWatchlist}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-300 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/70 rounded-md cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          )}
        </div>
      </div>

      {batchFilter !== 'all' && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-md border border-sky-500/30 bg-sky-950/20 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-200">
            <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              Batch filter <span className="font-mono font-semibold text-sky-300">{batchFilter}</span> active ({batchTotalCount} saved, {batchTrackedCount} tracked · max 50 per batch)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {batchTotalCount > MAX_WATCHLIST_WALLETS && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                <span>Which 50 to track:</span>
                <select
                  value={selectedSliceIndex}
                  onChange={(e) => setSelectedSliceIndex(Number(e.target.value))}
                  className="px-2 py-1 text-xs font-mono bg-slate-950 border border-slate-700 rounded text-slate-100"
                >
                  {sliceOptions.map((opt) => (
                    <option key={opt.index} value={opt.index}>Wallets {opt.label}</option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              disabled={batchTotalCount === 0}
              onClick={() => onTrackBatchSlice(safeSlice.start, safeSlice.end)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-300 bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-800/70 rounded cursor-pointer disabled:opacity-40"
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              <span>Track batch{batchTotalCount > MAX_WATCHLIST_WALLETS ? ` (${safeSlice.start + 1}–${safeSlice.end})` : ''}</span>
            </button>
            <button
              type="button"
              disabled={batchTrackedCount === 0}
              onClick={onUntrackBatch}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-300 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded cursor-pointer disabled:opacity-40"
            >
              <BookmarkMinus className="w-3.5 h-3.5" />
              <span>Untrack batch</span>
            </button>
          </div>
        </div>
      )}

      {summary && summary.total > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <span className="text-slate-300 tabular-nums">
              Watchlist Progress: {summary.completed}/{summary.total} ({progressPct}%)
              {summary.cancelled ? ' · Cancelled' : ''}
            </span>
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span className="px-2 py-0.5 rounded bg-emerald-950/50 border border-emerald-800/60 text-emerald-300">OK: {summary.ok}</span>
              <span className="px-2 py-0.5 rounded bg-amber-950/50 border border-amber-800/60 text-amber-300">Rate limited: {summary.rateLimited}</span>
              <span className="px-2 py-0.5 rounded bg-rose-950/50 border border-rose-800/60 text-rose-300">Offline: {summary.offline}</span>
            </div>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
            <div className="h-full bg-emerald-400 transition-all duration-200" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      )}
    </div>
  )
}

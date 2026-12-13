// components/vault/wallets-check-balances-panel.tsx — Unified collapsible "Check balances" panel merging Watchlist, All, Selected, and Sheet scopes with one Pause, one Quota, and one RPC field
'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Clock, Pause, Play, RefreshCw, Server, XCircle } from 'lucide-react'
import { readAddressBookEntries } from '@/lib/address-book'
import { DEFAULT_BATCH_PAUSE_SEC, MAX_BATCH_PAUSE_SEC, MIN_BATCH_PAUSE_SEC, type ManagedCheckProgress } from '@/lib/addresses/paged-check-runner'
import { subscribeMarketSnapshot } from '@/lib/market-client'
import { subscribeNamedLists } from '@/lib/named-lists'
import { getConfiguredHourlyCheckCap, HOURLY_CHECK_CAP, resolveEffectiveHourlyCap, setConfiguredHourlyCheckCap } from '@/lib/rpc'
import type { SheetBalanceFlowProgress, SheetCheckScopeMode } from '@/lib/sheets/balance-flow'
import { computeSheetCheckScopeCounts, DEFAULT_BALANCE_DUST_USD, DEFAULT_BALANCE_FRESH_HOURS, getBalanceDustThresholdUsd, getBalanceFreshnessHours, setBalanceDustThresholdUsd, setBalanceFreshnessHours, subscribeBalanceThresholds } from '@/lib/sheets/balance-state'
import { classifyWalletOwnership } from '@/lib/wallet-ownership-tabs'
import { selectCustomChains, useWalletStore } from '@/store/wallets'
import type { RowBalanceState, UnifiedWalletRow } from '@/types/wallet'

export type UnifiedCheckTargetScope = 'watchlist' | 'all-visible' | 'selected' | 'sheet:unchecked' | 'sheet:stale' | 'sheet:errors' | 'sheet:funded' | 'sheet:all'

export interface WalletsCheckBalancesPanelProps {
  rows: readonly UnifiedWalletRow[]; resolvedBalances: Readonly<Record<string, RowBalanceState>>
  targetChain?: string; trackedCount: number; selectedCount: number
  pauseBetweenBatchesSec: number; onPauseBetweenBatchesChange: (sec: number) => void
  customRpcUrl: string; onCustomRpcUrlChange: (url: string) => void
  hourlyQuotaLeft: number; onQuotaConfigChange: () => void; cooldownSec: number
  isLocalRunning: boolean; isLocalPaused: boolean; localSummary: ManagedCheckProgress | null
  onRunWatchlist: () => void; onRunAllVisible: () => void; onRunSelected: () => void
  onPauseLocal: () => void; onResumeLocal: () => void; onCancelLocal: () => void
  isSheetRunning: boolean; isSheetPaused: boolean; sheetProgress: SheetBalanceFlowProgress | null
  onRunSheetScope: (mode: SheetCheckScopeMode, includeRunResults: boolean, allowedMineAddresses: ReadonlySet<string>) => void
  onPauseSheet: () => void; onResumeSheet: () => void; onCancelSheet: () => void
}

export const WalletsCheckBalancesPanel = ({
  rows, resolvedBalances, targetChain, trackedCount, selectedCount,
  pauseBetweenBatchesSec, onPauseBetweenBatchesChange, customRpcUrl, onCustomRpcUrlChange,
  hourlyQuotaLeft, onQuotaConfigChange, cooldownSec,
  isLocalRunning, isLocalPaused, localSummary, onRunWatchlist, onRunAllVisible, onRunSelected, onPauseLocal, onResumeLocal, onCancelLocal,
  isSheetRunning, isSheetPaused, sheetProgress, onRunSheetScope, onPauseSheet, onResumeSheet, onCancelSheet,
}: WalletsCheckBalancesPanelProps): React.ReactElement => {
  const customChains = useWalletStore(selectCustomChains)
  const [expanded, setExpanded] = useState<boolean>(false), [scope, setScope] = useState<UnifiedCheckTargetScope>('sheet:unchecked')
  const [includeRunResults, setIncludeRunResults] = useState<boolean>(false), [tick, setTick] = useState<number>(0)
  const [freshHours, setFreshHours] = useState<number>(() => getBalanceFreshnessHours()), [dustUsd, setDustUsd] = useState<number>(() => getBalanceDustThresholdUsd())

  useEffect(() => {
    const u1 = subscribeBalanceThresholds(() => { setFreshHours(getBalanceFreshnessHours()); setDustUsd(getBalanceDustThresholdUsd()) })
    const u2 = subscribeMarketSnapshot(() => setTick((t) => t + 1)), u3 = subscribeNamedLists(() => setTick((t) => t + 1))
    return () => { u1(); u2(); u3() }
  }, [])

  const addressBookSet = useMemo(() => { void tick; return new Set(readAddressBookEntries().map((e) => e.address.trim().toLowerCase())) }, [tick])
  const mineRows = useMemo(() => { void tick; return rows.filter((r) => classifyWalletOwnership(r, addressBookSet) === 'mine') }, [rows, addressBookSet, tick])
  const scopedRows = includeRunResults ? rows : mineRows
  const allowedMineSet = useMemo(() => { const s = new Set<string>(); for (const r of mineRows) { s.add(r.address.toLowerCase()); if (r.walletId) s.add(r.walletId) }; return s }, [mineRows])
  const counts = useMemo(() => { void tick; return computeSheetCheckScopeCounts({ rows: scopedRows, resolvedBalances, targetChain, freshHours, dustUsd, customChains }) }, [scopedRows, resolvedBalances, targetChain, freshHours, dustUsd, customChains, tick])

  const isRunning = isLocalRunning || isSheetRunning, isPaused = isLocalPaused || isSheetPaused
  const quotaConfig = getConfiguredHourlyCheckCap(), effectiveCap = resolveEffectiveHourlyCap({ customRpcUrl: customRpcUrl.trim() || undefined })
  const isUnlimited = effectiveCap === 'unlimited', quotaVal = quotaConfig === 'unlimited' ? 'unlimited' : quotaConfig === null ? 'auto' : String(quotaConfig)

  const handleRun = (): void => {
    if (isRunning) return
    if (scope === 'selected') { onRunSelected(); return }
    if (scope === 'watchlist') { onRunWatchlist(); return }
    if (scope === 'all-visible') { onRunAllVisible(); return }
    const sheetMode: SheetCheckScopeMode = scope === 'sheet:stale' ? 'stale' : scope === 'sheet:errors' ? 'errors' : scope === 'sheet:funded' ? 'funded' : scope === 'sheet:all' ? 'all' : 'unchecked'
    onRunSheetScope(sheetMode, includeRunResults, allowedMineSet)
  }

  const notSyncedCount = useMemo(() => {
    const rowFailCount = Object.values(resolvedBalances).filter((b) => b.syncFailed).length
    return Math.max(rowFailCount, (localSummary?.notSyncedCount ?? 0) + (sheetProgress?.notSyncedCount ?? 0))
  }, [resolvedBalances, localSummary?.notSyncedCount, sheetProgress?.notSyncedCount])
  const oneLineStatus = isSheetRunning && sheetProgress
    ? `${sheetProgress.statusText} · Checked ${sheetProgress.totalChecked} (Funded ${sheetProgress.funded}, Dust ${sheetProgress.dust}, Errors ${sheetProgress.errors})`
    : isLocalRunning && localSummary
      ? `${localSummary.progressLine} · Batch ${localSummary.currentBatch}/${localSummary.totalBatches} (Funded ${localSummary.funded}, Errors ${localSummary.errors})`
      : cooldownSec > 0 ? `Cooldown ${cooldownSec}s · Unchecked: ${counts.unchecked} · Watchlist: ${trackedCount}` : `Unchecked: ${counts.unchecked} · Stale: ${counts.stale} · Watchlist: ${trackedCount} · Quota: ${isUnlimited ? 'Unlimited' : `${hourlyQuotaLeft}/${effectiveCap}`}`

  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/80 text-xs font-mono">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setExpanded((e) => !e)} className="wallets-btn-press inline-flex items-center gap-1.5 px-3 py-1 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 font-sans font-semibold cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isRunning && !isPaused ? 'animate-spin' : ''}`} />
            <span>Check balances</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <span className="text-[11px] text-slate-300 truncate">{oneLineStatus}</span>
          {notSyncedCount > 0 && <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-amber-950/80 text-amber-300 border border-amber-500/50" title="One or more balance writes to the wallet owner store failed">Not synced ({notSyncedCount})</span>}
        </div>
        {isRunning && (
          <div className="inline-flex items-center gap-1.5">
            {!isPaused ? (
              <button type="button" onClick={() => (isSheetRunning ? onPauseSheet() : onPauseLocal())} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-700/70 bg-amber-950/60 text-amber-300 cursor-pointer"><Pause className="w-3 h-3" /><span>Pause</span></button>
            ) : (
              <button type="button" onClick={() => (isSheetRunning ? onResumeSheet() : onResumeLocal())} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-700/70 bg-emerald-950/60 text-emerald-300 cursor-pointer"><Play className="w-3 h-3" /><span>Resume</span></button>
            )}
            <button type="button" onClick={() => (isSheetRunning ? onCancelSheet() : onCancelLocal())} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-700/70 bg-rose-950/60 text-rose-300 cursor-pointer"><XCircle className="w-3 h-3" /><span>Cancel</span></button>
          </div>
        )}
      </div>

      {expanded && (
        <div className="px-3 pb-3 pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <span>Scope:</span>
            <select value={scope} disabled={isRunning} onChange={(e) => { const v = e.target.value; if (v === 'watchlist' || v === 'all-visible' || v === 'selected' || v === 'sheet:unchecked' || v === 'sheet:stale' || v === 'sheet:errors' || v === 'sheet:funded' || v === 'sheet:all') setScope(v) }} aria-label="Check balances scope" className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-base sm:text-[11px] text-amber-200">
              <option value="sheet:unchecked">Unchecked only ({counts.unchecked})</option><option value="sheet:stale">Stale &gt;{freshHours}h ({counts.stale})</option>
              <option value="sheet:errors">Errors only ({counts.errors})</option><option value="sheet:funded">Funded only ({counts.funded})</option>
              <option value="sheet:all">All Sheet ({counts.all})</option><option value="watchlist">Refresh watchlist ({trackedCount})</option>
              <option value="all-visible">Refresh all visible ({scopedRows.length})</option><option value="selected">Check selected ({selectedCount})</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <span>Source: <strong className="text-sky-300">{includeRunResults ? 'Mine + Run' : 'Mine'}</strong></span>
            <input type="checkbox" checked={includeRunResults} disabled={isRunning} onChange={(e) => setIncludeRunResults(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
            <span className="text-slate-400">Include Run results</span>
          </label>
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <span>Fresh (h):</span>
            <input type="number" min={1} max={8760} value={freshHours} onChange={(e) => { const n = Number(e.target.value); setFreshHours(setBalanceFreshnessHours(Number.isFinite(n) && n > 0 ? n : DEFAULT_BALANCE_FRESH_HOURS)) }} className="w-16 sm:w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100" />
          </label>
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <span>Dust ($):</span>
            <input type="number" min={0} max={100000} step={0.1} value={dustUsd} onChange={(e) => { const n = Number(e.target.value); setDustUsd(setBalanceDustThresholdUsd(Number.isFinite(n) && n >= 0 ? n : DEFAULT_BALANCE_DUST_USD)) }} className="w-16 sm:w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100" />
          </label>
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <Clock className="w-3 h-3 text-sky-400" /><span>Pause (s):</span>
            <input type="number" min={MIN_BATCH_PAUSE_SEC} max={MAX_BATCH_PAUSE_SEC} value={pauseBetweenBatchesSec} onChange={(e) => { const p = Number(e.target.value); onPauseBetweenBatchesChange(Number.isFinite(p) ? Math.min(MAX_BATCH_PAUSE_SEC, Math.max(MIN_BATCH_PAUSE_SEC, Math.round(p))) : DEFAULT_BATCH_PAUSE_SEC) }} className="w-16 sm:w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100" />
          </label>
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <span>Quota:</span>
            <select value={quotaVal} onChange={(e) => { const v = e.target.value; if (v === 'unlimited') setConfiguredHourlyCheckCap('unlimited'); else if (v === 'auto') setConfiguredHourlyCheckCap(null); else setConfiguredHourlyCheckCap(Number(v) || HOURLY_CHECK_CAP); onQuotaConfigChange() }} className="bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100">
              <option value="auto">Auto (Unlimited)</option><option value="60">60 / hr</option><option value="200">200 / hr</option><option value="1000">1000 / hr</option><option value="unlimited">Unlimited</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <Server className="w-3 h-3 text-indigo-400 shrink-0" />
            <input type="url" value={customRpcUrl} onChange={(e) => onCustomRpcUrlChange(e.target.value)} placeholder="Custom RPC URL..." className="w-36 bg-transparent text-base sm:text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none" />
          </label>
          <button type="button" disabled={isRunning || (scope === 'selected' && selectedCount === 0) || (scope === 'watchlist' && trackedCount === 0)} onClick={handleRun} className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-sky-400 text-slate-950 font-sans font-semibold hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
            <Play className="w-3 h-3" /><span>Run</span>
          </button>
        </div>
      )}
    </div>
  )
}

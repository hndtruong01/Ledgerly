// components/vault/wallets-check-balances-panel.tsx — Collapsible non-blocking "Check balances" panel powered by global background task manager
'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Clock, FastForward, Pause, Play, RefreshCw, Server, XCircle } from 'lucide-react'
import { readAddressBookEntries } from '@/lib/address-book'
import { DEFAULT_BATCH_PAUSE_SEC, MAX_BATCH_PAUSE_SEC, MIN_BATCH_PAUSE_SEC } from '@/lib/addresses/paged-check-runner'
import { subscribeMarketSnapshot } from '@/lib/market-client'
import { subscribeNamedLists } from '@/lib/named-lists'
import { getConfiguredHourlyCheckCap, HOURLY_CHECK_CAP, resolveEffectiveHourlyCap, setConfiguredHourlyCheckCap } from '@/lib/rpc'
import { computeSheetCheckScopeCounts, DEFAULT_BALANCE_DUST_USD, DEFAULT_BALANCE_FRESH_HOURS, getBalanceDustThresholdUsd, getBalanceFreshnessHours, setBalanceDustThresholdUsd, setBalanceFreshnessHours, subscribeBalanceThresholds } from '@/lib/sheets/balance-state'
import type { BalanceScopeSelection } from '@/lib/tasks/balance-scope-helpers'
import { isTaskActiveStatus } from '@/lib/tasks/task-manager-helpers'
import { classifyWalletOwnership } from '@/lib/wallet-ownership-tabs'
import { useBackgroundTaskStore } from '@/store/background-tasks'
import { selectCustomChains, useWalletStore } from '@/store/wallets'
import type { RowBalanceState, UnifiedWalletRow } from '@/types/wallet'

export type UnifiedCheckTargetScope = BalanceScopeSelection

export interface WalletsCheckBalancesPanelProps {
  rows: readonly UnifiedWalletRow[]; resolvedBalances: Readonly<Record<string, RowBalanceState>>
  targetChain?: string; trackedCount: number; selectedCount: number
  pauseBetweenBatchesSec: number; onPauseBetweenBatchesChange: (sec: number) => void
  customRpcUrl: string; onCustomRpcUrlChange: (url: string) => void
  hourlyQuotaLeft: number; onQuotaConfigChange: () => void; cooldownSec: number
  onRunScope: (scope: BalanceScopeSelection, includeRunResults: boolean, allowedMineAddresses: ReadonlySet<string>, freshHours: number, dustUsd: number) => void
}

export const WalletsCheckBalancesPanel = ({
  rows, resolvedBalances, targetChain, trackedCount, selectedCount,
  pauseBetweenBatchesSec, onPauseBetweenBatchesChange, customRpcUrl, onCustomRpcUrlChange,
  hourlyQuotaLeft, onQuotaConfigChange, cooldownSec, onRunScope,
}: WalletsCheckBalancesPanelProps): React.ReactElement => {
  const customChains = useWalletStore(selectCustomChains)
  const tasks = useBackgroundTaskStore((s) => s.tasks)
  const pausedByVisibility = useBackgroundTaskStore((s) => s.pausedByVisibility)
  const pauseTask = useBackgroundTaskStore((s) => s.pauseTask)
  const resumeTask = useBackgroundTaskStore((s) => s.resumeTask)
  const cancelTask = useBackgroundTaskStore((s) => s.cancelTask)
  const checkNowTask = useBackgroundTaskStore((s) => s.checkNowTask)

  const [expanded, setExpanded] = useState<boolean>(false)
  const [scope, setScope] = useState<BalanceScopeSelection>('sheet:unchecked')
  const [includeRunResults, setIncludeRunResults] = useState<boolean>(false)
  const [tick, setTick] = useState<number>(0)
  const [freshHours, setFreshHours] = useState<number>(() => getBalanceFreshnessHours())
  const [dustUsd, setDustUsd] = useState<number>(() => getBalanceDustThresholdUsd())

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

  const activeTask = useMemo(() => tasks.find((t) => t.type === 'wallet-balance-check' && isTaskActiveStatus(t.status)) ?? null, [tasks])
  const isRunning = Boolean(activeTask), isPaused = activeTask?.status === 'paused' || (isRunning && pausedByVisibility)
  const quotaConfig = getConfiguredHourlyCheckCap(), effectiveCap = resolveEffectiveHourlyCap({ customRpcUrl: customRpcUrl.trim() || undefined })
  const isUnlimited = effectiveCap === 'unlimited', quotaVal = quotaConfig === 'unlimited' ? 'unlimited' : quotaConfig === null ? 'auto' : String(quotaConfig)
  const notSyncedCount = useMemo(() => Object.values(resolvedBalances).filter((b) => b.syncFailed).length, [resolvedBalances])

  const oneLineStatus = activeTask
    ? `${activeTask.label}: ${activeTask.checked}/${activeTask.total} checked${activeTask.nextBatchInSec > 0 ? ` · next in ${activeTask.nextBatchInSec}s` : ''} (Funded ${activeTask.funded}, Errors ${activeTask.errors})`
    : cooldownSec > 0
      ? `Cooldown ${cooldownSec}s · Not checked: ${counts.unchecked} · Watchlist: ${trackedCount}`
      : `Not checked: ${counts.unchecked} · Stale: ${counts.stale} · Watchlist: ${trackedCount} · Quota: ${isUnlimited ? 'Unlimited' : `${hourlyQuotaLeft}/${effectiveCap}`}`

  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/80 text-xs font-mono">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button type="button" onClick={() => setExpanded((e) => !e)} className="wallets-btn-press inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 font-sans font-semibold cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isRunning && !isPaused ? 'animate-spin' : ''}`} />
            <span>Check balances</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <span className="text-[11px] text-slate-300 truncate">{oneLineStatus}</span>
          {notSyncedCount > 0 && <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-amber-950/80 text-amber-300 border border-amber-500/50" title="One or more balance writes to the wallet owner store failed">Not synced ({notSyncedCount})</span>}
        </div>
        {activeTask && (
          <div className="inline-flex flex-wrap items-center gap-1.5">
            {activeTask.status === 'paused' ? (
              <button type="button" onClick={() => resumeTask(activeTask.id)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-700/70 bg-emerald-950/60 text-emerald-300 cursor-pointer"><Play className="w-3 h-3" /><span>Resume</span></button>
            ) : (
              <button type="button" onClick={() => pauseTask(activeTask.id)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-700/70 bg-amber-950/60 text-amber-300 cursor-pointer"><Pause className="w-3 h-3" /><span>Pause</span></button>
            )}
            <button type="button" onClick={() => checkNowTask(activeTask.id)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-700/70 bg-sky-950/60 text-sky-300 cursor-pointer"><FastForward className="w-3 h-3" /><span>Check now</span></button>
            <button type="button" onClick={() => void cancelTask(activeTask.id)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-700/70 bg-rose-950/60 text-rose-300 cursor-pointer"><XCircle className="w-3 h-3" /><span>Cancel</span></button>
          </div>
        )}
      </div>

      {expanded && (
        <div className="px-3 pb-3 pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <span>Scope:</span>
            <select value={scope} onChange={(e) => { const v = e.target.value; if (v === 'watchlist' || v === 'all-visible' || v === 'selected' || v === 'sheet:unchecked' || v === 'sheet:stale' || v === 'sheet:errors' || v === 'sheet:funded' || v === 'sheet:all') setScope(v) }} aria-label="Check balances scope" className="min-h-[38px] sm:min-h-0 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-base sm:text-[11px] text-amber-200">
              <option value="sheet:unchecked">Not checked ({counts.unchecked})</option><option value="sheet:stale">Stale &gt;{freshHours}h ({counts.stale})</option>
              <option value="sheet:errors">Errors only ({counts.errors})</option><option value="sheet:funded">Funded only ({counts.funded})</option>
              <option value="sheet:all">All ({counts.all})</option><option value="watchlist">Refresh watchlist ({trackedCount})</option>
              <option value="all-visible">Refresh all visible ({scopedRows.length})</option><option value="selected">Check selected ({selectedCount})</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1 cursor-pointer">
            <span>Source: <strong className="text-sky-300">{includeRunResults ? 'Mine + Run' : 'Mine'}</strong></span>
            <input type="checkbox" checked={includeRunResults} onChange={(e) => setIncludeRunResults(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
            <span className="text-slate-400">Include Run results</span>
          </label>
          <label className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <span>Fresh (h):</span>
            <input type="number" min={1} max={8760} value={freshHours} onChange={(e) => { const n = Number(e.target.value); setFreshHours(setBalanceFreshnessHours(Number.isFinite(n) && n > 0 ? n : DEFAULT_BALANCE_FRESH_HOURS)) }} className="w-16 sm:w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100" />
          </label>
          <label className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <span>Dust ($):</span>
            <input type="number" min={0} max={100000} step={0.1} value={dustUsd} onChange={(e) => { const n = Number(e.target.value); setDustUsd(setBalanceDustThresholdUsd(Number.isFinite(n) && n >= 0 ? n : DEFAULT_BALANCE_DUST_USD)) }} className="w-16 sm:w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100" />
          </label>
          <label className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <Clock className="w-3 h-3 text-sky-400" /><span>Pause (s):</span>
            <input type="number" min={MIN_BATCH_PAUSE_SEC} max={MAX_BATCH_PAUSE_SEC} value={pauseBetweenBatchesSec} onChange={(e) => { const p = Number(e.target.value); onPauseBetweenBatchesChange(Number.isFinite(p) ? Math.min(MAX_BATCH_PAUSE_SEC, Math.max(MIN_BATCH_PAUSE_SEC, Math.round(p))) : DEFAULT_BATCH_PAUSE_SEC) }} className="w-16 sm:w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100" />
          </label>
          <label className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <span>Quota:</span>
            <select value={quotaVal} onChange={(e) => { const v = e.target.value; if (v === 'unlimited') setConfiguredHourlyCheckCap('unlimited'); else if (v === 'auto') setConfiguredHourlyCheckCap(null); else setConfiguredHourlyCheckCap(Number(v) || HOURLY_CHECK_CAP); onQuotaConfigChange() }} className="min-h-[38px] sm:min-h-0 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100">
              <option value="auto">Auto (Unlimited)</option><option value="60">60 / hr</option><option value="200">200 / hr</option><option value="1000">1000 / hr</option><option value="unlimited">Unlimited</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <Server className="w-3 h-3 text-indigo-400 shrink-0" />
            <input type="url" value={customRpcUrl} onChange={(e) => onCustomRpcUrlChange(e.target.value)} placeholder="Custom RPC URL..." className="w-36 bg-transparent text-base sm:text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none" />
          </label>
          <button type="button" disabled={(scope === 'selected' && selectedCount === 0) || (scope === 'watchlist' && trackedCount === 0)} onClick={() => onRunScope(scope, includeRunResults, allowedMineSet, freshHours, dustUsd)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-sky-400 text-slate-950 font-sans font-semibold hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
            <Play className="w-3 h-3" /><span>Run</span>
          </button>
        </div>
      )}
    </div>
  )
}

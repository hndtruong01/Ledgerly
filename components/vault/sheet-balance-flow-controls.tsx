// components/vault/sheet-balance-flow-controls.tsx — "Check balances (Sheet)" runner UI with Mine source filter + Include Run results toggle, scope selector, Fresh (h), Dust ($), Pause (s)
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Clock, Pause, Play, RefreshCw, XCircle } from 'lucide-react'
import { readAddressBookEntries } from '@/lib/address-book'
import { DEFAULT_BATCH_PAUSE_SEC, MAX_BATCH_PAUSE_SEC, MIN_BATCH_PAUSE_SEC } from '@/lib/addresses/paged-check-runner'
import { fetchAddressBalanceQueued } from '@/lib/balance-fetcher'
import { subscribeMarketSnapshot } from '@/lib/market-client'
import { subscribeNamedLists } from '@/lib/named-lists'
import { defaultFetchSheetPrices, runSheetBalanceFlowLoop, type SheetBalanceFlowProgress, type SheetCheckItem, type SheetCheckScopeMode } from '@/lib/sheets/balance-flow'
import {
  computeSheetCheckScopeCounts, DEFAULT_BALANCE_DUST_USD, DEFAULT_BALANCE_FRESH_HOURS, getBalanceDustThresholdUsd,
  getBalanceFreshnessHours, setBalanceDustThresholdUsd, setBalanceFreshnessHours, SHEET_CHECK_SCOPE_MODES, subscribeBalanceThresholds,
} from '@/lib/sheets/balance-state'
import { classifyWalletOwnership } from '@/lib/wallet-ownership-tabs'
import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'
import type { RowBalanceState, UnifiedWalletRow } from '@/types/wallet'

export interface SheetBalanceFlowControlsProps {
  targetChain?: string; customRpcUrl?: string
  rows?: readonly UnifiedWalletRow[]; resolvedBalances?: Readonly<Record<string, RowBalanceState>>
  onBalanceChecked?: (item: SheetCheckItem, chain: string, state: RowBalanceState) => void
  onLoopCompleted?: (progress: SheetBalanceFlowProgress) => void
}

const parseScopeMode = (val: string): SheetCheckScopeMode => SHEET_CHECK_SCOPE_MODES.find((m) => m === val) ?? 'unchecked'

export const SheetBalanceFlowControls = ({
  targetChain, customRpcUrl, rows = [], resolvedBalances = {}, onBalanceChecked, onLoopCompleted,
}: SheetBalanceFlowControlsProps): React.ReactElement => {
  const customChains = useWalletStore(selectCustomChains), tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)
  const [scopeMode, setScopeMode] = useState<SheetCheckScopeMode>('unchecked')
  const [includeRunResults, setIncludeRunResults] = useState<boolean>(false)
  const [listsTick, setListsTick] = useState<number>(0)
  const [freshHours, setFreshHours] = useState<number>(() => getBalanceFreshnessHours()), [dustUsd, setDustUsd] = useState<number>(() => getBalanceDustThresholdUsd())
  const [priceTick, setPriceTick] = useState<number>(0), [pauseSeconds, setPauseSeconds] = useState<number>(DEFAULT_BATCH_PAUSE_SEC)
  const [isRunning, setIsRunning] = useState<boolean>(false), [isPaused, setIsPaused] = useState<boolean>(false), [isCancelling, setIsCancelling] = useState<boolean>(false)
  const [progress, setProgress] = useState<SheetBalanceFlowProgress | null>(null)
  const cancelRef = useRef<boolean>(false), pausedRef = useRef<boolean>(false), runIdRef = useRef<number>(0)

  useEffect(() => {
    const u1 = subscribeBalanceThresholds(() => { setFreshHours(getBalanceFreshnessHours()); setDustUsd(getBalanceDustThresholdUsd()) })
    const u2 = subscribeMarketSnapshot(() => setPriceTick((t) => t + 1))
    const u3 = subscribeNamedLists(() => setListsTick((t) => t + 1))
    return () => { u1(); u2(); u3() }
  }, [])

  const addressBookSet = useMemo(() => { void listsTick; return new Set(readAddressBookEntries().map((e) => e.address.trim().toLowerCase())) }, [listsTick])
  const mineRows = useMemo(() => { void listsTick; return rows.filter((r) => classifyWalletOwnership(r, addressBookSet) === 'mine') }, [rows, addressBookSet, listsTick])
  const scopedRows = includeRunResults ? rows : mineRows
  const allowedMineAddresses = useMemo(() => {
    const set = new Set<string>()
    for (const r of mineRows) { set.add(r.address.toLowerCase()); if (r.walletId) set.add(r.walletId) }
    return set
  }, [mineRows])

  const counts = useMemo(() => {
    void priceTick
    return computeSheetCheckScopeCounts({ rows: scopedRows, resolvedBalances, targetChain, freshHours, dustUsd, customChains })
  }, [scopedRows, resolvedBalances, targetChain, freshHours, dustUsd, customChains, priceTick])

  const checkSingleAddress = useCallback(async (item: SheetCheckItem, chain: string): Promise<RowBalanceState> => {
    const trimmedCustomRpc = customRpcUrl?.trim() || undefined, effectiveRpcUrls = trimmedCustomRpc ? { ...rpcUrls, [chain]: trimmedCustomRpc } : rpcUrls
    const state = await fetchAddressBalanceQueued({ address: item.address, chain, customChains, tokens, rpcUrls: effectiveRpcUrls, customRpcUrl: trimmedCustomRpc, bypassCache: true })
    onBalanceChecked?.(item, chain, state)
    return state
  }, [customChains, tokens, rpcUrls, customRpcUrl, onBalanceChecked])

  const handleStart = async (): Promise<void> => {
    if (isRunning) return
    const runId = ++runIdRef.current
    cancelRef.current = false; pausedRef.current = false; setIsPaused(false); setIsCancelling(false); setIsRunning(true)
    try {
      const finalProgress = await runSheetBalanceFlowLoop({
        batchSize: 50, pauseBetweenBatchesSec: pauseSeconds, mode: scopeMode, olderThanHours: freshHours,
        includeRunResults, allowedMineAddresses,
        ...(targetChain && targetChain !== 'all' ? { targetChain } : {}),
        shouldCancel: () => cancelRef.current || runIdRef.current !== runId,
        isPaused: () => pausedRef.current && !cancelRef.current && runIdRef.current === runId,
        checkSingleAddress, fetchCurrentPrices: defaultFetchSheetPrices,
        onProgress: (snap) => { if (runIdRef.current === runId) setProgress({ ...snap }) },
      })
      if (runIdRef.current === runId) { setProgress({ ...finalProgress }); onLoopCompleted?.(finalProgress) }
    } finally {
      if (runIdRef.current === runId) { pausedRef.current = false; setIsRunning(false); setIsPaused(false); setIsCancelling(false) }
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 bg-slate-900/90 border border-slate-800 rounded px-2 py-1" title="Source filter for Check balances (Sheet): defaults to Mine, toggle to include Run results">
        <span>Source: <strong className="text-sky-300">{includeRunResults ? 'Mine + Run results' : 'Mine'}</strong></span>
        <input type="checkbox" checked={includeRunResults} disabled={isRunning} onChange={(e) => setIncludeRunResults(e.target.checked)} aria-label="Include Run results in Sheet balance check" className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
        <span className="text-slate-400">Include Run results</span>
      </label>
      <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900/90 border border-slate-800 rounded px-2 py-1" title="Freshness window in hours (default 24h); older checks are Stale">
        <span>Fresh (h):</span>
        <input type="number" min={1} max={8760} step={1} value={freshHours} onChange={(e) => { const n = Number(e.target.value); setFreshHours(setBalanceFreshnessHours(Number.isFinite(n) && n > 0 ? n : DEFAULT_BALANCE_FRESH_HOURS)) }} aria-label="Freshness threshold hours" className="w-16 sm:w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100" />
      </label>
      <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900/90 border border-slate-800 rounded px-2 py-1" title="Dust USD threshold (default $1 from shared Prices)">
        <span>Dust ($):</span>
        <input type="number" min={0} max={100000} step={0.1} value={dustUsd} onChange={(e) => { const n = Number(e.target.value); setDustUsd(setBalanceDustThresholdUsd(Number.isFinite(n) && n >= 0 ? n : DEFAULT_BALANCE_DUST_USD)) }} aria-label="Dust USD threshold" className="w-16 sm:w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100" />
      </label>
      <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900/90 border border-slate-800 rounded px-2 py-1" title="Scope for Check balances (Sheet) / listForCheck(mode, olderThanHours)">
        <span>Scope:</span>
        <select value={scopeMode} disabled={isRunning} onChange={(e) => setScopeMode(parseScopeMode(e.target.value))} aria-label="Check balances scope" className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-base sm:text-[11px] text-amber-200">
          <option value="unchecked">Unchecked only ({counts.unchecked})</option>
          <option value="stale">Stale &gt;{freshHours}h ({counts.stale})</option>
          <option value="errors">Errors only ({counts.errors})</option>
          <option value="funded">Funded only ({counts.funded})</option>
          <option value="all">All ({counts.all})</option>
        </select>
      </label>
      <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900/90 border border-slate-800 rounded px-2 py-1" title="Pause seconds between 50-item Sheet balance batches">
        <Clock className="w-3 h-3 text-emerald-400 shrink-0" /><span>Pause (s):</span>
        <input type="number" min={MIN_BATCH_PAUSE_SEC} max={MAX_BATCH_PAUSE_SEC} value={pauseSeconds} onChange={(e) => { const p = Number(e.target.value); setPauseSeconds(Number.isFinite(p) ? Math.min(MAX_BATCH_PAUSE_SEC, Math.max(MIN_BATCH_PAUSE_SEC, Math.round(p))) : DEFAULT_BATCH_PAUSE_SEC) }} aria-label="Sheet batch pause seconds" className="w-16 sm:w-11 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-base sm:text-[11px] text-slate-100" />
      </label>
      <button type="button" disabled={isRunning} onClick={() => void handleStart()} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 cursor-pointer disabled:opacity-50" title="Loop sheetListForCheck(50, mode, olderThanHours), check via RPC queue, sheetUpdateBalances, and sheetSetPrices">
        <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isRunning && !isPaused ? 'animate-spin' : ''}`} /><span>Check balances (Sheet)</span>
      </button>
      {isRunning && (
        <>
          {!isPaused ? (
            <button type="button" disabled={isCancelling} onClick={() => { if (!isRunning || isCancelling || cancelRef.current) return; pausedRef.current = true; setIsPaused(true); setProgress((prev) => (prev ? { ...prev, isPaused: true, statusText: 'Paused' } : null)) }} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-700/70 bg-amber-950/60 text-amber-300 hover:bg-amber-900/70 cursor-pointer disabled:opacity-50"><Pause className="w-3 h-3" /><span>Pause</span></button>
          ) : (
            <button type="button" disabled={isCancelling} onClick={() => { if (!isRunning || isCancelling || cancelRef.current) return; pausedRef.current = false; setIsPaused(false); setProgress((prev) => (prev ? { ...prev, isPaused: false, statusText: 'Resuming...' } : null)) }} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-700/70 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/70 cursor-pointer disabled:opacity-50"><Play className="w-3 h-3" /><span>Resume</span></button>
          )}
          <button type="button" disabled={isCancelling} onClick={() => { if (!isRunning || isCancelling) return; cancelRef.current = true; pausedRef.current = false; setIsPaused(false); setIsCancelling(true); setProgress((prev) => (prev ? { ...prev, cancelled: true, isPaused: false, statusText: 'Cancelling...' } : null)) }} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-700/70 bg-rose-950/60 text-rose-300 hover:bg-rose-900/70 cursor-pointer disabled:opacity-50"><XCircle className="w-3 h-3" /><span>{isCancelling ? 'Cancelling...' : 'Cancel'}</span></button>
        </>
      )}
      {progress && (
        <div className="inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded border border-slate-800 bg-slate-900/90 text-[11px] text-slate-300 tabular-nums">
          <span className="text-sky-300">{progress.statusText}</span><span>· Batch #{progress.currentBatch}</span><span>· Checked: {progress.totalChecked}</span>
          <span className="text-emerald-300">· Funded: {progress.funded}</span>{progress.dust > 0 && <span className="text-amber-200">· Dust: {progress.dust}</span>}<span>· Empty: {progress.zero}</span>
          <span className={progress.errors > 0 ? 'text-rose-300' : 'text-slate-400'}>· Errors: {progress.errors}</span>
          {progress.pricesPushed > 0 && <span className="text-amber-300">· Prices: {progress.pricesPushed}</span>}
        </div>
      )}
    </div>
  )
}

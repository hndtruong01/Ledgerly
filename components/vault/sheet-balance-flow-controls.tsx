// components/vault/sheet-balance-flow-controls.tsx — "Check balances (Sheet)" runner UI wired to runSheetBalanceFlowLoop with Pause, Resume, Cancel, progress, and pause-seconds field
'use client'

import { useCallback, useRef, useState } from 'react'
import { Clock, Pause, Play, RefreshCw, XCircle } from 'lucide-react'
import { DEFAULT_BATCH_PAUSE_SEC, MAX_BATCH_PAUSE_SEC, MIN_BATCH_PAUSE_SEC } from '@/lib/addresses/paged-check-runner'
import { fetchAddressBalanceQueued } from '@/lib/balance-fetcher'
import {
  defaultFetchSheetPrices,
  runSheetBalanceFlowLoop,
  type SheetBalanceFlowProgress,
  type SheetCheckItem,
} from '@/lib/sheets/balance-flow'
import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'
import type { RowBalanceState } from '@/types/wallet'

export interface SheetBalanceFlowControlsProps {
  targetChain?: string
  customRpcUrl?: string
  onBalanceChecked?: (item: SheetCheckItem, chain: string, state: RowBalanceState) => void
  onLoopCompleted?: (progress: SheetBalanceFlowProgress) => void
}

export const SheetBalanceFlowControls = ({
  targetChain,
  customRpcUrl,
  onBalanceChecked,
  onLoopCompleted,
}: SheetBalanceFlowControlsProps): React.ReactElement => {
  const customChains = useWalletStore(selectCustomChains)
  const tokens = useWalletStore(selectTokens)
  const rpcUrls = useWalletStore(selectRpcUrls)

  const [pauseSeconds, setPauseSeconds] = useState<number>(DEFAULT_BATCH_PAUSE_SEC)
  const [isRunning, setIsRunning] = useState<boolean>(false)
  const [isPaused, setIsPaused] = useState<boolean>(false)
  const [isCancelling, setIsCancelling] = useState<boolean>(false)
  const [progress, setProgress] = useState<SheetBalanceFlowProgress | null>(null)
  const cancelRef = useRef<boolean>(false)
  const pausedRef = useRef<boolean>(false)
  const runIdRef = useRef<number>(0)

  const checkSingleAddress = useCallback(
    async (item: SheetCheckItem, chain: string): Promise<RowBalanceState> => {
      const trimmedCustomRpc = customRpcUrl?.trim() || undefined
      const effectiveRpcUrls = trimmedCustomRpc ? { ...rpcUrls, [chain]: trimmedCustomRpc } : rpcUrls
      const state = await fetchAddressBalanceQueued({
        address: item.address, chain, customChains, tokens, rpcUrls: effectiveRpcUrls, customRpcUrl: trimmedCustomRpc, bypassCache: true,
      })
      onBalanceChecked?.(item, chain, state)
      return state
    },
    [customChains, tokens, rpcUrls, customRpcUrl, onBalanceChecked],
  )

  const handleStart = async (): Promise<void> => {
    if (isRunning) return
    const runId = ++runIdRef.current
    cancelRef.current = false; pausedRef.current = false
    setIsPaused(false); setIsCancelling(false); setIsRunning(true)
    try {
      const finalProgress = await runSheetBalanceFlowLoop({
        batchSize: 50,
        pauseBetweenBatchesSec: pauseSeconds,
        ...(targetChain && targetChain !== 'all' ? { targetChain } : {}),
        shouldCancel: () => cancelRef.current || runIdRef.current !== runId,
        isPaused: () => pausedRef.current && !cancelRef.current && runIdRef.current === runId,
        checkSingleAddress,
        fetchCurrentPrices: defaultFetchSheetPrices,
        onProgress: (snap) => { if (runIdRef.current === runId) setProgress({ ...snap }) },
      })
      if (runIdRef.current === runId) {
        setProgress({ ...finalProgress })
        onLoopCompleted?.(finalProgress)
      }
    } finally {
      if (runIdRef.current === runId) {
        pausedRef.current = false; setIsRunning(false); setIsPaused(false); setIsCancelling(false)
      }
    }
  }

  const handlePause = (): void => {
    if (!isRunning || isCancelling || cancelRef.current) return
    pausedRef.current = true; setIsPaused(true)
    setProgress((prev) => (prev ? { ...prev, isPaused: true, statusText: 'Paused' } : null))
  }

  const handleResume = (): void => {
    if (!isRunning || isCancelling || cancelRef.current) return
    pausedRef.current = false; setIsPaused(false)
    setProgress((prev) => (prev ? { ...prev, isPaused: false, statusText: 'Resuming...' } : null))
  }

  const handleCancel = (): void => {
    if (!isRunning || isCancelling) return
    cancelRef.current = true; pausedRef.current = false; setIsPaused(false); setIsCancelling(true)
    setProgress((prev) => (prev ? { ...prev, cancelled: true, isPaused: false, statusText: 'Cancelling...' } : null))
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
      <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900/90 border border-slate-800 rounded px-2 py-1" title="Pause seconds between 50-item Sheet balance batches">
        <Clock className="w-3 h-3 text-emerald-400 shrink-0" />
        <span>Pause (s):</span>
        <input
          type="number" min={MIN_BATCH_PAUSE_SEC} max={MAX_BATCH_PAUSE_SEC} value={pauseSeconds}
          onChange={(e) => {
            const parsed = Number(e.target.value)
            setPauseSeconds(Number.isFinite(parsed) ? Math.min(MAX_BATCH_PAUSE_SEC, Math.max(MIN_BATCH_PAUSE_SEC, Math.round(parsed))) : DEFAULT_BATCH_PAUSE_SEC)
          }}
          aria-label="Sheet batch pause seconds"
          className="w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-[11px] text-slate-100"
        />
      </label>
      <button type="button" disabled={isRunning} onClick={() => void handleStart()} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 cursor-pointer disabled:opacity-50" title="Loop sheetListForCheck(50), check via RPC queue, sheetUpdateBalances, and sheetSetPrices">
        <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isRunning && !isPaused ? 'animate-spin' : ''}`} />
        <span>Check balances (Sheet)</span>
      </button>
      {isRunning && (
        <>
          {!isPaused ? (
            <button type="button" disabled={isCancelling} onClick={handlePause} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-700/70 bg-amber-950/60 text-amber-300 hover:bg-amber-900/70 cursor-pointer disabled:opacity-50"><Pause className="w-3 h-3" /><span>Pause</span></button>
          ) : (
            <button type="button" disabled={isCancelling} onClick={handleResume} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-700/70 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/70 cursor-pointer disabled:opacity-50"><Play className="w-3 h-3" /><span>Resume</span></button>
          )}
          <button type="button" disabled={isCancelling} onClick={handleCancel} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-700/70 bg-rose-950/60 text-rose-300 hover:bg-rose-900/70 cursor-pointer disabled:opacity-50"><XCircle className="w-3 h-3" /><span>{isCancelling ? 'Cancelling...' : 'Cancel'}</span></button>
        </>
      )}
      {progress && (
        <div className="inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded border border-slate-800 bg-slate-900/90 text-[11px] text-slate-300 tabular-nums">
          <span className="text-sky-300">{progress.statusText}</span>
          <span>· Batch #{progress.currentBatch}</span>
          <span>· Checked: {progress.totalChecked}</span>
          <span className="text-emerald-300">· Funded: {progress.funded}</span>
          <span>· Zero: {progress.zero}</span>
          <span className={progress.errors > 0 ? 'text-rose-300' : 'text-slate-400'}>· Errors: {progress.errors}</span>
          {progress.pricesPushed > 0 && <span className="text-amber-300">· Prices: {progress.pricesPushed}</span>}
        </div>
      )}
    </div>
  )
}

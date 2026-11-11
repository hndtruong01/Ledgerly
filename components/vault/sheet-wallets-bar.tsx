// components/vault/sheet-wallets-bar.tsx — Unified Check balances panel and Per-Chain Value Table with clickable state filter badges
'use client'

import { useCallback, useRef, useState } from 'react'
import { PerChainValueTable } from '@/components/vault/per-chain-value-table'
import type { BalanceFilterStatus } from '@/components/vault/wallet-balance-types'
import { WalletsCheckBalancesPanel } from '@/components/vault/wallets-check-balances-panel'
import type { ManagedCheckProgress } from '@/lib/addresses/paged-check-runner'
import { fetchAddressBalanceQueued } from '@/lib/balance-fetcher'
import { defaultFetchSheetPrices, runSheetBalanceFlowLoop, type SheetBalanceFlowProgress, type SheetBalanceUpdateItem, type SheetCheckItem, type SheetCheckScopeMode } from '@/lib/sheets/balance-flow'
import { getBalanceFreshnessHours } from '@/lib/sheets/balance-state'
import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'
import type { ChainConfig, RowBalanceState, UnifiedWalletRow } from '@/types/wallet'

export interface SheetWalletsBarProps {
  targetChain?: string
  customRpcUrl: string
  onCustomRpcUrlChange: (url: string) => void
  pauseBetweenBatchesSec: number
  onPauseBetweenBatchesChange: (sec: number) => void
  hourlyQuotaLeft: number
  onQuotaConfigChange: () => void
  cooldownSec: number
  trackedCount: number
  selectedCount: number
  isLocalRunning: boolean
  isLocalPaused: boolean
  localSummary: ManagedCheckProgress | null
  onRunWatchlist: () => void
  onRunAllVisible: () => void
  onRunSelected: () => void
  onPauseLocal: () => void
  onResumeLocal: () => void
  onCancelLocal: () => void
  rows?: readonly UnifiedWalletRow[]
  resolvedBalances?: Readonly<Record<string, RowBalanceState>>
  customChains?: readonly ChainConfig[]
  statusFilter?: BalanceFilterStatus
  onStatusFilterChange?: (next: BalanceFilterStatus) => void
  onSheetBalanceChecked?: (item: SheetCheckItem, chain: string, state: RowBalanceState) => void
  onSheetSyncFailures?: (items: readonly SheetBalanceUpdateItem[]) => void
  onSheetBalanceLoopCompleted?: (progress: SheetBalanceFlowProgress) => void
}

export const SheetWalletsBar = ({
  targetChain, customRpcUrl, onCustomRpcUrlChange, pauseBetweenBatchesSec, onPauseBetweenBatchesChange,
  hourlyQuotaLeft, onQuotaConfigChange, cooldownSec, trackedCount, selectedCount,
  isLocalRunning, isLocalPaused, localSummary, onRunWatchlist, onRunAllVisible, onRunSelected, onPauseLocal, onResumeLocal, onCancelLocal,
  rows = [], resolvedBalances = {}, customChains = [], statusFilter, onStatusFilterChange, onSheetBalanceChecked, onSheetSyncFailures, onSheetBalanceLoopCompleted,
}: SheetWalletsBarProps): React.ReactElement => {
  const storeCustomChains = useWalletStore(selectCustomChains), tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)
  const [isSheetRunning, setIsSheetRunning] = useState<boolean>(false), [isSheetPaused, setIsSheetPaused] = useState<boolean>(false)
  const [sheetProgress, setSheetProgress] = useState<SheetBalanceFlowProgress | null>(null)
  const cancelRef = useRef<boolean>(false), pausedRef = useRef<boolean>(false), runIdRef = useRef<number>(0)

  const checkSingleAddress = useCallback(async (item: SheetCheckItem, chain: string): Promise<RowBalanceState> => {
    const trimmedCustomRpc = customRpcUrl.trim() || undefined, effectiveRpcUrls = trimmedCustomRpc ? { ...rpcUrls, [chain]: trimmedCustomRpc } : rpcUrls
    const state = await fetchAddressBalanceQueued({ address: item.address, chain, customChains: storeCustomChains, tokens, rpcUrls: effectiveRpcUrls, customRpcUrl: trimmedCustomRpc, bypassCache: true })
    onSheetBalanceChecked?.(item, chain, state)
    return state
  }, [storeCustomChains, tokens, rpcUrls, customRpcUrl, onSheetBalanceChecked])

  const handleRunSheetScope = async (mode: SheetCheckScopeMode, includeRunResults: boolean, allowedMineAddresses: ReadonlySet<string>): Promise<void> => {
    if (isSheetRunning) return
    const runId = ++runIdRef.current
    cancelRef.current = false; pausedRef.current = false; setIsSheetPaused(false); setIsSheetRunning(true)
    try {
      const finalProgress = await runSheetBalanceFlowLoop({
        batchSize: 50, pauseBetweenBatchesSec, mode, olderThanHours: getBalanceFreshnessHours(),
        includeRunResults, allowedMineAddresses,
        ...(targetChain && targetChain !== 'all' ? { targetChain } : {}),
        shouldCancel: () => cancelRef.current || runIdRef.current !== runId,
        isPaused: () => pausedRef.current && !cancelRef.current && runIdRef.current === runId,
        checkSingleAddress, fetchCurrentPrices: defaultFetchSheetPrices,
        onBatchSyncFailures: (failedItems) => { if (runIdRef.current === runId) onSheetSyncFailures?.(failedItems) },
        onProgress: (snap) => { if (runIdRef.current === runId) setSheetProgress({ ...snap }) },
      })
      if (runIdRef.current === runId) { setSheetProgress({ ...finalProgress }); onSheetBalanceLoopCompleted?.(finalProgress) }
    } finally {
      if (runIdRef.current === runId) { pausedRef.current = false; setIsSheetRunning(false); setIsSheetPaused(false) }
    }
  }

  return (
    <div className="border-b border-slate-800 bg-slate-950/60 px-4 py-3 space-y-2.5">
      <WalletsCheckBalancesPanel
        rows={rows} resolvedBalances={resolvedBalances} targetChain={targetChain} trackedCount={trackedCount} selectedCount={selectedCount}
        pauseBetweenBatchesSec={pauseBetweenBatchesSec} onPauseBetweenBatchesChange={onPauseBetweenBatchesChange}
        customRpcUrl={customRpcUrl} onCustomRpcUrlChange={onCustomRpcUrlChange}
        hourlyQuotaLeft={hourlyQuotaLeft} onQuotaConfigChange={onQuotaConfigChange} cooldownSec={cooldownSec}
        isLocalRunning={isLocalRunning} isLocalPaused={isLocalPaused} localSummary={localSummary}
        onRunWatchlist={onRunWatchlist} onRunAllVisible={onRunAllVisible} onRunSelected={onRunSelected}
        onPauseLocal={onPauseLocal} onResumeLocal={onResumeLocal} onCancelLocal={onCancelLocal}
        isSheetRunning={isSheetRunning} isSheetPaused={isSheetPaused} sheetProgress={sheetProgress}
        onRunSheetScope={(m, inc, set) => void handleRunSheetScope(m, inc, set)}
        onPauseSheet={() => { pausedRef.current = true; setIsSheetPaused(true); setSheetProgress((p) => (p ? { ...p, isPaused: true, statusText: 'Paused' } : null)) }}
        onResumeSheet={() => { pausedRef.current = false; setIsSheetPaused(false); setSheetProgress((p) => (p ? { ...p, isPaused: false, statusText: 'Resuming...' } : null)) }}
        onCancelSheet={() => { cancelRef.current = true; pausedRef.current = false; setIsSheetPaused(false); setSheetProgress((p) => (p ? { ...p, cancelled: true, isPaused: false, statusText: 'Cancelled' } : null)) }}
      />
      <PerChainValueTable
        rows={rows}
        resolvedBalances={resolvedBalances}
        customChains={customChains}
        statusFilter={statusFilter}
        onStatusFilterChange={onStatusFilterChange}
        compact
      />
    </div>
  )
}


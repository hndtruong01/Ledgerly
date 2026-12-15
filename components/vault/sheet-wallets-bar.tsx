// components/vault/sheet-wallets-bar.tsx — Unified non-blocking Check balances bar (enqueues MongoDB scopes locally, reuses sheetListForCheck only on explicit Sheet-mode start) + Per-Chain Value Table
'use client'

import { PerChainValueTable } from '@/components/vault/per-chain-value-table'
import type { BalanceFilterStatus } from '@/components/vault/wallet-balance-types'
import { WalletsCheckBalancesPanel } from '@/components/vault/wallets-check-balances-panel'
import type { StorageBackendId } from '@/lib/storage-backend'
import {
  type BalanceScopeSelection,
  formatBalanceScopeLabel,
  rowsToBalanceTaskItems,
  scopeModeFromSelection,
  selectBalanceScopeRows,
} from '@/lib/tasks/balance-scope-helpers'
import { useBackgroundTaskStore } from '@/store/background-tasks'
import type { ChainConfig, RowBalanceState, UnifiedWalletRow } from '@/types/wallet'

export interface SheetWalletsBarProps {
  storageMode?: StorageBackendId
  targetChain?: string
  includeTokens?: boolean
  customRpcUrl: string
  onCustomRpcUrlChange: (url: string) => void
  pauseBetweenBatchesSec: number
  onPauseBetweenBatchesChange: (sec: number) => void
  hourlyQuotaLeft: number
  onQuotaConfigChange: () => void
  cooldownSec: number
  trackedCount: number
  selectedCount: number
  selectedRows?: readonly UnifiedWalletRow[]
  rows?: readonly UnifiedWalletRow[]
  visibleRows?: readonly UnifiedWalletRow[]
  resolvedBalances?: Readonly<Record<string, RowBalanceState>>
  customChains?: readonly ChainConfig[]
  statusFilter?: BalanceFilterStatus
  onStatusFilterChange?: (next: BalanceFilterStatus) => void
  onToast?: (kind: 'saved' | 'deleted' | 'checked', message: string) => void
}

export const SheetWalletsBar = ({
  storageMode = 'mongodb',
  targetChain,
  includeTokens = false,
  customRpcUrl,
  onCustomRpcUrlChange,
  pauseBetweenBatchesSec,
  onPauseBetweenBatchesChange,
  hourlyQuotaLeft,
  onQuotaConfigChange,
  cooldownSec,
  trackedCount,
  selectedCount,
  selectedRows = [],
  rows = [],
  visibleRows,
  resolvedBalances = {},
  customChains = [],
  statusFilter,
  onStatusFilterChange,
  onToast,
}: SheetWalletsBarProps): React.ReactElement => {
  const handleRunScope = async (
    scope: BalanceScopeSelection,
    includeRunResults: boolean,
    allowedMineAddresses: ReadonlySet<string>,
    freshHours: number,
    dustUsd: number,
  ): Promise<void> => {
    const useExplicitSheet = storageMode === 'sheet' && scope.startsWith('sheet:')
    const enqueue = useBackgroundTaskStore.getState().enqueueWalletBalanceCheck
    if (useExplicitSheet) {
      const mode = scopeModeFromSelection(scope)
      const res = await enqueue({
        label: `Sheet ${mode} check`,
        scopeKey: `sheet:${mode}:${targetChain ?? 'all'}:${includeRunResults ? 'all' : 'mine'}`,
        cooldownSec: pauseBetweenBatchesSec,
        sheetConfig: {
          mode,
          olderThanHours: freshHours,
          includeRunResults,
          allowedMineAddresses: Array.from(allowedMineAddresses),
          ...(targetChain && targetChain !== 'all' ? { targetChain } : {}),
          ...(customRpcUrl.trim() ? { customRpcUrl: customRpcUrl.trim() } : {}),
        },
      })
      onToast?.('checked', res.accepted ? `Started background Sheet check (${mode})` : 'That Sheet balance check is already queued or running')
      return
    }

    const basePool = scope === 'all-visible' && visibleRows ? visibleRows : includeRunResults ? rows : rows.filter((r) => allowedMineAddresses.has(r.address.toLowerCase()) || (r.walletId ? allowedMineAddresses.has(r.walletId) : false))
    const matchedRows = selectBalanceScopeRows({
      scope,
      scopedRows: basePool.length > 0 || scope === 'all-visible' ? basePool : rows,
      selectedRows,
      resolvedBalances,
      targetChain,
      freshHours,
      dustUsd,
      customChains,
    })
    const items = rowsToBalanceTaskItems({ rows: matchedRows, targetChain, includeTokens, customRpcUrl })
    if (items.length === 0) {
      onToast?.('checked', 'No wallets matched that balance check scope')
      return
    }
    const label = formatBalanceScopeLabel(scope, items.length)
    const res = await enqueue({
      label,
      scopeKey: `wallets:${scope}:${targetChain ?? 'all'}:${includeTokens ? 'tok' : 'nat'}:${items.length}`,
      addresses: items,
      cooldownSec: pauseBetweenBatchesSec,
    })
    onToast?.('checked', res.accepted ? `Started ${label}` : 'A balance check for that scope is already queued or running')
  }

  return (
    <div className="border-b border-slate-800 bg-slate-950/60 px-4 py-3 space-y-2.5">
      <WalletsCheckBalancesPanel
        rows={rows}
        resolvedBalances={resolvedBalances}
        targetChain={targetChain}
        trackedCount={trackedCount}
        selectedCount={selectedCount}
        pauseBetweenBatchesSec={pauseBetweenBatchesSec}
        onPauseBetweenBatchesChange={onPauseBetweenBatchesChange}
        customRpcUrl={customRpcUrl}
        onCustomRpcUrlChange={onCustomRpcUrlChange}
        hourlyQuotaLeft={hourlyQuotaLeft}
        onQuotaConfigChange={onQuotaConfigChange}
        cooldownSec={cooldownSec}
        onRunScope={(scope, inc, mineSet, fh, dust) => void handleRunScope(scope, inc, mineSet, fh, dust)}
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


// components/vault/sheet-wallets-bar.tsx — Wallets table toolbar extension for Sheet mode: storage switcher, Sync from Sheet, Migrate to Sheet, Check balances (Sheet), and per-chain value table
'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, FileSpreadsheet, Loader2, RefreshCw, UploadCloud } from 'lucide-react'
import { PerChainValueTable } from '@/components/vault/per-chain-value-table'
import { SheetBalanceFlowControls } from '@/components/vault/sheet-balance-flow-controls'
import { SheetRoutingToggle } from '@/components/vault/sheet-routing-toggle'
import type { BalanceFilterStatus } from '@/components/vault/wallet-balance-types'
import type { SheetBalanceFlowProgress, SheetCheckItem } from '@/lib/sheets/balance-flow'
import {
  checkSheetPingStatus,
  getInMemorySheetSyncState,
  loadWalletsFromSheet,
  type SheetSyncState,
} from '@/lib/sheets/wallets-sync'
import type { ChainConfig, RowBalanceState, UnifiedWalletRow } from '@/types/wallet'

export interface SheetWalletsBarProps {
  onWalletsLoaded: () => void
  onOpenMigrate: () => void
  targetChain?: string
  customRpcUrl?: string
  rows?: readonly UnifiedWalletRow[]
  resolvedBalances?: Readonly<Record<string, RowBalanceState>>
  customChains?: readonly ChainConfig[]
  statusFilter?: BalanceFilterStatus
  onStatusFilterChange?: (next: BalanceFilterStatus) => void
  onSheetBalanceChecked?: (item: SheetCheckItem, chain: string, state: RowBalanceState) => void
  onSheetBalanceLoopCompleted?: (progress: SheetBalanceFlowProgress) => void
}

export const SheetWalletsBar = ({
  onWalletsLoaded,
  onOpenMigrate,
  targetChain,
  customRpcUrl,
  rows = [],
  resolvedBalances = {},
  customChains = [],
  statusFilter,
  onStatusFilterChange,
  onSheetBalanceChecked,
  onSheetBalanceLoopCompleted,
}: SheetWalletsBarProps): React.ReactElement => {
  const [syncState, setSyncState] = useState<SheetSyncState>(() => getInMemorySheetSyncState())
  const [isSyncing, setIsSyncing] = useState<boolean>(false)
  const [statusText, setStatusText] = useState<string>('Checking…')
  const [overviewUrl, setOverviewUrl] = useState<string | null>(null)

  useEffect(() => {
    void checkSheetPingStatus().then((res) => {
      setStatusText(res.status)
      if (res.overviewUrl) setOverviewUrl(res.overviewUrl)
    })
  }, [])

  const handleSyncFromSheet = async (): Promise<void> => {
    if (isSyncing) return
    setIsSyncing(true)
    try {
      const res = await loadWalletsFromSheet()
      setSyncState(res.state)
      setStatusText(res.state.lastStatus ?? 'OK')
      if (res.state.overviewUrl) setOverviewUrl(res.state.overviewUrl)
      onWalletsLoaded()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sync failed'
      setStatusText(`Error: ${msg}`)
    } finally {
      setIsSyncing(false)
    }
  }

  return (
    <div className="border-b border-slate-800 bg-slate-950/60">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <SheetRoutingToggle compact />
          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void handleSyncFromSheet()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-300 hover:bg-sky-900/50 hover:text-sky-100 cursor-pointer disabled:opacity-50 font-mono"
            title="Load sheetListIndex and sheetList per date in 500-item chunks into memory"
          >
            {isSyncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>Sync from Sheet</span>
          </button>
          <button
            type="button"
            onClick={onOpenMigrate}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50 hover:text-emerald-100 cursor-pointer font-mono"
            title="Migrate MongoDB wallets to Google Sheets in batches of 200"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Migrate to Sheet</span>
          </button>
          <SheetBalanceFlowControls
            targetChain={targetChain}
            customRpcUrl={customRpcUrl}
            rows={rows}
            resolvedBalances={resolvedBalances}
            onBalanceChecked={onSheetBalanceChecked}
            onLoopCompleted={onSheetBalanceLoopCompleted}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Sheet: <strong className={statusText.includes('Online') || statusText.includes('OK') ? 'text-emerald-300' : 'text-slate-300'}>{statusText}</strong></span>
            {syncState.totalItems > 0 && <span className="text-slate-500">({syncState.totalItems} cached)</span>}
          </span>
          {overviewUrl && (
            <a
              href={overviewUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-200 hover:underline"
              title="Open Google Sheet overview"
            >
              <span>Overview</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {rows.length > 0 && (
        <div className="px-4 pb-3">
          <PerChainValueTable
            rows={rows}
            resolvedBalances={resolvedBalances}
            customChains={customChains}
            statusFilter={statusFilter}
            onStatusFilterChange={onStatusFilterChange}
            compact
          />
        </div>
      )}
    </div>
  )
}


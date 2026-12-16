// components/vault/vanity-history-expanded-row.tsx — Expandable run wallets panel with 50+200 pagination, virtualized rows, balance checking, and "Add to list"
'use client'

import { useState } from 'react'
import { Check, Copy, FolderPlus, RefreshCw } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import { RUN_WALLETS_PAGE_LIMIT, useRunWalletsController } from '@/components/vault/use-run-wallets-controller'
import { classifyWalletBalance, hasPositiveBalance } from '@/components/vault/wallet-balance-types'
import { getMemberListIdsForRow } from '@/lib/named-lists'
import { getCachedBatchSecret } from '@/lib/secret-batch-client'
import type { MergedVanityRunEntry, RunWalletPublicItem } from '@/lib/sheets/runs-client'
import { useWalletStore } from '@/store/wallets'

const ROW_HEIGHT_PX = 56, VIEWPORT_HEIGHT_PX = 440, OVERSCAN_ROWS = 6
export interface VanityHistoryExpandedRowProps { run: MergedVanityRunEntry }

export const VanityHistoryExpandedRow = ({ run }: VanityHistoryExpandedRowProps): React.ReactElement => {
  const revealLocalSecret = useWalletStore((s) => s.revealSecret)
  const [copiedId, setCopiedId] = useState<string | null>(null), [scrollTop, setScrollTop] = useState<number>(0)
  const {
    loadedWallets, totalAvailableCount, hasMorePages, loading, loadingMore, isCheckingBatch, remainingChecks,
    secretTick, lists, targetListId, selectedIds, allSelected, addedNotice, statusNote, customChains,
    resolvedBalances, rowKeyFor, setTargetListId, toggleSelectAll, toggleSelectRow,
    loadRunWallets, loadNextPage, handleAddSelectedToList, handleCheckRow, handleCheckSelected,
  } = useRunWalletsController(run)

  const handleCopySecret = (itemId: string, secretText: string): void => {
    void navigator.clipboard.writeText(secretText).then(() => { setCopiedId(itemId); window.setTimeout(() => setCopiedId((c) => (c === itemId ? null : c)), 1500) }).catch(() => {})
  }

  const handleScrollContainer = (e: React.UIEvent<HTMLDivElement>): void => {
    const el = e.currentTarget
    setScrollTop(el.scrollTop)
    if (hasMorePages && !loadingMore && el.scrollHeight - el.scrollTop - el.clientHeight < 120) void loadNextPage()
  }

  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT_PX) - OVERSCAN_ROWS)
  const endIndex = Math.min(loadedWallets.length, startIndex + Math.ceil(VIEWPORT_HEIGHT_PX / ROW_HEIGHT_PX) + OVERSCAN_ROWS * 2)
  const virtualRows = loadedWallets.slice(startIndex, endIndex)
  const topSpacerPx = startIndex * ROW_HEIGHT_PX, bottomSpacerPx = Math.max(0, (loadedWallets.length - endIndex) * ROW_HEIGHT_PX)

  const renderBalanceCell = (item: RunWalletPublicItem): React.ReactElement => {
    const activeBalance = resolvedBalances[rowKeyFor(item)], isChecking = Boolean(activeBalance?.isRefreshing)
    const balInfo = classifyWalletBalance(activeBalance, item.chainFamily, item.chain, customChains)
    const stateBadgeClass = balInfo.checkState === 'fresh' ? 'bg-sky-950/70 text-sky-300 border-sky-500/40'
      : balInfo.checkState === 'stale' ? 'bg-amber-950/70 text-amber-300 border-amber-500/40'
        : balInfo.checkState === 'error' ? 'bg-rose-950/70 text-rose-300 border-rose-500/40' : 'bg-slate-900 text-slate-400 border-slate-700'
    return (
      <div title={balInfo.tooltip} className="inline-flex flex-col justify-center gap-0.5 leading-tight">
        <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
          {isChecking ? <span className="inline-flex items-center gap-1 text-sky-300 text-[11px]"><RefreshCw className="w-3 h-3 animate-spin shrink-0" /><span>Checking…</span></span> : (
            <>
              <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
              <span className={balInfo.mainAmountText ? 'text-emerald-300 font-semibold text-[11px]' : 'text-slate-300 text-[11px]'}>{balInfo.mainAmountText ?? balInfo.statusLabel}</span>
              <span className={`px-1.5 py-0.2 text-[9px] rounded border ${stateBadgeClass}`}>{balInfo.checkLabel}</span>
              {balInfo.valueLabel && <span className="px-1.5 py-0.2 text-[9px] rounded border border-slate-700 bg-slate-900 text-slate-300">{balInfo.valueLabel}</span>}
            </>
          )}
          {activeBalance?.syncFailed && <span className="px-1 py-0.2 text-[9px] rounded bg-amber-950/80 text-amber-300 border border-amber-500/50">Not synced</span>}
        </div>
        {!isChecking && balInfo.checkedTimeShort && <span className="text-[9px] text-slate-400">Checked {balInfo.checkedTimeShort}</span>}
      </div>
    )
  }

  return (
    <div className="p-3.5 bg-slate-950/90 border-t border-slate-800 space-y-2.5" data-secret-tick={secretTick}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-200">Run Wallets ({loadedWallets.length}{totalAvailableCount > loadedWallets.length ? ` / ${totalAvailableCount}` : ''}) · Run ID: <code className="text-sky-300">{run.id}</code></span>
          {loadingMore && <span className="text-sky-300 font-mono text-[11px]">Loading +200…</span>}
          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300">Quota {remainingChecks}/60</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-sans">
          {statusNote && <span className="text-sky-300 font-mono text-[11px]">{statusNote}</span>}
          {addedNotice && <span className="text-emerald-300 font-mono text-[11px]">{addedNotice}</span>}
          {loadedWallets.length > 0 && (
            <>
              <button type="button" disabled={selectedIds.size === 0 || isCheckingBatch} onClick={() => void handleCheckSelected()} title={`Check balances for ${selectedIds.size} selected wallet(s) via background tasks (50/batch, 60s cadence)`} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-sky-400 text-slate-950 rounded hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
                <RefreshCw className={`w-3 h-3 ${isCheckingBatch ? 'animate-spin' : ''}`} /><span>{isCheckingBatch ? 'Checking…' : `Check selected (${selectedIds.size})`}</span>
              </button>
              <select value={targetListId} onChange={(e) => setTargetListId(e.target.value)} aria-label="Target list for run wallets" className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-base sm:text-[11px]">
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <button type="button" disabled={selectedIds.size === 0} onClick={() => void handleAddSelectedToList()} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-400 text-slate-950 rounded hover:bg-emerald-300 disabled:opacity-40 cursor-pointer">
                <FolderPlus className="w-3 h-3" /><span>Add to list ({selectedIds.size})</span>
              </button>
            </>
          )}
          {hasMorePages && (
            <button type="button" disabled={loadingMore} onClick={() => void loadNextPage()} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-sky-300 bg-slate-900 border border-sky-500/40 hover:bg-slate-800 rounded cursor-pointer disabled:opacity-40">
              <span>{loadingMore ? 'Loading…' : `Load more (+${RUN_WALLETS_PAGE_LIMIT})`}</span>
            </button>
          )}
          <button type="button" onClick={() => { setScrollTop(0); void loadRunWallets(true) }} disabled={loading} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /><span>Reload listByRun</span>
          </button>
        </div>
      </div>
      {loading && loadedWallets.length === 0 ? (
        <div className="py-4 text-center text-xs text-slate-400">Loading first 50 wallets for run {run.id} via listByRun…</div>
      ) : loadedWallets.length === 0 ? (
        <div className="py-4 text-center text-xs text-slate-500">No saved wallets returned for this run ({run.matchCount} found, {run.savedCount} saved).</div>
      ) : (
        <div onScroll={handleScrollContainer} style={{ maxHeight: `${VIEWPORT_HEIGHT_PX}px` }} className="overflow-auto border border-slate-800 rounded">
          <table className="w-full text-left border-collapse text-xs font-mono">
            <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400">
              <tr className="border-b border-slate-800">
                <th className="py-2 px-2 w-8"><input type="checkbox" aria-label="Select all run wallets" checked={allSelected} onChange={toggleSelectAll} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></th>
                <th className="py-2 px-2.5">Address &amp; Label</th><th className="py-2 px-2.5">Pattern</th><th className="py-2 px-2.5">Rarity Score</th>
                <th className="py-2 px-2.5">Balance State</th><th className="py-2 px-2.5">Key / Secret (Batch Client)</th><th className="py-2 px-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {topSpacerPx > 0 && <tr aria-hidden="true"><td colSpan={7} style={{ height: `${topSpacerPx}px` }} /></tr>}
              {virtualRows.map((item) => {
                const activeBalance = resolvedBalances[rowKeyFor(item)], isChecking = Boolean(activeBalance?.isRefreshing), isFunded = hasPositiveBalance(activeBalance)
                const batchSecret = getCachedBatchSecret(item.walletId, item.address), localSecret = revealLocalSecret(item.walletId)
                const secretText = batchSecret?.secret ?? localSecret?.privateKey ?? localSecret?.seedPhrase ?? localSecret?.wif ?? localSecret?.secret ?? null
                const inLists = getMemberListIdsForRow({ walletId: item.walletId, address: item.address, chain: item.chain })
                const rowClass = `h-14 ${isFunded ? 'bg-emerald-950/25 hover:bg-emerald-950/35' : selectedIds.has(item.id) ? 'bg-sky-950/20 hover:bg-slate-900/50' : 'hover:bg-slate-900/50'}`
                return (
                  <tr key={item.id} className={rowClass}>
                    <td className="h-14 py-1 px-2 w-8"><input type="checkbox" aria-label={`Select ${item.label}`} checked={selectedIds.has(item.id)} onChange={() => toggleSelectRow(item.id)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></td>
                    <td className="h-14 py-1 px-2.5"><div className="flex items-center gap-1.5 whitespace-nowrap"><span className="text-slate-100 font-semibold truncate max-w-[160px]">{item.label}</span>{inLists.length > 0 && <span className="px-1.5 py-0.2 text-[9px] rounded bg-emerald-950/60 border border-emerald-700/60 text-emerald-300">Mine ({inLists.length})</span>}</div><div className="text-sky-400 text-[11px] whitespace-nowrap"><Eip8117Address address={item.address} /></div></td>
                    <td className="h-14 py-1 px-2.5 text-slate-200 whitespace-nowrap">{item.pattern}</td>
                    <td className="h-14 py-1 px-2.5 whitespace-nowrap"><span className="px-2 py-0.5 rounded border border-purple-500/40 bg-purple-950/40 text-purple-200 text-[11px]">{item.specialScore} pts · {item.specialTier}</span></td>
                    <td className="h-14 py-1 px-2.5">{renderBalanceCell(item)}</td>
                    <td className="h-14 py-1 px-2.5 max-w-[260px]">{secretText ? <div className="flex items-center justify-between gap-1.5 bg-slate-900 border border-slate-800 rounded px-2 py-1"><span className="text-amber-200 text-[11px] truncate">{secretText}</span><button type="button" onClick={() => handleCopySecret(item.id, secretText)} className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer shrink-0">{copiedId === item.id ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}<span>{copiedId === item.id ? 'Copied' : 'Copy'}</span></button></div> : <span className="text-slate-500 text-[11px]">{item.type === 'watch' ? 'Watch-only' : 'Not in batch cache'}</span>}</td>
                    <td className="h-14 py-1 px-2.5 text-right whitespace-nowrap font-sans"><button type="button" disabled={isChecking} aria-busy={isChecking} onClick={() => void handleCheckRow(item)} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><RefreshCw className={`w-3 h-3 text-sky-400 shrink-0 ${isChecking ? 'animate-spin' : ''}`} /><span>{isChecking ? 'Checking…' : 'Check'}</span></button></td>
                  </tr>
                )
              })}
              {bottomSpacerPx > 0 && <tr aria-hidden="true"><td colSpan={7} style={{ height: `${bottomSpacerPx}px` }} /></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

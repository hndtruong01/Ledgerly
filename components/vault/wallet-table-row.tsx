// components/vault/wallet-table-row.tsx — Wallets table row with per-row Chain selector next to Check, "Check all chains" menu action, native symbol Balance cell, and 15s Reveal
'use client'

import { useEffect, useRef, useState } from 'react'
import { Bookmark, BookmarkCheck, Check, Copy, Edit3, ExternalLink, Eye, EyeOff, GitBranchPlus, Layers, MoreHorizontal, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { RowSecretRevealPanel } from '@/components/vault/row-secret-reveal-panel'
import { classifyWalletBalance, hasPositiveBalance, persistedSnapshotToRowBalance, type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { getChainRegistryEntry } from '@/lib/chains/registry'
import type { ChainConfig } from '@/types/wallet'

interface WalletTableRowProps {
  row: UnifiedWalletRow
  balance?: RowBalanceState
  chainBalancesMap?: Record<string, RowBalanceState>
  evmChains: ChainConfig[]
  selected: boolean
  isRevealed: boolean
  revealedSecret: string | null
  isWatchlistFull?: boolean
  onToggleSelect: (rowKey: string) => void
  onToggleReveal: (row: UnifiedWalletRow) => void
  onHideReveal: () => void
  onDeriveNextAddress: (row: UnifiedWalletRow) => Promise<void>
  onSaveLabel: (walletId: string, newLabel: string) => Promise<void>
  onToggleTrack: (row: UnifiedWalletRow) => void
  onCheckRow: (row: UnifiedWalletRow, targetChain?: string) => void
  onCheckAllChains: (row: UnifiedWalletRow) => void
  onDeleteRow: (row: UnifiedWalletRow) => void
  onCopyAddressNotice: (row: UnifiedWalletRow) => void
}

export const WalletTableRow = ({
  row, balance, chainBalancesMap, evmChains, selected, isRevealed, revealedSecret, isWatchlistFull = false,
  onToggleSelect, onToggleReveal, onHideReveal, onDeriveNextAddress, onSaveLabel, onToggleTrack, onCheckRow, onCheckAllChains, onDeleteRow, onCopyAddressNotice,
}: WalletTableRowProps): React.ReactElement => {
  const [menuOpen, setMenuOpen] = useState<boolean>(false)
  const [copied, setCopied] = useState<boolean>(false)
  const [isEditing, setIsEditing] = useState<boolean>(false)
  const [labelDraft, setLabelDraft] = useState<string>(row.label)
  const [checkChain, setCheckChain] = useState<string>(row.chain)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => { setCheckChain(row.chain) }, [row.chain])

  const isEvm = row.chainFamily === 'evm'
  const activeChainKey = isEvm ? checkChain : row.chain
  const entry = getChainRegistryEntry(activeChainKey, evmChains)
  const activeSnap = row.persistedBalances?.[activeChainKey] ?? (activeChainKey === row.chain ? row.persistedBalance : undefined)
  const activeBalance =
    chainBalancesMap?.[`${activeChainKey}:${row.address.toLowerCase()}`] ??
    (activeChainKey === row.chain ? balance : activeSnap ? persistedSnapshotToRowBalance(activeSnap, activeChainKey) : undefined)

  const isChecking = Boolean(activeBalance?.isRefreshing)
  const isFunded = hasPositiveBalance(activeBalance)
  const balInfo = classifyWalletBalance(activeBalance, row.chainFamily, activeChainKey, evmChains)
  const editableId = row.walletId ?? row.trackedId
  const needsBackupBadge = row.hasSecret && !row.exportedAt
  const explorerUrl = entry.explorer.address(row.address)
  const chainBadgeText = row.chainFamily === 'bitcoin' ? `BTC${row.addressType ? ` · ${row.addressType}` : ''}` : `${entry.name} (${entry.symbol})`
  const secretKeyLabel = row.walletType === 'key' ? (row.chainFamily === 'bitcoin' ? 'WIF' : row.chainFamily === 'solana' ? 'Base58 Key' : 'Key') : 'Seed'

  useEffect(() => {
    if (!menuOpen) return
    const handleClickOutside = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [menuOpen])

  const handleCopyAddress = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(row.address)
      setCopied(true)
      setTimeout(() => { setCopied(false); setMenuOpen(false) }, 1200)
    } catch { setCopied(false) }
    if (row.hasSecret) onCopyAddressNotice(row)
  }

  const handleCommitLabel = async (): Promise<void> => {
    if (editableId && labelDraft.trim()) await onSaveLabel(editableId, labelDraft.trim())
    setIsEditing(false)
  }

  return (
    <>
      <tr className={`transition-colors ${isFunded ? 'bg-emerald-950/25 hover:bg-emerald-950/35' : selected ? 'bg-sky-950/15 hover:bg-slate-900/70' : 'hover:bg-slate-900/70'}`}>
        <td className="py-2.5 px-2 sm:px-3 w-9">
          <input type="checkbox" checked={selected} onChange={() => onToggleSelect(row.rowKey)} aria-label={`Select ${row.label}`} className="rounded border-slate-700 bg-slate-950 text-sky-400 focus:ring-0 cursor-pointer" />
        </td>

        <td className="py-2.5 px-2 sm:px-3 w-40 sm:w-48 truncate">
          {isEditing && editableId ? (
            <div className="flex items-center gap-1">
              <input type="text" value={labelDraft} onChange={(e) => setLabelDraft(e.target.value)} className="w-24 px-1.5 py-0.5 text-xs bg-slate-950 border border-sky-500 rounded text-slate-100" />
              <button type="button" onClick={() => void handleCommitLabel()} className="px-1.5 py-0.5 text-[11px] bg-sky-400 text-slate-950 font-semibold rounded cursor-pointer">Save</button>
            </div>
          ) : (
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-1 flex-wrap min-w-0">
                <span className="text-xs font-semibold text-slate-100 truncate max-w-[130px] sm:max-w-[160px]" title={row.label}>{row.label}</span>
                {row.isTracked && <span title="Tracked in Watchlist"><BookmarkCheck className="w-3 h-3 text-emerald-400 shrink-0" /></span>}
                {isFunded && <span className="px-1 py-0.2 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">Funded</span>}
                {needsBackupBadge && (
                  <span title="Secret stored locally without a backup export" className="px-1.5 py-0.2 text-[9px] font-mono font-semibold uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/50 shrink-0">
                    Not backed up
                  </span>
                )}
                {row.verifiedRestore && (
                  <span title="Restore verified by user" className="inline-flex items-center gap-0.5 px-1 py-0.2 text-[9px] font-mono uppercase rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shrink-0">
                    <ShieldCheck className="w-2.5 h-2.5" /><span>Verified</span>
                  </span>
                )}
                {editableId && (
                  <button type="button" onClick={() => { setLabelDraft(row.label); setIsEditing(true) }} className="text-slate-500 hover:text-slate-300 cursor-pointer shrink-0" title="Edit label"><Edit3 className="w-3 h-3" /></button>
                )}
              </div>
              <span className="text-[10px] font-mono text-slate-500 sm:hidden truncate">{row.address.slice(0, 6)}…{row.address.slice(-4)} · {chainBadgeText}</span>
            </div>
          )}
        </td>

        <td className="py-2.5 px-2 w-28 whitespace-nowrap">
          <div className="flex flex-col gap-1 items-start">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 text-[9px] font-mono font-semibold uppercase rounded border bg-slate-900/90 text-slate-200 border-slate-700">
              <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
              <span>{chainBadgeText}</span>
            </span>
            {row.walletType === 'key' ? (
              <span className="inline-block px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-violet-500/15 text-violet-300 border border-violet-500/40">
                {secretKeyLabel}
              </span>
            ) : row.walletType === 'seed' ? (
              <span className="inline-block px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-sky-500/15 text-sky-300 border border-sky-500/40">Seed</span>
            ) : (
              <span className="inline-block px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-slate-800/90 text-slate-300 border border-slate-700">Watch</span>
            )}
          </div>
        </td>

        <td className="hidden md:table-cell py-2.5 px-3 w-24 whitespace-nowrap truncate text-xs text-slate-400 font-mono" title={row.batchId ?? row.batchTag}>
          {row.batchId ? `${row.batchTag} (${row.batchId})` : row.batchTag}
        </td>

        <td className="hidden sm:table-cell py-2.5 px-3 w-40 lg:w-52 font-mono text-xs text-sky-400 tabular-nums whitespace-nowrap truncate" title={row.address}>
          <div className="inline-flex items-center gap-1.5 max-w-full min-w-0">
            <span className="hidden lg:inline truncate">{row.address}</span>
            <span className="lg:hidden truncate">{row.address.slice(0, 8)}…{row.address.slice(-6)}</span>
            <a href={explorerUrl} target="_blank" rel="noopener noreferrer" title={`Open ${row.address} in ${entry.name} explorer`} className="text-slate-400 hover:text-sky-300 shrink-0">
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </td>

        <td className="py-2.5 px-2 sm:px-3 w-40 whitespace-nowrap">
          <div title={balInfo.tooltip} className="inline-flex flex-col gap-0.5 px-2 py-1 rounded border border-slate-800/90 bg-slate-950/80 cursor-help max-w-full truncate">
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
              {balInfo.mainAmountText ? (
                <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums truncate">{balInfo.mainAmountText}</span>
              ) : (
                <span className="font-mono text-[11px] text-slate-300 tabular-nums truncate">{balInfo.statusLabel}</span>
              )}
              <span className="px-1 py-0.2 text-[9px] font-mono rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">{entry.symbol}</span>
            </div>
            {balInfo.checkedTimeShort && <span className="text-[10px] font-mono text-slate-400 tabular-nums truncate">Checked {balInfo.checkedTimeShort}</span>}
          </div>
        </td>

        <td className="hidden sm:table-cell py-2.5 px-2.5 w-36 font-mono text-xs whitespace-nowrap truncate">
          {row.secretState === 'stored' ? (
            isRevealed ? (
              <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold select-none text-[11px]">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <span>Revealed below</span>
              </span>
            ) : (
              <div className="flex flex-col gap-0.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300" title="Secret on this device only — never synced to MongoDB">
                  <span>Stored on this device</span>
                </span>
                <span className="text-[10px] text-slate-500">Secret on this device only</span>
              </div>
            )
          ) : row.secretState === 'missing' ? (
            <span className="inline-block px-2 py-0.5 text-[11px] font-mono font-bold text-rose-300 bg-rose-950/70 border border-rose-500/60 rounded">
              Missing
            </span>
          ) : (
            <span className="text-slate-500 select-none text-[11px]">Watch-only</span>
          )}
        </td>

        <td className="py-2.5 px-2 sm:px-3 w-52 sm:w-64 text-right whitespace-nowrap">
          <div className="inline-flex items-center justify-end gap-1 relative" ref={menuRef}>
            {isEvm && (
              <select
                aria-label={`Select chain to check for ${row.label}`}
                value={checkChain}
                onChange={(e) => setCheckChain(e.target.value)}
                className="h-6 max-w-[92px] rounded border border-slate-800 bg-slate-950 px-1 text-[10px] font-mono text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer"
              >
                {evmChains.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={isChecking}
              onClick={() => onCheckRow(row, activeChainKey)}
              title={`Check ${entry.name} (${entry.symbol}) balance`}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} />
              <span>Check</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyAddress()}
              title="Copy address"
              className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-semibold text-sky-200 bg-sky-950/70 border border-sky-500/40 rounded hover:bg-sky-900/80 cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-sky-400" />}
            </button>

            <button type="button" aria-label="Row actions menu" onClick={() => setMenuOpen((p) => !p)} className="p-1 text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer">
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-8 z-30 w-52 rounded-md border border-slate-700 bg-slate-950 py-1 shadow-xl text-left text-xs">
                {isEvm && (
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onCheckAllChains(row) }}
                    className="w-full px-3 py-1.5 flex items-center gap-2 text-emerald-300 hover:bg-slate-900 cursor-pointer font-medium"
                  >
                    <Layers className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Check all chains</span>
                  </button>
                )}

                <button type="button" onClick={() => void handleCopyAddress()} className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-200 hover:bg-slate-900 cursor-pointer">
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                  <span>{copied ? 'Copied address' : 'Copy address'}</span>
                </button>

                <a href={explorerUrl} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)} className="w-full px-3 py-1.5 flex items-center gap-2 text-sky-300 hover:bg-slate-900">
                  <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                  <span>Open in {entry.name} Explorer</span>
                </a>

                {row.walletType === 'seed' && row.isSeedWallet && (
                  <button type="button" onClick={() => { setMenuOpen(false); void onDeriveNextAddress(row) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-sky-300 hover:bg-slate-900 cursor-pointer">
                    <GitBranchPlus className="w-3.5 h-3.5 text-sky-400" />
                    <span>Derive next address</span>
                  </button>
                )}

                {row.hasSecret && row.walletId && (
                  <button type="button" onClick={() => { onToggleReveal(row); setMenuOpen(false) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-amber-300 hover:bg-slate-900 cursor-pointer">
                    {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{isRevealed ? `Hide ${secretKeyLabel}` : `Reveal ${secretKeyLabel}`}</span>
                  </button>
                )}

                <button type="button" disabled={!row.isTracked && isWatchlistFull} onClick={() => { onToggleTrack(row); setMenuOpen(false) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-200 hover:bg-slate-900 disabled:opacity-40 cursor-pointer">
                  {row.isTracked ? <BookmarkCheck className="w-3.5 h-3.5 text-emerald-400" /> : <Bookmark className="w-3.5 h-3.5 text-slate-400" />}
                  <span>{row.isTracked ? 'Untrack wallet' : 'Track wallet'}</span>
                </button>

                <button type="button" onClick={() => { setMenuOpen(false); onDeleteRow(row) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/40 cursor-pointer border-t border-slate-800/80">
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete row</span>
                </button>
              </div>
            )}
          </div>
        </td>
      </tr>
      {row.hasSecret && isRevealed && revealedSecret && (
        <RowSecretRevealPanel
          colSpan={8}
          secret={revealedSecret}
          label={`Revealed ${secretKeyLabel} · ${row.label} (Secret on this device only)`}
          onClose={onHideReveal}
        />
      )}
    </>
  )
}

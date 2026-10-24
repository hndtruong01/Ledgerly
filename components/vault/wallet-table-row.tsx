// components/vault/wallet-table-row.tsx — Wallets table row with Chain badge, Type badge (Seed/Key/WIF/Watch), Explorer link per chain, Secret state column, and 15s WIF/Seed reveal
'use client'

import { useEffect, useRef, useState } from 'react'
import { Bookmark, BookmarkCheck, Check, Copy, Edit3, ExternalLink, Eye, EyeOff, GitBranchPlus, MoreHorizontal, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { RowSecretRevealPanel } from '@/components/vault/row-secret-reveal-panel'
import { classifyWalletBalance, hasPositiveBalance, type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'

interface WalletTableRowProps {
  row: UnifiedWalletRow
  balance?: RowBalanceState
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
  onCheckRow: (row: UnifiedWalletRow) => void
  onDeleteRow: (row: UnifiedWalletRow) => void
  onCopyAddressNotice: (row: UnifiedWalletRow) => void
}

const getExplorerAddressUrl = (chain: string, address: string): string => {
  const c = chain.trim().toLowerCase()
  if (c === 'bitcoin' || c === 'btc') return `https://mempool.space/address/${address}`
  if (c === 'bnb') return `https://bscscan.com/address/${address}`
  if (c === 'polygon') return `https://polygonscan.com/address/${address}`
  if (c === 'arbitrum') return `https://arbiscan.io/address/${address}`
  if (c === 'base') return `https://basescan.org/address/${address}`
  return `https://etherscan.io/address/${address}`
}

const getShortChainBadge = (row: UnifiedWalletRow): string => {
  if (row.chainFamily === 'bitcoin') return `BTC${row.addressType ? ` · ${row.addressType}` : ''}`
  const c = row.chain.trim().toLowerCase()
  if (c === 'ethereum') return 'ETH'
  if (c === 'bnb') return 'BNB'
  if (c === 'polygon') return 'POL'
  if (c === 'arbitrum') return 'ARB'
  if (c === 'base') return 'BASE'
  return row.chain.toUpperCase()
}

export const WalletTableRow = ({
  row, balance, selected, isRevealed, revealedSecret, isWatchlistFull = false,
  onToggleSelect, onToggleReveal, onHideReveal, onDeriveNextAddress, onSaveLabel, onToggleTrack, onCheckRow, onDeleteRow, onCopyAddressNotice,
}: WalletTableRowProps): React.ReactElement => {
  const [menuOpen, setMenuOpen] = useState<boolean>(false)
  const [copied, setCopied] = useState<boolean>(false)
  const [isEditing, setIsEditing] = useState<boolean>(false)
  const [labelDraft, setLabelDraft] = useState<string>(row.label)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const isBitcoin = row.chainFamily === 'bitcoin'
  const isChecking = Boolean(balance?.isRefreshing)
  const isFunded = hasPositiveBalance(balance)
  const balInfo = classifyWalletBalance(balance, row.chainFamily)
  const editableId = row.walletId ?? row.trackedId
  const needsBackupBadge = row.hasSecret && !row.exportedAt
  const explorerUrl = getExplorerAddressUrl(row.chain, row.address)
  const chainBadgeText = getShortChainBadge(row)
  const secretKeyLabel = row.walletType === 'key' ? (isBitcoin ? 'WIF' : 'Key') : 'Seed'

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

        <td className="py-2.5 px-2 w-24 whitespace-nowrap">
          <div className="flex flex-col gap-1 items-start">
            <span className={`inline-block px-1.5 py-0.2 text-[9px] font-mono font-semibold uppercase rounded border ${isBitcoin ? 'bg-amber-500/15 text-amber-300 border-amber-500/40' : 'bg-slate-800/80 text-sky-300 border-slate-700'}`}>
              {chainBadgeText}
            </span>
            {row.walletType === 'key' ? (
              <span title={isBitcoin ? 'Bitcoin WIF private key wallet' : 'Raw secp256k1 private key wallet'} className="inline-block px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-violet-500/15 text-violet-300 border border-violet-500/40">
                {isBitcoin ? 'WIF Key' : 'Key'}
              </span>
            ) : row.walletType === 'seed' ? (
              <span title="BIP-39 HD seed phrase wallet" className="inline-block px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-sky-500/15 text-sky-300 border border-sky-500/40">Seed</span>
            ) : (
              <span title="Watch-only external address (no seed or private key)" className="inline-block px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-slate-800/90 text-slate-300 border border-slate-700">Watch</span>
            )}
          </div>
        </td>

        <td className="hidden md:table-cell py-2.5 px-3 w-24 whitespace-nowrap truncate text-xs text-slate-400 font-mono" title={row.batchId ?? row.batchTag}>
          {row.batchId ? `${row.batchTag} (${row.batchId})` : row.batchTag}
        </td>

        <td className="hidden sm:table-cell py-2.5 px-3 w-40 lg:w-56 font-mono text-xs text-sky-400 tabular-nums whitespace-nowrap truncate" title={row.address}>
          <div className="inline-flex items-center gap-1.5 max-w-full min-w-0">
            <span className="hidden lg:inline truncate">{row.address}</span>
            <span className="lg:hidden truncate">{row.address.slice(0, 8)}…{row.address.slice(-6)}</span>
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open ${row.address} in ${isBitcoin ? 'mempool.space' : 'block explorer'}`}
              className="text-slate-400 hover:text-sky-300 shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </td>

        <td className="py-2.5 px-2 sm:px-3 w-36 whitespace-nowrap">
          <div title={balInfo.tooltip} className="inline-flex flex-col gap-0.5 px-2 py-1 rounded border border-slate-800/90 bg-slate-950/80 cursor-help max-w-full truncate">
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
              {balInfo.mainAmountText ? (
                <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums truncate">{balInfo.mainAmountText}</span>
              ) : (
                <span className="font-mono text-[11px] text-slate-300 tabular-nums truncate">{balInfo.statusLabel}</span>
              )}
              {balance?.isStale && <span className="px-1 py-0.2 text-[9px] font-mono font-semibold uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0">Stale</span>}
            </div>
            {balInfo.checkedTimeShort && <span className="text-[10px] font-mono text-slate-400 tabular-nums truncate">Checked {balInfo.checkedTimeShort}</span>}
          </div>
        </td>

        <td className="hidden sm:table-cell py-2.5 px-2.5 w-40 font-mono text-xs whitespace-nowrap truncate">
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
            <span title="Wallet record has no encrypted secret on this device" className="inline-block px-2 py-0.5 text-[11px] font-mono font-bold text-rose-300 bg-rose-950/70 border border-rose-500/60 rounded">
              Missing
            </span>
          ) : (
            <span className="text-slate-500 select-none text-[11px]">Watch-only</span>
          )}
        </td>

        <td className="py-2.5 px-2 sm:px-3 w-44 sm:w-52 text-right whitespace-nowrap">
          <div className="inline-flex items-center justify-end gap-1.5 relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => void handleCopyAddress()}
              title={row.hasSecret ? 'Copy address and review backup notice' : 'Copy address to clipboard'}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-sky-200 bg-sky-950/70 border border-sky-500/40 rounded hover:bg-sky-900/80 cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-sky-400" />}
              <span>{copied ? 'Copied' : 'Copy address'}</span>
            </button>

            <button type="button" disabled={isChecking} onClick={() => onCheckRow(row)} title={isBitcoin ? 'Check Bitcoin balance via Esplora (mempool.space / blockstream.info)' : 'Manually check native balance (and ERC-20 tokens if ticked)'} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer">
              <RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} />
              <span>Check</span>
            </button>

            <button type="button" aria-label="Row actions menu" onClick={() => setMenuOpen((p) => !p)} className="p-1 text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer">
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-8 z-30 w-48 rounded-md border border-slate-700 bg-slate-950 py-1 shadow-xl text-left text-xs">
                <button type="button" onClick={() => void handleCopyAddress()} className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-200 hover:bg-slate-900 cursor-pointer">
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                  <span>{copied ? 'Copied address' : 'Copy address'}</span>
                </button>

                <a
                  href={explorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="w-full px-3 py-1.5 flex items-center gap-2 text-sky-300 hover:bg-slate-900"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                  <span>Open in {isBitcoin ? 'mempool.space' : 'Explorer'}</span>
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
          label={`Revealed ${row.walletType === 'key' ? (isBitcoin ? 'Bitcoin WIF Private Key' : 'Private Key') : 'Seed Phrase'} · ${row.label} (Secret on this device only)`}
          onClose={onHideReveal}
        />
      )}
    </>
  )
}

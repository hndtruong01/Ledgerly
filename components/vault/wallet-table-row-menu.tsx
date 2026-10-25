// components/vault/wallet-table-row-menu.tsx — Actions menu for wallet table row
'use client'

import { useEffect, useRef, useState } from 'react'
import { Bookmark, BookmarkCheck, Check, Copy, ExternalLink, Eye, EyeOff, GitBranchPlus, Layers, MoreHorizontal, RefreshCw, Trash2 } from 'lucide-react'
import type { ChainConfig, UnifiedWalletRow } from '@/types/wallet'

interface WalletTableRowMenuProps {
  row: UnifiedWalletRow
  isEvm: boolean
  isChecking: boolean
  activeChainKey: string
  entry: ChainConfig
  explorerUrl: string
  secretKeyLabel: string
  copied: boolean
  isRevealed: boolean
  isWatchlistFull: boolean
  onCheckRow: () => void
  onCopyAddress: () => void
  onCheckAllChains: () => void
  onDeriveNextAddress: () => void
  onToggleReveal: () => void
  onToggleTrack: () => void
  onDeleteRow: () => void
}

export const WalletTableRowMenu = ({
  row, isEvm, isChecking, entry, explorerUrl, secretKeyLabel, copied, isRevealed, isWatchlistFull,
  onCheckRow, onCopyAddress, onCheckAllChains, onDeriveNextAddress, onToggleReveal, onToggleTrack, onDeleteRow,
}: WalletTableRowMenuProps): React.ReactElement => {
  const [menuOpen, setMenuOpen] = useState<boolean>(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuOpen) return
    const handleClickOutside = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [menuOpen])

  return (
    <div className="inline-flex items-center justify-end gap-1 relative" ref={menuRef}>
      <button
        type="button"
        disabled={isChecking}
        onClick={onCheckRow}
        title={`Check ${entry.name} (${entry.symbol}) balance`}
        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
      >
        <RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} />
        <span>Check</span>
      </button>

      <button
        type="button"
        onClick={onCopyAddress}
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
            <button type="button" onClick={() => { setMenuOpen(false); onCheckAllChains() }} className="w-full px-3 py-1.5 flex items-center gap-2 text-emerald-300 hover:bg-slate-900 cursor-pointer font-medium">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              <span>Check all chains</span>
            </button>
          )}
          <button type="button" onClick={() => { setMenuOpen(false); onCopyAddress() }} className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-200 hover:bg-slate-900 cursor-pointer">
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
            <span>{copied ? 'Copied address' : 'Copy address'}</span>
          </button>
          <a href={explorerUrl} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)} className="w-full px-3 py-1.5 flex items-center gap-2 text-sky-300 hover:bg-slate-900">
            <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
            <span>Open in {entry.name} Explorer</span>
          </a>
          {row.walletType === 'seed' && row.isSeedWallet && (
            <button type="button" onClick={() => { setMenuOpen(false); onDeriveNextAddress() }} className="w-full px-3 py-1.5 flex items-center gap-2 text-sky-300 hover:bg-slate-900 cursor-pointer">
              <GitBranchPlus className="w-3.5 h-3.5 text-sky-400" />
              <span>Derive next address</span>
            </button>
          )}
          {row.hasSecret && row.walletId && (
            <button type="button" onClick={() => { onToggleReveal(); setMenuOpen(false) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-amber-300 hover:bg-slate-900 cursor-pointer">
              {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{isRevealed ? `Hide ${secretKeyLabel}` : `Reveal ${secretKeyLabel}`}</span>
            </button>
          )}
          <button type="button" disabled={!row.isTracked && isWatchlistFull} onClick={() => { onToggleTrack(); setMenuOpen(false) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-200 hover:bg-slate-900 disabled:opacity-40 cursor-pointer">
            {row.isTracked ? <BookmarkCheck className="w-3.5 h-3.5 text-emerald-400" /> : <Bookmark className="w-3.5 h-3.5 text-slate-400" />}
            <span>{row.isTracked ? 'Untrack wallet' : 'Track wallet'}</span>
          </button>
          <button type="button" onClick={() => { setMenuOpen(false); onDeleteRow() }} className="w-full px-3 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/40 cursor-pointer border-t border-slate-800/80">
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete row</span>
          </button>
        </div>
      )}
    </div>
  )
}

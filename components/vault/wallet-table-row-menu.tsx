// components/vault/wallet-table-row-menu.tsx — Actions menu for wallet table row with Pre-funding check, Exposure ledger, and PortalAddressMenu
'use client'

import { Bookmark, BookmarkCheck, Check, Copy, ExternalLink, Eye, EyeOff, GitBranchPlus, History, Layers, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { PortalAddressMenu, type PortalAddressMenuItem } from '@/components/ui/portal-address-menu'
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
  onPrefundingCheck?: () => void
  onExposureLedger?: () => void
}

export const WalletTableRowMenu = ({
  row, isEvm, isChecking, entry, explorerUrl, secretKeyLabel, copied, isRevealed, isWatchlistFull,
  onCheckRow, onCopyAddress, onCheckAllChains, onDeriveNextAddress, onToggleReveal, onToggleTrack, onDeleteRow,
  onPrefundingCheck, onExposureLedger,
}: WalletTableRowMenuProps): React.ReactElement => {
  const items: PortalAddressMenuItem[] = [
    ...(isEvm
      ? [{
          id: 'check-all',
          label: 'Check all chains',
          icon: <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />,
          tone: 'emerald' as const,
          onSelect: onCheckAllChains,
        }]
      : []),
    ...(onPrefundingCheck
      ? [{
          id: 'prefunding-check',
          label: 'Pre-funding check',
          icon: <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />,
          tone: 'sky' as const,
          onSelect: onPrefundingCheck,
        }]
      : []),
    {
      id: 'copy-addr',
      label: copied ? 'Copied address' : 'Copy address',
      icon: copied ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />,
      onSelect: onCopyAddress,
    },
    {
      id: 'explorer',
      label: `Open in ${entry.name} Explorer`,
      icon: <ExternalLink className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
      tone: 'sky',
      href: explorerUrl,
    },
    ...(row.walletType === 'seed' && row.isSeedWallet
      ? [{
          id: 'derive-next',
          label: 'Derive next address',
          icon: <GitBranchPlus className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
          tone: 'sky' as const,
          onSelect: onDeriveNextAddress,
        }]
      : []),
    ...(row.hasSecret && row.walletId
      ? [{
          id: 'reveal-secret',
          label: isRevealed ? `Hide ${secretKeyLabel}` : `Reveal ${secretKeyLabel}`,
          icon: isRevealed ? <EyeOff className="w-3.5 h-3.5 shrink-0" /> : <Eye className="w-3.5 h-3.5 shrink-0" />,
          tone: 'amber' as const,
          onSelect: onToggleReveal,
        }]
      : []),
    ...(onExposureLedger && row.walletId
      ? [{
          id: 'exposure-ledger',
          label: 'Exposure audit ledger',
          icon: <History className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
          tone: 'amber' as const,
          onSelect: onExposureLedger,
        }]
      : []),
    {
      id: 'toggle-track',
      label: row.isTracked ? 'Untrack wallet' : 'Track wallet',
      icon: row.isTracked ? <BookmarkCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Bookmark className="w-3.5 h-3.5 text-slate-400 shrink-0" />,
      disabled: !row.isTracked && isWatchlistFull,
      onSelect: onToggleTrack,
    },
    {
      id: 'delete',
      label: 'Delete row',
      icon: <Trash2 className="w-3.5 h-3.5 shrink-0" />,
      tone: 'rose',
      dividerBefore: true,
      onSelect: onDeleteRow,
    },
  ]

  return (
    <div className="inline-flex items-center justify-end gap-1">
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

      <PortalAddressMenu
        ariaLabel={`Actions for ${row.address}`}
        items={items}
        menuWidth={216}
      />
    </div>
  )
}

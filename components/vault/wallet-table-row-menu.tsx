// components/vault/wallet-table-row-menu.tsx — Actions menu for wallet table row with Use in... submenu, Pre-funding check, Exposure ledger, and PortalAddressMenu
'use client'

import { useState } from 'react'
import { Activity, Bookmark, BookmarkCheck, BookOpen, Check, Copy, Database, ExternalLink, Eye, EyeOff, GitBranchPlus, History, KeyRound, Layers, RefreshCw, Share2, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { PortalAddressMenu, type PortalAddressMenuItem } from '@/components/ui/portal-address-menu'
import { QuickUseVanityDialog } from '@/components/vault/quick-use-vanity-dialog'
import { buildUseInAddressUrls } from '@/lib/url-state'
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
  isDbRevealed?: boolean
  onCheckRow: () => void
  onCopyAddress: () => void
  onCheckAllChains: () => void
  onDeriveNextAddress: () => void
  onToggleReveal: () => void
  onToggleDbReveal?: () => void
  onToggleTrack: () => void
  onDeleteRow: () => void
  onPrefundingCheck?: () => void
  onExposureLedger?: () => void
}

export const WalletTableRowMenu = ({
  row, isEvm, isChecking, activeChainKey, entry, explorerUrl, secretKeyLabel, copied, isRevealed, isDbRevealed = false,
  onCheckRow, onCopyAddress, onCheckAllChains, onDeriveNextAddress, onToggleReveal, onToggleDbReveal, onToggleTrack, onDeleteRow,
  onPrefundingCheck, onExposureLedger,
}: WalletTableRowMenuProps): React.ReactElement => {
  const [quickUseOpen, setQuickUseOpen] = useState<boolean>(false)
  const useInUrls = buildUseInAddressUrls({
    address: row.address,
    chain: activeChainKey,
    label: row.label,
  })

  const items: PortalAddressMenuItem[] = [
    {
      id: 'use-in',
      label: 'Use in...',
      icon: <Share2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
      tone: 'sky',
      children: [
        {
          id: 'use-in-vanity',
          label: 'Quick Use → Vanity',
          icon: <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
          tone: 'amber',
          onSelect: () => setQuickUseOpen(true),
        },
        {
          id: 'use-in-activity',
          label: 'Open in Activity',
          icon: <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
          tone: 'sky',
          internalHref: useInUrls.activityLookupHref,
        },
        {
          id: 'use-in-recover',
          label: 'Set as Recover target',
          icon: <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
          tone: 'amber',
          internalHref: useInUrls.recoverTargetHref,
        },
        {
          id: 'use-in-address-book',
          label: 'Add to Address Book',
          icon: <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />,
          tone: 'emerald',
          internalHref: useInUrls.addressBookHref,
        },
      ],
    },
  ]

  if (isEvm) {
    items.push({
      id: 'check-all',
      label: 'Check all chains',
      icon: <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />,
      tone: 'emerald',
      onSelect: onCheckAllChains,
    })
  }

  if (onPrefundingCheck) {
    items.push({
      id: 'prefunding-check',
      label: 'Pre-funding check',
      icon: <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />,
      tone: 'sky',
      onSelect: onPrefundingCheck,
    })
  }

  items.push(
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
    }
  )

  if (row.walletType === 'seed' && row.isSeedWallet) {
    items.push({
      id: 'derive-next',
      label: 'Derive next address',
      icon: <GitBranchPlus className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
      tone: 'sky',
      onSelect: onDeriveNextAddress,
    })
  }

  if (row.hasSecret && row.walletId) {
    items.push({
      id: 'reveal-secret',
      label: isRevealed ? `Hide ${secretKeyLabel}` : `Reveal ${secretKeyLabel}`,
      icon: isRevealed ? <EyeOff className="w-3.5 h-3.5 shrink-0" /> : <Eye className="w-3.5 h-3.5 shrink-0" />,
      tone: 'amber',
      onSelect: onToggleReveal,
    })
  }

  if (onToggleDbReveal) {
    items.push({
      id: 'reveal-db-secret',
      label: isDbRevealed ? 'Hide key from database' : 'Reveal key from database',
      icon: <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
      tone: 'sky',
      onSelect: onToggleDbReveal,
    })
  }

  if (onExposureLedger && row.walletId) {
    items.push({
      id: 'exposure-ledger',
      label: 'Exposure audit ledger',
      icon: <History className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
      tone: 'amber',
      onSelect: onExposureLedger,
    })
  }

  items.push(
    {
      id: 'toggle-track',
      label: row.isTracked ? 'Untrack wallet' : 'Track wallet',
      icon: row.isTracked ? <BookmarkCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Bookmark className="w-3.5 h-3.5 text-slate-400 shrink-0" />,
      onSelect: onToggleTrack,
    },
    {
      id: 'delete',
      label: 'Delete row',
      icon: <Trash2 className="w-3.5 h-3.5 shrink-0" />,
      tone: 'rose',
      dividerBefore: true,
      onSelect: onDeleteRow,
    }
  )

  return (
    <div className="inline-flex items-center justify-end gap-1 max-w-full shrink-0">
      <button
        type="button"
        disabled={isChecking}
        onClick={onCheckRow}
        title={`Check ${entry.name} (${entry.symbol}) balance`}
        className="wallets-btn-press inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer shrink-0"
      >
        <RefreshCw className={`w-3 h-3 text-sky-400 shrink-0 ${isChecking ? 'animate-spin' : ''}`} />
        <span>Check</span>
      </button>

      {(row.hasSecret && row.walletId) ? (
        <button
          type="button"
          onClick={onToggleReveal}
          title={isRevealed ? `Hide ${secretKeyLabel}` : `Reveal ${secretKeyLabel} (15s)`}
          className={`wallets-btn-press inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border cursor-pointer shrink-0 ${
            isRevealed
              ? 'bg-amber-950/80 border-amber-500/60 text-amber-200 hover:bg-amber-900/70'
              : 'bg-slate-950 border-slate-800 text-amber-300 hover:bg-slate-800'
          }`}
        >
          {isRevealed ? <EyeOff className="w-3 h-3 shrink-0" /> : <Eye className="w-3 h-3 shrink-0" />}
          <span>{isRevealed ? 'Hide' : 'Reveal'}</span>
        </button>
      ) : (row.walletId && onToggleDbReveal) ? (
        <button
          type="button"
          onClick={onToggleDbReveal}
          title={isDbRevealed ? 'Hide key from database' : 'Reveal key from database (15s)'}
          className={`wallets-btn-press inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border cursor-pointer shrink-0 ${
            isDbRevealed
              ? 'bg-sky-950/80 border-sky-500/60 text-sky-200 hover:bg-sky-900/70'
              : 'bg-slate-950 border-slate-800 text-sky-300 hover:bg-slate-800'
          }`}
        >
          {isDbRevealed ? <EyeOff className="w-3 h-3 shrink-0" /> : <Database className="w-3 h-3 shrink-0" />}
          <span>{isDbRevealed ? 'Hide' : 'Reveal'}</span>
        </button>
      ) : null}

      <button
        type="button"
        onClick={onCopyAddress}
        title="Copy address"
        className="wallets-btn-press inline-flex items-center justify-center p-1 text-[11px] font-semibold text-sky-200 bg-sky-950/70 border border-sky-500/40 rounded hover:bg-sky-900/80 cursor-pointer shrink-0"
      >
        {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-sky-400" />}
      </button>

      <PortalAddressMenu
        ariaLabel={`Actions for ${row.address}`}
        items={items}
        menuWidth={216}
      />

      {quickUseOpen && (
        <QuickUseVanityDialog
          address={row.address}
          label={row.label}
          isOpen={quickUseOpen}
          onClose={() => setQuickUseOpen(false)}
        />
      )}
    </div>
  )
}

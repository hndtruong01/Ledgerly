// components/vault/wallet-table-row-menu.tsx — Actions menu for wallet table row with Use in... submenu, Pre-funding check, Exposure ledger, and PortalAddressMenu
'use client'

import { useState } from 'react'
import { Activity, Bookmark, BookmarkCheck, BookOpen, Check, Copy, ExternalLink, GitBranchPlus, History, KeyRound, Layers, RefreshCw, Share2, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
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
  copied: boolean
  onCheckRow: () => void
  onCopyAddress: () => void
  onCheckAllChains: () => void
  onDeriveNextAddress: () => void
  onToggleTrack: () => void
  onDeleteRow: () => void
  onPrefundingCheck?: () => void
  onExposureLedger?: () => void
}

export const WalletTableRowMenu = ({
  row, isEvm, isChecking, activeChainKey, entry, explorerUrl, copied,
  onCheckRow, onCopyAddress, onCheckAllChains, onDeriveNextAddress, onToggleTrack, onDeleteRow,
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
        className="wallets-btn-press inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer shrink-0"
      >
        <RefreshCw className={`w-3 h-3 text-sky-400 shrink-0 ${isChecking ? 'animate-spin' : ''}`} />
        <span>Check</span>
      </button>

      <button
        type="button"
        onClick={onCopyAddress}
        title="Copy address"
        className="wallets-btn-press inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1 text-[11px] font-semibold text-sky-200 bg-sky-950/70 border border-sky-500/40 rounded hover:bg-sky-900/80 cursor-pointer shrink-0"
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
          chain={activeChainKey}
          label={row.label}
          isOpen={quickUseOpen}
          onClose={() => setQuickUseOpen(false)}
        />
      )}
    </div>
  )
}

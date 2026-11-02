// components/vault/lookalike-badge.tsx — Address-poisoning warning badge for addresses matching a known wallet's leading-zero count or prefix and last 4-6 characters
'use client'

import { useMemo } from 'react'
import { ShieldAlert } from 'lucide-react'
import { buildCombinedAddressBook, findLookalikeMatch } from '@/lib/address-book'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

interface LookalikeBadgeProps {
  address: string
  className?: string
  showFullLabel?: boolean
}

export const LookalikeBadge = ({
  address,
  className = '',
  showFullLabel = true,
}: LookalikeBadgeProps): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)

  const match = useMemo(() => {
    if (!address) return null
    const entries = buildCombinedAddressBook({ wallets, trackedAddresses })
    return findLookalikeMatch(address, entries)
  }, [address, wallets, trackedAddresses])

  if (!match) return null

  const detailTooltip =
    match.reason === 'leading_zeros_and_suffix'
      ? `${match.warningLabel} — matches ${match.leadingZeroCount} leading zero nibbles and suffix "${match.matchedSuffix}" of ${match.matchedLabel} (${match.matchedAddress}) while differing in the middle.`
      : `${match.warningLabel} — matches prefix "${match.prefix4}" and suffix "${match.matchedSuffix}" of ${match.matchedLabel} (${match.matchedAddress}) while differing in the middle.`

  return (
    <span
      role="alert"
      title={detailTooltip}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500/80 bg-rose-950/90 text-[11px] font-semibold text-rose-200 ${className}`}
    >
      <ShieldAlert className="w-3 h-3 text-rose-400 shrink-0" />
      <span>
        {showFullLabel
          ? `${match.warningLabel} (${match.matchedLabel})`
          : `Lookalike of ${match.matchedLabel}`}
      </span>
    </span>
  )
}

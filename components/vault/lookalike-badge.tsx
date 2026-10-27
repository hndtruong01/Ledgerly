'use client'

import { useMemo } from 'react'
import { ShieldAlert } from 'lucide-react'
import { buildCombinedAddressBook, findLookalikeMatch } from '@/lib/address-book'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

interface LookalikeBadgeProps {
  address: string
  className?: string
}

export const LookalikeBadge = ({ address, className = '' }: LookalikeBadgeProps): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)

  const match = useMemo(() => {
    if (!address) return null
    const entries = buildCombinedAddressBook({ wallets, trackedAddresses })
    return findLookalikeMatch(address, entries)
  }, [address, wallets, trackedAddresses])

  if (!match) return null

  return (
    <span
      role="alert"
      title={`Address poisoning alert: shares first 4 (${match.prefix4}) and last 4 (${match.suffix4}) hex chars with ${match.matchedLabel} (${match.matchedAddress})`}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500/80 bg-rose-950/90 text-[11px] font-semibold text-rose-200 ${className}`}
    >
      <ShieldAlert className="w-3 h-3 text-rose-400 shrink-0" />
      <span>Lookalike of {match.matchedLabel}</span>
    </span>
  )
}

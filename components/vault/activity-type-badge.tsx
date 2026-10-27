// components/vault/activity-type-badge.tsx — Address Type badge (EOA vs Contract via eth_getCode), Known Labels chip, and manual Check Type button
'use client'

import { useState } from 'react'
import { CheckCircle2, Cpu, HelpCircle, Loader2, User } from 'lucide-react'
import { fetchAddressType, getCachedAddressType, type AddressTypeResult } from '@/lib/address-type-cache'
import { detectContractWalletPattern, getKnownAddressLabel } from '@/lib/known-labels'

interface ActivityTypeBadgeProps {
  chain: string
  address: string
  contractType?: AddressTypeResult | null
  userAddressBookMap?: Record<string, string>
  verifiedContractName?: string | null
  onTypeDetected?: (type: AddressTypeResult) => void
  compact?: boolean
}

export const ActivityTypeBadge = ({
  chain,
  address,
  contractType,
  userAddressBookMap,
  verifiedContractName,
  onTypeDetected,
  compact = false,
}: ActivityTypeBadgeProps): React.ReactElement | null => {
  const [loading, setLoading] = useState<boolean>(false)
  const cachedType = getCachedAddressType(chain, address)
  const [localType, setLocalType] = useState<AddressTypeResult | null>(contractType ?? cachedType)

  const resolvedType = localType ?? cachedType
  const known = getKnownAddressLabel(address, userAddressBookMap)
  const contractPattern = detectContractWalletPattern(verifiedContractName)

  const handleCheck = async (e: React.MouseEvent): Promise<void> => {
    e.stopPropagation()
    e.preventDefault()
    if (loading) return
    setLoading(true)
    try {
      const type = await fetchAddressType(chain, address)
      setLocalType(type)
      onTypeDetected?.(type)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      {/* Known label chip */}
      {known && (
        <span
          title={known.category === 'precompile' ? 'EVM Precompiled contract' : known.label}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30"
        >
          {known.label}
        </span>
      )}

      {/* Contract wallet pattern detection */}
      {contractPattern && (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          <CheckCircle2 className="w-2.5 h-2.5" />
          <span>{contractPattern}</span>
        </span>
      )}

      {/* Resolved EOA vs Contract badge */}
      {resolvedType === 'contract' ? (
        <span
          title="Contract account (contains bytecode)"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-violet-500/15 text-violet-300 border border-violet-500/30"
        >
          <Cpu className="w-2.5 h-2.5" />
          <span>Contract</span>
        </span>
      ) : resolvedType === 'eoa' ? (
        <span
          title="Externally Owned Account (private key controlled)"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-sky-500/15 text-sky-300 border border-sky-500/30"
        >
          <User className="w-2.5 h-2.5" />
          <span>EOA</span>
        </span>
      ) : (
        <button
          type="button"
          onClick={handleCheck}
          disabled={loading}
          title="Query eth_getCode to verify if address is EOA or Contract"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono text-slate-400 hover:text-slate-200 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 cursor-pointer transition-colors"
        >
          {loading ? (
            <Loader2 className="w-2.5 h-2.5 animate-spin text-sky-400" />
          ) : (
            <HelpCircle className="w-2.5 h-2.5 text-slate-500" />
          )}
          {!compact && <span>Check type</span>}
        </button>
      )}
    </div>
  )
}

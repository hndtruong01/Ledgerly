// components/vault/activity-type-badge.tsx — Shared Address Type badge (EOA, Contract + EIP-1167/ERC-4337/Safe sub-label, Bitcoin Address + Multisig) and manual Check type button
'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, Cpu, HelpCircle, Loader2, Shield, User } from 'lucide-react'
import {
  type AddressClassification,
  classify,
  getCachedAddressClassification,
  isActionableChainAddress,
  subscribeAddressTypes,
} from '@/lib/address-type'
import { type AddressTypeResult } from '@/lib/address-type-cache'
import { detectContractWalletPattern, getKnownAddressLabel } from '@/lib/known-labels'

interface ActivityTypeBadgeProps {
  chain: string
  address: string
  contractType?: AddressTypeResult | null
  userAddressBookMap?: Record<string, string>
  verifiedContractName?: string | null
  onTypeDetected?: (type: AddressTypeResult, classification?: AddressClassification) => void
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
  const [, setVersion] = useState<number>(0)

  useEffect(() => {
    return subscribeAddressTypes(() => setVersion((v) => v + 1))
  }, [])

  if (!isActionableChainAddress(address, chain)) return null

  const cached = getCachedAddressClassification(address, chain)
  const known = getKnownAddressLabel(address, userAddressBookMap)
  const fallbackSubLabel = detectContractWalletPattern(verifiedContractName)

  const cachedKind: 'EOA' | 'Contract' | 'Address' | null =
    cached?.kind === 'EOA' || cached?.kind === 'Contract' || cached?.kind === 'Address' ? cached.kind : null
  const effectiveKind: 'EOA' | 'Contract' | 'Address' | null =
    cachedKind ?? (contractType === 'contract' ? 'Contract' : contractType === 'eoa' ? 'EOA' : null)
  const effectiveSubLabel = cached?.subLabel ?? fallbackSubLabel

  const handleCheck = async (e: React.MouseEvent): Promise<void> => {
    e.stopPropagation()
    e.preventDefault()
    if (loading || !isActionableChainAddress(address, chain)) return
    setLoading(true)
    try {
      const res = await classify(address, chain, { bypassCache: true })
      onTypeDetected?.(res.kind === 'Contract' ? 'contract' : 'eoa', res)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="inline-flex items-center gap-1 flex-wrap">
      {known && (
        <span
          title={known.category === 'precompile' ? 'EVM Precompiled contract' : known.label}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30"
        >
          {known.label}
        </span>
      )}

      {effectiveKind === 'Contract' ? (
        <>
          <span
            title={`Contract account on ${chain}${effectiveSubLabel ? ` (${effectiveSubLabel})` : ''}`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-violet-500/15 text-violet-300 border border-violet-500/30"
          >
            <Cpu className="w-2.5 h-2.5" />
            <span>Contract</span>
          </span>
          {effectiveSubLabel && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <CheckCircle2 className="w-2.5 h-2.5" />
              <span>{effectiveSubLabel}</span>
            </span>
          )}
        </>
      ) : effectiveKind === 'Address' ? (
        <>
          <span
            title={`UTXO / Native Address on ${chain}${effectiveSubLabel ? ` (${effectiveSubLabel})` : ''}`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30"
          >
            <Shield className="w-2.5 h-2.5" />
            <span>Address</span>
          </span>
          {effectiveSubLabel && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <CheckCircle2 className="w-2.5 h-2.5" />
              <span>{effectiveSubLabel}</span>
            </span>
          )}
        </>
      ) : effectiveKind === 'EOA' ? (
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
          onClick={(e) => void handleCheck(e)}
          disabled={loading}
          title="Manual address classification check (eth_getCode for EVM or Esplora script inspection for Bitcoin)"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono text-slate-400 hover:text-slate-200 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 cursor-pointer transition-colors"
        >
          {loading ? (
            <Loader2 className="w-2.5 h-2.5 animate-spin text-sky-400" />
          ) : (
            <HelpCircle className="w-2.5 h-2.5 text-slate-500" />
          )}
          <span>{compact ? 'Check type' : 'Check type'}</span>
        </button>
      )}
    </div>
  )
}

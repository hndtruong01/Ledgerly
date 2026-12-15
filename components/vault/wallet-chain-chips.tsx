// components/vault/wallet-chain-chips.tsx — Chain chips colored by registry, deduplicated & canonically sorted, active chain selection, and per-chain EOA/Contract/Address type check
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle, Clock, HelpCircle, Loader2 } from 'lucide-react'
import { getCachedAddressClassification, subscribeAddressTypes } from '@/lib/address-type'
import { getChainBadgeLabel, getChainRegistryEntry, normalizeChainSlug, sortAndDedupeChainSlugs } from '@/lib/chains/registry'
import type { ChainConfig, UnifiedWalletRow } from '@/types/wallet'

interface WalletChainChipsProps {
  row: UnifiedWalletRow
  activeChain: string
  evmChains: ChainConfig[]
  isCheckingType: boolean
  onSelectChain: (chainId: string) => void
  onCheckType: (chainId: string) => void
}

export const getUniqueSortedRowChains = (row: Pick<UnifiedWalletRow, 'chain' | 'chains' | 'persistedBalances' | 'chainTypes'>): string[] => {
  const deduped = sortAndDedupeChainSlugs([
    ...(row.chains ?? []),
    row.chain,
    ...Object.keys(row.persistedBalances ?? {}),
    ...Object.keys(row.chainTypes ?? {}),
  ])
  return deduped.length > 0 ? deduped : [normalizeChainSlug(row.chain)]
}

export const WalletChainChips = ({
  row,
  activeChain,
  evmChains,
  isCheckingType,
  onSelectChain,
  onCheckType,
}: WalletChainChipsProps): React.ReactElement => {
  const [, setTick] = useState<number>(0)
  useEffect(() => subscribeAddressTypes(() => setTick((t) => t + 1)), [])

  const isEvm = row.chainFamily === 'evm'
  const isBitcoin = row.chainFamily === 'bitcoin'
  const chains = useMemo(() => getUniqueSortedRowChains(row), [row])
  const normalizedActiveChain = normalizeChainSlug(activeChain)

  const cachedActive = getCachedAddressClassification(row.address, normalizedActiveChain)
  const storedType = row.chainTypes?.[normalizedActiveChain]
  const activeDisplay =
    cachedActive?.displayLabel ??
    (storedType ? storedType : null)

  const typeValues = chains
    .map((c) => getCachedAddressClassification(row.address, c)?.kind ?? row.chainTypes?.[c])
    .filter(Boolean)
  const hasTypeMismatch = isEvm && typeValues.includes('Contract') && typeValues.includes('EOA')

  return (
    <div className="flex flex-col gap-1 items-start min-w-0 max-w-full">
      <div className="flex items-center gap-1 flex-wrap">
        {chains.map((chainId) => {
          const entry = getChainRegistryEntry(chainId, evmChains)
          const badgeLabel = getChainBadgeLabel(chainId, evmChains)
          const isSelected = chainId === normalizedActiveChain
          const cached = getCachedAddressClassification(row.address, chainId)
          const chainType = cached?.displayLabel ?? row.chainTypes?.[chainId]
          return (
            <button
              key={chainId}
              type="button"
              data-testid="wallet-chain-badge"
              data-chain-id={chainId}
              onClick={() => onSelectChain(chainId)}
              title={`Switch to ${entry.name} (${entry.symbol})${chainType ? ` · Type: ${chainType}` : ''}`}
              className={`wallets-btn-press inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-slate-800 text-slate-100 shadow-xs ring-1 ring-slate-600'
                  : 'bg-slate-950/80 text-slate-400 hover:text-slate-200 hover:bg-slate-900 border border-slate-800'
              }`}
              style={{
                borderColor: isSelected ? entry.color : undefined,
                borderLeftWidth: isSelected ? '3px' : '1px',
                borderLeftColor: entry.color,
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
              <span className="truncate max-w-[55px]">{badgeLabel}</span>
              {chainType && (
                <span
                  className={`text-[8px] px-1 py-0.1 font-bold rounded ${
                    chainType.startsWith('Contract')
                      ? 'bg-purple-950 text-purple-300 border border-purple-500/40'
                      : chainType.startsWith('Address')
                        ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                      : chainType === 'pending'
                        ? 'bg-sky-950/90 text-sky-300 border border-sky-500/40'
                        : chainType === 'Unchecked'
                          ? 'bg-slate-900/90 text-slate-400 border border-slate-700'
                          : 'bg-slate-900 text-slate-300'
                  }`}
                >
                  {chainType === 'pending' ? 'Pending' : chainType}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
        {(isEvm || isBitcoin) && (
          <button
            type="button"
            disabled={isCheckingType}
            onClick={() => onCheckType(normalizedActiveChain)}
            title={
              isBitcoin
                ? `Check ${normalizedActiveChain} address type & multisig script via Esplora`
                : `Run eth_getCode on ${normalizedActiveChain} to verify EOA vs Contract (EIP-1167 / ERC-4337 / Safe)`
            }
            className="wallets-btn-press inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-sky-300 hover:border-slate-700 disabled:opacity-50 cursor-pointer"
          >
            {isCheckingType ? (
              <Loader2 className="w-2.5 h-2.5 animate-spin text-sky-400" />
            ) : activeDisplay === 'pending' ? (
              <Clock className="w-2.5 h-2.5 text-sky-400" />
            ) : activeDisplay && activeDisplay !== 'Unchecked' ? (
              <CheckCircle className="w-2.5 h-2.5 text-emerald-400" />
            ) : (
              <HelpCircle className="w-2.5 h-2.5 text-slate-400" />
            )}
            <span>{isCheckingType ? 'Checking...' : activeDisplay === 'pending' ? 'Type: Pending' : activeDisplay ? `Type: ${activeDisplay}` : 'Check type'}</span>
          </button>
        )}

        {hasTypeMismatch && (
          <span
            title="Warning: This address is an EOA on some chains and a Contract on others!"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/50 font-semibold animate-pulse"
          >
            <AlertTriangle className="w-2.5 h-2.5 text-amber-400 shrink-0" />
            <span>Mismatch</span>
          </span>
        )}
      </div>
    </div>
  )
}

// components/vault/wallet-table-row.tsx — Wallets table row with colored chain chips, ERC-8117 compressed display, 400ms balance update flash, and Fresh/Active status
'use client'

import { useEffect, useRef, useState } from 'react'
import { BookmarkCheck, Edit3, ExternalLink, Info, ShieldCheck } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import { DbSecretRevealBox } from '@/components/vault/db-secret-reveal-box'
import { RowSecretRevealPanel } from '@/components/vault/row-secret-reveal-panel'
import { classifyWalletBalance, hasPositiveBalance, persistedSnapshotToRowBalance, type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { WalletChainChips } from '@/components/vault/wallet-chain-chips'
import { WalletRowTags } from '@/components/vault/wallet-row-tags'
import { WalletTableRowMenu } from '@/components/vault/wallet-table-row-menu'
import { classify } from '@/lib/address-type'
import { getChainRegistryEntry } from '@/lib/chains/registry'
import { isWalletSecretInDatabase } from '@/lib/secret-status-client'
import { useWalletStore } from '@/store/wallets'
import type { ChainConfig } from '@/types/wallet'

interface WalletTableRowProps {
  row: UnifiedWalletRow; balance?: RowBalanceState; chainBalancesMap?: Record<string, RowBalanceState>
  evmChains: ChainConfig[]; selected: boolean; isRevealed: boolean; revealedSecret: string | null
  inDatabase?: boolean
  onToggleSelect: (rowKey: string) => void; onToggleReveal: (row: UnifiedWalletRow) => void; onHideReveal: () => void
  onDeriveNextAddress: (row: UnifiedWalletRow) => Promise<void>; onSaveLabel: (walletId: string, newLabel: string) => Promise<void>
  onSaveTags?: (walletId: string, tags: string[]) => Promise<void>; onToggleTrack: (row: UnifiedWalletRow) => void
  onCheckRow: (row: UnifiedWalletRow, targetChain?: string) => void; onCheckAllChains: (row: UnifiedWalletRow) => void
  onDeleteRow: (row: UnifiedWalletRow) => void; onCopyAddressNotice: (row: UnifiedWalletRow) => void; onOpenDetail?: (row: UnifiedWalletRow) => void
}

export const WalletTableRow = ({
  row, balance, chainBalancesMap, evmChains, selected, isRevealed, revealedSecret, inDatabase,
  onToggleSelect, onToggleReveal, onHideReveal, onDeriveNextAddress, onSaveLabel, onSaveTags, onToggleTrack, onCheckRow, onCheckAllChains, onDeleteRow, onCopyAddressNotice, onOpenDetail,
}: WalletTableRowProps): React.ReactElement => {
  const [copied, setCopied] = useState<boolean>(false), [copyNotice, setCopyNotice] = useState<boolean>(false)
  const [isEditing, setIsEditing] = useState<boolean>(false), [labelDraft, setLabelDraft] = useState<string>(row.label)
  const [selectedChain, setSelectedChain] = useState<string>(row.chain), [isCheckingType, setIsCheckingType] = useState<boolean>(false)
  const [balanceFlash, setBalanceFlash] = useState<boolean>(false), [dbRevealOpen, setDbRevealOpen] = useState<boolean>(false)

  const setWalletChainType = useWalletStore((s) => s.setWalletChainType), rpcUrls = useWalletStore((s) => s.rpcUrls)
  const isEvm = row.chainFamily === 'evm', activeChainKey = isEvm ? selectedChain : row.chain
  const entry = getChainRegistryEntry(activeChainKey, evmChains)
  const activeSnap = row.persistedBalances?.[activeChainKey] ?? (activeChainKey === row.chain ? row.persistedBalance : undefined)
  const activeBalance =
    chainBalancesMap?.[`${activeChainKey}:${row.address.toLowerCase()}`] ??
    (activeChainKey === row.chain ? balance : activeSnap ? persistedSnapshotToRowBalance(activeSnap, activeChainKey) : undefined)

  const balanceSig = `${activeChainKey}|${activeBalance?.eth ?? ''}|${activeBalance?.usdt ?? ''}|${activeBalance?.usdc ?? ''}|${activeBalance?.updatedAt ?? ''}`
  const prevBalanceSigRef = useRef<string>(balanceSig), prevChainRef = useRef<string>(activeChainKey)

  useEffect(() => {
    const chainSwitched = prevChainRef.current !== activeChainKey, prevSig = prevBalanceSigRef.current
    prevChainRef.current = activeChainKey; prevBalanceSigRef.current = balanceSig
    if (chainSwitched || prevSig === balanceSig || !activeBalance?.updatedAt || activeBalance.isRefreshing) return
    setBalanceFlash(true)
    const timer = window.setTimeout(() => setBalanceFlash(false), 400)
    return () => window.clearTimeout(timer)
  }, [balanceSig, activeChainKey, activeBalance?.updatedAt, activeBalance?.isRefreshing])

  const isChecking = Boolean(activeBalance?.isRefreshing), isFunded = hasPositiveBalance(activeBalance)
  const balInfo = classifyWalletBalance(activeBalance, row.chainFamily, activeChainKey, evmChains)
  const editableId = row.walletId ?? row.trackedId, needsBackupBadge = row.hasSecret && !row.exportedAt
  const explorerUrl = entry.explorer.address(row.address)
  const secretKeyLabel =
    row.chain === 'aptos' ? 'Aptos AIP-80 Key / Seed'
    : row.chain === 'ton' ? (row.derivationPath.includes('ton-native') ? 'TON Native Seed / Key' : 'TON BIP-39 Seed / Key')
    : row.walletType === 'key' ? (row.chainFamily === 'bitcoin' ? 'WIF' : row.chainFamily === 'solana' ? 'Base58 Key' : 'Key') : 'Seed'
  const tonSchemeBadge = row.chain === 'ton' ? (row.derivationPath.includes('ton-native') ? 'TON Native (Tonkeeper)' : "TON BIP-39 (Telegram m/44'/607'/0')") : null

  const handleCopyAddress = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(row.address); setCopied(true)
      if (isEvm) { setCopyNotice(true); setTimeout(() => setCopyNotice(false), 4000) }
      setTimeout(() => setCopied(false), 1200)
    } catch { setCopied(false) }
    onCopyAddressNotice(row)
  }

  const handleCommitLabel = async (): Promise<void> => {
    if (editableId && labelDraft.trim()) await onSaveLabel(editableId, labelDraft.trim())
    setIsEditing(false)
  }

  const handleCheckType = async (chainId: string): Promise<void> => {
    setIsCheckingType(true)
    try {
      const res = await classify(row.address, chainId, { userRpcMap: rpcUrls, bypassCache: true })
      if (res.kind === 'Contract' || res.kind === 'EOA') setWalletChainType({ address: row.address, chainFamily: row.chainFamily, chain: chainId, contractType: res.kind })
    } finally { setIsCheckingType(false) }
  }

  const handleToggleLocalReveal = (): void => {
    setDbRevealOpen(false)
    onToggleReveal(row)
  }

  const handleToggleDbReveal = (): void => {
    if (isRevealed) onHideReveal()
    setDbRevealOpen((prev) => !prev)
  }

  return (
    <>
      <tr className={isFunded ? 'bg-emerald-950/25 hover:bg-emerald-950/35' : selected ? 'bg-sky-950/15 hover:bg-slate-900/70' : 'hover:bg-slate-900/70'}>
        <td className="py-2.5 px-2 sm:px-2.5 w-8 sm:w-9 align-middle">
          <input type="checkbox" checked={selected} onChange={() => onToggleSelect(row.rowKey)} aria-label={`Select ${row.label}`} className="rounded border-slate-700 bg-slate-950 text-sky-400 focus:ring-0 cursor-pointer" />
        </td>

        <td className="py-2.5 px-2 sm:px-2.5 min-w-[140px] max-w-[230px] align-middle">
          {isEditing && editableId ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <input type="text" value={labelDraft} onChange={(e) => setLabelDraft(e.target.value)} className="w-24 px-1.5 py-0.5 text-xs bg-slate-950 border border-sky-500 rounded text-slate-100" />
                <button type="button" onClick={() => void handleCommitLabel()} className="wallets-btn-press px-1.5 py-0.5 text-[11px] bg-sky-400 text-slate-950 font-semibold rounded cursor-pointer">Save</button>
              </div>
              <WalletRowTags row={row} editableId={editableId} onSaveTags={onSaveTags} />
            </div>
          ) : (
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex items-center gap-1 flex-wrap min-w-0">
                <button type="button" onClick={() => onOpenDetail?.(row)} className="text-xs font-semibold text-slate-100 hover:text-sky-300 truncate max-w-[130px] sm:max-w-[155px] text-left cursor-pointer" title={`View details for ${row.label}`}>{row.label}</button>
                {row.isTracked && <span title="Tracked in Watchlist"><BookmarkCheck className="w-3 h-3 text-emerald-400 shrink-0" /></span>}
                {isFunded && <span className="px-1 py-0.2 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">Funded</span>}
                {tonSchemeBadge && <span className="px-1 py-0.2 text-[9px] font-mono font-semibold rounded bg-sky-500/15 text-sky-300 border border-sky-500/40 shrink-0">{tonSchemeBadge}</span>}
                {needsBackupBadge && <span title="Secret stored locally without a backup export" className="px-1.5 py-0.2 text-[9px] font-mono font-semibold uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/50 shrink-0">Not backed up</span>}
                {row.verifiedRestore && <span title="Restore verified by user" className="inline-flex items-center gap-0.5 px-1 py-0.2 text-[9px] font-mono uppercase rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shrink-0"><ShieldCheck className="w-2.5 h-2.5" /><span>Verified</span></span>}
                {editableId && <button type="button" onClick={() => { setLabelDraft(row.label); setIsEditing(true) }} className="wallets-btn-press text-slate-500 hover:text-slate-300 cursor-pointer shrink-0" title="Edit label"><Edit3 className="w-3 h-3" /></button>}
              </div>
              <WalletRowTags row={row} editableId={editableId} onSaveTags={onSaveTags} />
              <span className="text-[10px] font-mono text-slate-400 md:hidden truncate" title={row.address}><Eip8117Address address={row.address} short /></span>
            </div>
          )}
        </td>

        <td className="py-2.5 px-2 min-w-[130px] max-w-[210px] align-middle">
          <WalletChainChips row={row} activeChain={activeChainKey} evmChains={evmChains} isCheckingType={isCheckingType} onSelectChain={setSelectedChain} onCheckType={(c) => void handleCheckType(c)} />
        </td>

        <td className="hidden xl:table-cell py-2.5 px-2.5 max-w-[110px] truncate text-xs text-slate-400 font-mono align-middle" title={row.batchId ?? row.batchTag}>
          {row.batchId ? `${row.batchTag} (${row.batchId})` : row.batchTag}
        </td>

        <td className="hidden md:table-cell py-2.5 px-2.5 min-w-[125px] max-w-[185px] font-mono text-xs text-sky-400 tabular-nums align-middle" title={row.address}>
          <div className="flex flex-col gap-0.5 max-w-full min-w-0">
            <div className="inline-flex items-center gap-1.5 max-w-full min-w-0">
              <button type="button" onClick={() => onOpenDetail?.(row)} className="hidden xl:inline truncate hover:underline text-left cursor-pointer"><Eip8117Address address={row.address} /></button>
              <button type="button" onClick={() => onOpenDetail?.(row)} className="xl:hidden truncate hover:underline text-left cursor-pointer"><Eip8117Address address={row.address} short headChars={6} tailChars={6} /></button>
              <a href={explorerUrl} target="_blank" rel="noopener noreferrer" title={`Open ${row.address} in ${entry.name} explorer`} className="text-slate-400 hover:text-sky-300 shrink-0"><ExternalLink className="w-3 h-3" /></a>
            </div>
            {copyNotice && (
              <span className="inline-flex items-center gap-1 text-[9px] font-sans text-sky-300 bg-sky-950/80 px-1 py-0.5 rounded border border-sky-500/40 whitespace-normal">
                <Info className="w-2.5 h-2.5 shrink-0 text-sky-400" /><span>Same address works on all EVM chains.</span>
              </span>
            )}
          </div>
        </td>

        <td className="py-2.5 px-2 sm:px-2.5 min-w-[125px] max-w-[180px] align-middle">
          <div title={balInfo.tooltip} className={`inline-flex flex-col gap-0.5 px-2 py-1 rounded border border-slate-800/90 bg-slate-950/80 cursor-help max-w-full truncate ${balanceFlash ? 'wallets-balance-flash' : ''}`}>
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
              {balInfo.mainAmountText ? (
                <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums truncate">{balInfo.mainAmountText}</span>
              ) : (
                <span className="font-mono text-[11px] text-slate-300 tabular-nums truncate">{balInfo.statusLabel}</span>
              )}
              {balInfo.activityState && (
                <span className={`px-1 py-0.2 text-[9px] font-mono font-semibold rounded border shrink-0 ${balInfo.activityState === 'Active' ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40' : 'bg-sky-950/70 text-sky-300 border-sky-500/40'}`}>
                  {balInfo.activityState}
                </span>
              )}
              {activeBalance?.syncFailed && (
                <span className="px-1 py-0.2 text-[9px] font-mono font-semibold rounded bg-amber-950/80 text-amber-300 border border-amber-500/50 shrink-0" title="Balance checked locally, but PATCH /api/addresses failed to sync">
                  Not synced
                </span>
              )}
              <span className="px-1 py-0.2 text-[9px] font-mono rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">{entry.symbol}</span>
            </div>
            {balInfo.checkedTimeShort && (
              <span className="text-[10px] font-mono text-slate-400 tabular-nums truncate">
                Checked {balInfo.checkedTimeShort}{balInfo.activityDetail ? ` · ${balInfo.activityDetail}` : ''}
              </span>
            )}
          </div>
        </td>

        <td className="py-2.5 px-2 min-w-[130px] max-w-[175px] font-sans text-xs align-middle">
          <div className="flex flex-col gap-0.5 min-w-0 leading-tight">
            {(inDatabase ?? isWalletSecretInDatabase({ walletId: row.walletId, trackedId: row.trackedId, address: row.address })) ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 break-words">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span>In database</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 break-words">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-600 shrink-0" />
                <span>Not in database</span>
              </span>
            )}
            {row.hasSecret && (
              <span className="text-[10px] font-mono text-sky-300 break-words">
                On this device
              </span>
            )}
            {(isRevealed || dbRevealOpen) && (
              <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold select-none text-[10px] leading-tight">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
                <span>Revealed below</span>
              </span>
            )}
          </div>
        </td>

        <td className="py-2.5 px-2 sm:px-2.5 text-right whitespace-nowrap align-middle">
          <WalletTableRowMenu
            row={row} isEvm={isEvm} isChecking={isChecking} activeChainKey={activeChainKey} entry={entry} explorerUrl={explorerUrl} secretKeyLabel={secretKeyLabel}
            copied={copied} isRevealed={isRevealed} isDbRevealed={dbRevealOpen}
            onCheckRow={() => onCheckRow(row, activeChainKey)} onCopyAddress={() => void handleCopyAddress()}
            onCheckAllChains={() => onCheckAllChains(row)} onDeriveNextAddress={() => void onDeriveNextAddress(row)}
            onToggleReveal={handleToggleLocalReveal} onToggleDbReveal={handleToggleDbReveal}
            onToggleTrack={() => onToggleTrack(row)} onDeleteRow={() => onDeleteRow(row)}
          />
        </td>
      </tr>
      {row.hasSecret && isRevealed && revealedSecret && !dbRevealOpen && (
        <RowSecretRevealPanel colSpan={8} secret={revealedSecret} label={`Revealed ${secretKeyLabel} · ${row.label} (Secret on this device only)`} onClose={onHideReveal} />
      )}
      {dbRevealOpen && !isRevealed && (
        <tr className="bg-slate-950/95 border-b border-sky-500/30">
          <td colSpan={8} className="p-3 w-full max-w-full">
            <DbSecretRevealBox
              walletId={row.walletId ?? row.address}
              label={`Database Key · ${row.label}`}
              onClose={() => setDbRevealOpen(false)}
            />
          </td>
        </tr>
      )}
    </>
  )
}

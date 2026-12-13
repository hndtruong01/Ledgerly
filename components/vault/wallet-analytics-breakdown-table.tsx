// components/vault/wallet-analytics-breakdown-table.tsx — Per-wallet analytics table with sortable Balance column and Quick Use → Vanity
'use client'

import React, { useMemo, useState } from 'react'
import { ArrowUpDown, CheckSquare, SearchCode, Square } from 'lucide-react'
import { Eip8117ToggleButton, useEip8117Format } from '@/components/ui/eip8117-address'
import { QuickUseVanityDialog } from '@/components/vault/quick-use-vanity-dialog'
import { WalletAnalyticsBreakdownRow } from '@/components/vault/wallet-analytics-breakdown-row'
import type { RowBalanceState } from '@/components/vault/wallet-balance-types'
import { WalletUniquenessLookup } from '@/components/vault/wallet-uniqueness-lookup'
import type { TokenCohortStat, TraitKind, WalletAddressProfile } from '@/lib/wallet-analytics'

export interface WalletAnalyticsBreakdownTableProps {
  profiles: WalletAddressProfile[]
  selectedIds: string[]
  resolvedBalances?: Record<string, RowBalanceState>
  onToggleSelectId: (id: string) => void
  onSelectManyIds: (ids: string[]) => void
  onScopeToSelected: () => void
  activeTokenStat: TokenCohortStat | null
  activeTraitKind: TraitKind | null
  activePositionalSlot: { pos: number; char: string } | null
  searchQuery: string
  onSearchQueryChange: (q: string) => void
  onSelectWallet?: (profile: WalletAddressProfile) => void
}

export type SortKey = 'specialness' | 'unique' | 'zeros' | 'digits' | 'entropy' | 'label' | 'balance'
const PAGE_SIZE = 50

export const getProfileNumericBalance = (
  p: WalletAddressProfile,
  resolvedBalances?: Record<string, RowBalanceState>
): number => {
  const familyKey = `${(p.chainFamily || 'evm').toLowerCase()}:${p.address.toLowerCase()}`
  const chainKey = `${(p.chain || 'ethereum').toLowerCase()}:${p.address.toLowerCase()}`
  const rState = resolvedBalances?.[familyKey] ?? resolvedBalances?.[chainKey]
  if (rState) {
    if (rState.status === 'Not checked' && rState.eth === null) return -1
    const n = parseFloat(rState.eth || '0')
    return Number.isFinite(n) ? n : -1
  }
  if (p.balance) {
    const snap = p.balance
    const ethStr = typeof snap.eth === 'string' ? snap.eth : snap.eth?.formatted
    if (!ethStr || snap.status === 'error' || snap.status === 'rate_limited') return -1
    const n = parseFloat(ethStr || '0')
    return Number.isFinite(n) ? n : -1
  }
  return -1
}

export const WalletAnalyticsBreakdownTable = ({
  profiles, selectedIds, resolvedBalances, onToggleSelectId, onSelectManyIds, onScopeToSelected,
  activeTokenStat, activeTraitKind, activePositionalSlot, searchQuery, onSearchQueryChange, onSelectWallet,
}: WalletAnalyticsBreakdownTableProps): React.ReactElement => {
  const [sortKey, setSortKey] = useState<SortKey>('specialness')
  const [sortDesc, setSortDesc] = useState<boolean>(true)
  const [page, setPage] = useState<number>(1)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [lookupState, setLookupState] = useState<{ profileId: string; start: number; length: number } | null>(null)
  const [dragRowState, setDragRowState] = useState<{ profileId: string; anchor: number } | null>(null)
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({})
  const [quickUseTarget, setQuickUseTarget] = useState<{ address: string; label: string; chain?: string } | null>(null)
  const { enabled: eip8117Enabled } = useEip8117Format()

  const toggleRowTraits = (id: string): void => setExpandedRowIds((prev) => ({ ...prev, [id]: !prev[id] }))

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return profiles
      .filter((p) => {
        if (activePositionalSlot && (!p.isEvmHex || p.normalizedBody[activePositionalSlot.pos] !== activePositionalSlot.char)) return false
        if (activeTokenStat && !activeTokenStat.ownerWalletIds.includes(p.id)) return false
        if (activeTraitKind && !p.traits.some((t) => t.kind === activeTraitKind)) return false
        if (q && !p.label.toLowerCase().includes(q) && !p.address.toLowerCase().includes(q) && !p.traits.some((t) => t.label.toLowerCase().includes(q))) return false
        return true
      })
      .sort((a, b) => {
        const dir = sortDesc ? -1 : 1
        if (sortKey === 'balance') return (getProfileNumericBalance(a, resolvedBalances) - getProfileNumericBalance(b, resolvedBalances)) * dir
        if (sortKey === 'specialness') return (a.specialnessScore - b.specialnessScore || a.traitProbabilityOneIn - b.traitProbabilityOneIn) * dir
        if (sortKey === 'unique') return (a.uniqueOneOfOneTokens.length - b.uniqueOneOfOneTokens.length) * dir
        if (sortKey === 'zeros') return (a.leadingZeroNibbles - b.leadingZeroNibbles) * dir
        if (sortKey === 'digits') return (a.digitRatio - b.digitRatio) * dir
        if (sortKey === 'entropy') return (a.shannonEntropy - b.shannonEntropy) * dir
        return a.label.localeCompare(b.label) * dir
      })
  }, [profiles, activePositionalSlot, activeTokenStat, activeTraitKind, searchQuery, sortKey, sortDesc, resolvedBalances])

  const totalPages = Math.max(1, Math.ceil(filteredProfiles.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filteredProfiles.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const allFilteredSelected = filteredProfiles.length > 0 && filteredProfiles.every((p) => selectedSet.has(p.id))
  const handleSort = (key: SortKey): void => { if (sortKey === key) setSortDesc((v) => !v); else { setSortKey(key); setSortDesc(true) } }
  const activeLookupProfile = useMemo(() => (lookupState ? profiles.find((p) => p.id === lookupState.profileId) ?? null : null), [lookupState, profiles])

  return (
    <div className="w-full min-w-0 max-w-full rounded-lg border border-slate-800 bg-slate-900/60 overflow-hidden" onMouseUp={() => setDragRowState(null)}>
      {quickUseTarget && <QuickUseVanityDialog isOpen={Boolean(quickUseTarget)} address={quickUseTarget.address} chain={quickUseTarget.chain} label={quickUseTarget.label} onClose={() => setQuickUseTarget(null)} />}
      <div className="p-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-sm font-semibold text-slate-100">Per-Wallet Address &amp; Character Breakdown ({filteredProfiles.length})</h3>
          <Eip8117ToggleButton compact />
          {filteredProfiles.length > 0 && (
            <button type="button" onClick={() => setLookupState((prev) => (prev ? null : { profileId: filteredProfiles[0]!.id, start: 0, length: 4 }))} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono border cursor-pointer ${lookupState ? 'border-sky-400 bg-sky-950/60 text-sky-200' : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'}`}>
              <SearchCode className="w-3.5 h-3.5 text-sky-400" /><span>{lookupState ? 'Hide Lookup' : 'Substring Uniqueness Lookup'}</span>
            </button>
          )}
          {filteredProfiles.length > 0 && (
            <button type="button" onClick={() => onSelectManyIds(allFilteredSelected ? [] : filteredProfiles.map((p) => p.id))} className="px-2.5 py-1 rounded text-xs font-medium bg-slate-950 text-slate-200 border border-slate-800 hover:bg-slate-800 cursor-pointer">
              {allFilteredSelected ? `Deselect All (${selectedIds.length})` : `Select All (${filteredProfiles.length})`}
            </button>
          )}
          {selectedIds.length > 0 && (
            <div className="inline-flex items-center gap-2">
              <button type="button" onClick={onScopeToSelected} className="px-2.5 py-1 rounded text-xs font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer">Compare Selected ({selectedIds.length})</button>
              <button type="button" onClick={() => onSelectManyIds([])} className="px-2 py-1 rounded text-xs text-slate-400 hover:text-slate-200 border border-slate-700 cursor-pointer">Clear</button>
            </div>
          )}
        </div>
        <input type="text" value={searchQuery} onChange={(e) => { onSearchQueryChange(e.target.value); setPage(1) }} placeholder="Filter by address, label, or pattern..." className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-md border border-slate-700 bg-slate-950 text-base sm:text-xs font-mono text-slate-100 placeholder:text-slate-500 w-full sm:w-72" />
      </div>

      {activeLookupProfile && lookupState && (
        <div className="p-4 border-b border-slate-800 bg-slate-950/60">
          <WalletUniquenessLookup
            key={`${lookupState.profileId}-${lookupState.start}-${lookupState.length}`}
            profile={activeLookupProfile} scopedProfiles={profiles} initialStartPos={lookupState.start} initialLength={lookupState.length}
            onSelectWalletById={(wId) => { const found = profiles.find((pr) => pr.id === wId); if (found) onSelectWallet?.(found) }}
            onClose={() => setLookupState(null)}
          />
        </div>
      )}

      <div className="w-full max-w-full overflow-x-auto">
        <table className="w-full min-w-[1240px] table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-9" /><col className="w-32" /><col className="w-[360px]" /><col className="w-36" /><col className="w-36" /><col className="w-32" /><col className="w-40" /><col className="w-36" /><col className="w-28" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              <th className="py-2.5 px-2.5"><button type="button" onClick={() => onSelectManyIds(allFilteredSelected ? [] : filteredProfiles.map((p) => p.id))} aria-label="Select all" className="text-slate-400 hover:text-sky-400 cursor-pointer">{allFilteredSelected ? <CheckSquare className="w-4 h-4 text-sky-400" /> : <Square className="w-4 h-4" />}</button></th>
              <th className="py-2.5 px-2 cursor-pointer hover:text-slate-200" onClick={() => handleSort('label')}><span className="inline-flex items-center gap-1">Wallet <ArrowUpDown className="w-3 h-3" /></span></th>
              <th className="py-2.5 px-2">Address Body (Drag Hex to Check Uniqueness)</th>
              <th className="py-2.5 px-2 cursor-pointer hover:text-slate-200" onClick={() => handleSort('balance')}><span className="inline-flex items-center gap-1">Balance <ArrowUpDown className="w-3 h-3" /></span></th>
              <th className="py-2.5 px-2 cursor-pointer hover:text-slate-200" onClick={() => handleSort('specialness')}><span className="inline-flex items-center gap-1">Specialness &amp; Odds <ArrowUpDown className="w-3 h-3" /></span></th>
              <th className="py-2.5 px-2 cursor-pointer hover:text-slate-200" onClick={() => handleSort('unique')}><span className="inline-flex items-center gap-1">1-of-1 Unique <ArrowUpDown className="w-3 h-3" /></span></th>
              <th className="py-2.5 px-2">Special Numbers &amp; Words</th>
              <th className="py-2.5 px-2 cursor-pointer hover:text-slate-200" onClick={() => handleSort('digits')}><span className="inline-flex items-center gap-1">0–9 / A–F Counts <ArrowUpDown className="w-3 h-3" /></span></th>
              <th className="py-2.5 px-2 cursor-pointer hover:text-slate-200" onClick={() => handleSort('entropy')}><span className="inline-flex items-center gap-1">Entropy &amp; Zeros <ArrowUpDown className="w-3 h-3" /></span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-xs">
            {pageRows.map((p) => {
              const familyKey = `${(p.chainFamily || 'evm').toLowerCase()}:${p.address.toLowerCase()}`
              const chainKey = `${(p.chain || 'ethereum').toLowerCase()}:${p.address.toLowerCase()}`
              const balState = resolvedBalances?.[familyKey] ?? resolvedBalances?.[chainKey]
              return (
                <WalletAnalyticsBreakdownRow
                  key={p.id}
                  profile={p}
                  balanceState={balState}
                  isChecked={selectedSet.has(p.id)}
                  isLookupActive={lookupState?.profileId === p.id}
                  lookupState={lookupState}
                  dragRowState={dragRowState}
                  eip8117Enabled={eip8117Enabled}
                  copiedId={copiedId}
                  isRowExpanded={Boolean(expandedRowIds[p.id])}
                  activeTokenStat={activeTokenStat}
                  activeTraitKind={activeTraitKind}
                  activePositionalSlot={activePositionalSlot}
                  onToggleSelectId={onToggleSelectId}
                  onSelectWallet={onSelectWallet}
                  onSetCopiedId={setCopiedId}
                  onSetLookupState={setLookupState}
                  onSetDragRowState={setDragRowState}
                  onToggleRowTraits={toggleRowTraits}
                  onQuickUse={(addr, lbl, chain) => setQuickUseTarget({ address: addr, label: lbl, chain })}
                />
              )
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <span>Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(filteredProfiles.length, safePage * PAGE_SIZE)} of {filteredProfiles.length} (50/page)</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-2 py-1 rounded bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 cursor-pointer">Prev</button>
            <span>{safePage} / {totalPages}</span>
            <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="px-2 py-1 rounded bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 cursor-pointer">Next</button>
          </div>
        </div>
      )}
    </div>
  )
}

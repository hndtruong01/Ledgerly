// components/vault/wallet-analytics-breakdown-table.tsx — Per-wallet analytics table with inline character highlighting, real trait probability readout, 50-row pagination, and Select All
'use client'

import React, { useMemo, useState } from 'react'
import { ArrowUpDown, Check, CheckSquare, Copy, Square } from 'lucide-react'
import type {
  HighlightSpan,
  TokenCohortStat,
  TraitKind,
  WalletAddressProfile,
} from '@/lib/wallet-analytics'

interface WalletAnalyticsBreakdownTableProps {
  profiles: WalletAddressProfile[]
  selectedIds: string[]
  onToggleSelectId: (id: string) => void
  onSelectManyIds: (ids: string[]) => void
  onScopeToSelected: () => void
  activeTokenStat: TokenCohortStat | null
  activeTraitKind: TraitKind | null
  activePositionalSlot: { pos: number; char: string } | null
  searchQuery: string
  onSearchQueryChange: (q: string) => void
}

type SortKey = 'specialness' | 'unique' | 'zeros' | 'digits' | 'entropy' | 'label'

const PAGE_SIZE = 50

const computeHighlightMask = (
  profile: WalletAddressProfile,
  activeTokenStat: TokenCohortStat | null,
  activeTraitKind: TraitKind | null,
  activePositionalSlot: { pos: number; char: string } | null
): boolean[] => {
  const len = profile.rawBody.length
  const mask = new Array<boolean>(len).fill(false)
  const spans: HighlightSpan[] = []

  if (activePositionalSlot && profile.normalizedBody[activePositionalSlot.pos] === activePositionalSlot.char) {
    spans.push({ start: activePositionalSlot.pos, end: activePositionalSlot.pos + 1 })
  }
  if (activeTokenStat) {
    spans.push(...(activeTokenStat.spansByWalletId[profile.id] ?? []))
  }
  if (activeTraitKind) {
    for (const t of profile.traits) {
      if (t.kind === activeTraitKind && t.endIndex > t.startIndex) spans.push({ start: t.startIndex, end: t.endIndex })
    }
  }
  if (!activePositionalSlot && !activeTokenStat && !activeTraitKind) {
    for (const t of profile.traits.slice(0, 2)) {
      if (t.endIndex > t.startIndex) spans.push({ start: t.startIndex, end: t.endIndex })
    }
  }

  for (const sp of spans) {
    for (let i = Math.max(0, sp.start); i < Math.min(len, sp.end); i += 1) mask[i] = true
  }
  return mask
}

export const WalletAnalyticsBreakdownTable = ({
  profiles, selectedIds, onToggleSelectId, onSelectManyIds, onScopeToSelected,
  activeTokenStat, activeTraitKind, activePositionalSlot, searchQuery, onSearchQueryChange,
}: WalletAnalyticsBreakdownTableProps): React.ReactElement => {
  const [sortKey, setSortKey] = useState<SortKey>('specialness')
  const [sortDesc, setSortDesc] = useState<boolean>(true)
  const [page, setPage] = useState<number>(1)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return profiles
      .filter((p) => {
        if (activePositionalSlot && (!p.isEvmHex || p.normalizedBody[activePositionalSlot.pos] !== activePositionalSlot.char)) return false
        if (activeTokenStat && !activeTokenStat.ownerWalletIds.includes(p.id)) return false
        if (activeTraitKind && !p.traits.some((t) => t.kind === activeTraitKind)) return false
        if (q) {
          const inLabel = p.label.toLowerCase().includes(q)
          const inAddr = p.address.toLowerCase().includes(q)
          const inTraits = p.traits.some((t) => t.label.toLowerCase().includes(q))
          if (!inLabel && !inAddr && !inTraits) return false
        }
        return true
      })
      .sort((a, b) => {
        const dir = sortDesc ? -1 : 1
        if (sortKey === 'specialness') return (a.specialnessScore - b.specialnessScore || a.traitProbabilityOneIn - b.traitProbabilityOneIn) * dir
        if (sortKey === 'unique') return (a.uniqueOneOfOneTokens.length - b.uniqueOneOfOneTokens.length) * dir
        if (sortKey === 'zeros') return (a.leadingZeroNibbles - b.leadingZeroNibbles) * dir
        if (sortKey === 'digits') return (a.digitRatio - b.digitRatio) * dir
        if (sortKey === 'entropy') return (a.shannonEntropy - b.shannonEntropy) * dir
        return a.label.localeCompare(b.label) * dir
      })
  }, [profiles, activePositionalSlot, activeTokenStat, activeTraitKind, searchQuery, sortKey, sortDesc])

  const totalPages = Math.max(1, Math.ceil(filteredProfiles.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filteredProfiles.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const allFilteredSelected = filteredProfiles.length > 0 && filteredProfiles.every((p) => selectedSet.has(p.id))

  const handleSort = (key: SortKey): void => {
    if (sortKey === key) setSortDesc((v) => !v)
    else { setSortKey(key); setSortDesc(true) }
  }

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 overflow-hidden">
      <div className="p-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-semibold text-slate-100">
            Per-Wallet Address &amp; Character Breakdown ({filteredProfiles.length})
          </h3>
          {filteredProfiles.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectManyIds(allFilteredSelected ? [] : filteredProfiles.map((p) => p.id))}
              className="px-2.5 py-1 rounded text-xs font-medium bg-slate-950 text-slate-200 border border-slate-800 hover:bg-slate-800 cursor-pointer"
            >
              {allFilteredSelected ? `Deselect All (${selectedIds.length})` : `Select All (${filteredProfiles.length})`}
            </button>
          )}
          {selectedIds.length > 0 && (
            <div className="inline-flex items-center gap-2">
              <button
                type="button" onClick={onScopeToSelected}
                className="px-2.5 py-1 rounded text-xs font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer"
              >
                Compare Selected ({selectedIds.length})
              </button>
              <button
                type="button" onClick={() => onSelectManyIds([])}
                className="px-2 py-1 rounded text-xs text-slate-400 hover:text-slate-200 border border-slate-700 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        <input
          type="text" value={searchQuery}
          onChange={(e) => { onSearchQueryChange(e.target.value); setPage(1) }}
          placeholder="Filter by address substring, label, or pattern..."
          className="px-3 py-1.5 rounded-md border border-slate-700 bg-slate-950 text-xs font-mono text-slate-100 placeholder:text-slate-500 w-full sm:w-72"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              <th className="py-2.5 px-3 w-9">
                <button
                  type="button"
                  onClick={() => onSelectManyIds(allFilteredSelected ? [] : filteredProfiles.map((p) => p.id))}
                  aria-label="Select all filtered wallets"
                  className="text-slate-400 hover:text-sky-400 cursor-pointer"
                >
                  {allFilteredSelected ? <CheckSquare className="w-4 h-4 text-sky-400" /> : <Square className="w-4 h-4" />}
                </button>
              </th>
              <th className="py-2.5 px-3 cursor-pointer hover:text-slate-200" onClick={() => handleSort('label')}>
                <span className="inline-flex items-center gap-1">Wallet <ArrowUpDown className="w-3 h-3" /></span>
              </th>
              <th className="py-2.5 px-3">Highlighted Address Body</th>
              <th className="py-2.5 px-3 cursor-pointer hover:text-slate-200" onClick={() => handleSort('specialness')}>
                <span className="inline-flex items-center gap-1">Specialness &amp; Real Probability <ArrowUpDown className="w-3 h-3" /></span>
              </th>
              <th className="py-2.5 px-3 cursor-pointer hover:text-slate-200" onClick={() => handleSort('unique')}>
                <span className="inline-flex items-center gap-1">1-of-1 Unique <ArrowUpDown className="w-3 h-3" /></span>
              </th>
              <th className="py-2.5 px-3">Special Numbers &amp; Words</th>
              <th className="py-2.5 px-3 cursor-pointer hover:text-slate-200" onClick={() => handleSort('digits')}>
                <span className="inline-flex items-center gap-1">0–9 / A–F <ArrowUpDown className="w-3 h-3" /></span>
              </th>
              <th className="py-2.5 px-3 cursor-pointer hover:text-slate-200" onClick={() => handleSort('entropy')}>
                <span className="inline-flex items-center gap-1">Entropy &amp; Zeros <ArrowUpDown className="w-3 h-3" /></span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-xs">
            {pageRows.map((p) => {
              const mask = computeHighlightMask(p, activeTokenStat, activeTraitKind, activePositionalSlot)
              const isChecked = selectedSet.has(p.id)
              return (
                <tr key={p.id} className={`hover:bg-slate-800/40 ${isChecked ? 'bg-sky-950/20' : ''}`}>
                  <td className="py-2.5 px-3">
                    <button type="button" onClick={() => onToggleSelectId(p.id)} className="text-slate-400 hover:text-sky-400 cursor-pointer">
                      {isChecked ? <CheckSquare className="w-4 h-4 text-sky-400" /> : <Square className="w-4 h-4" />}
                    </button>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-100">{p.label}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {p.source === 'vault' ? 'Vault' : 'Watch'} · {p.chain}{p.batchTag ? ` · ${p.batchTag}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-xs whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5 bg-slate-950/90 px-2.5 py-1 rounded border border-slate-800">
                      <span className="text-slate-500">{p.prefix}</span>
                      <span>
                        {p.rawBody.split('').map((ch, idx) => (
                          <span
                            key={idx}
                            className={
                              mask[idx]
                                ? 'bg-sky-400 text-slate-950 font-bold px-0.5 rounded-[2px]'
                                : ch >= '0' && ch <= '9' ? 'text-slate-200' : 'text-slate-400'
                            }
                          >
                            {ch}
                          </span>
                        ))}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(p.address)
                          setCopiedId(p.id)
                          window.setTimeout(() => setCopiedId(null), 1500)
                        }}
                        title="Copy full address"
                        className="ml-1 text-slate-500 hover:text-slate-200 cursor-pointer"
                      >
                        {copiedId === p.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className={`font-bold ${p.specialnessScore >= 40 ? 'text-amber-300' : p.specialnessScore >= 20 ? 'text-sky-300' : 'text-slate-300'}`}>
                        {p.specialnessScore}/100
                      </span>
                      <div className="w-14 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full bg-amber-400" style={{ width: `${p.specialnessScore}%` }} />
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5 font-sans">
                      {p.traitProbabilityReadout}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    {p.uniqueOneOfOneTokens.length > 0 ? (
                      <div className="flex flex-wrap gap-1 max-w-44">
                        {p.uniqueOneOfOneTokens.slice(0, 5).map((tok) => (
                          <span key={tok} className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-950/50 text-amber-300 border border-amber-500/30">
                            {tok}
                          </span>
                        ))}
                      </div>
                    ) : <span className="text-[11px] font-mono text-slate-500">—</span>}
                  </td>
                  <td className="py-2.5 px-3">
                    {p.traits.length > 0 ? (
                      <div className="flex flex-wrap gap-1 max-w-60">
                        {p.traits.slice(0, 4).map((t) => (
                          <span key={t.id} title={`${t.description} · ${t.probabilityReadout}`} className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-950/50 text-sky-200 border border-sky-500/30">
                            {t.label}
                          </span>
                        ))}
                      </div>
                    ) : <span className="text-[11px] text-slate-500">Standard random</span>}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                    <span className="text-sky-300">{Math.round(p.digitRatio * 100)}% num</span>
                    <span className="text-slate-500"> · </span>
                    <span className="text-amber-300">{Math.round((1 - p.digitRatio) * 100)}% hex</span>
                    <div className="text-[10px] text-slate-500">
                      {p.digitCount}d / {p.letterCount}a · top &apos;{p.mostFrequentChar.char.toUpperCase()}&apos;({p.mostFrequentChar.count}×)
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                    <div className="text-slate-200">{p.shannonEntropy.toFixed(2)} bits</div>
                    <div className="text-[10px] text-slate-400">
                      {p.leadingZeroNibbles} lead 0s · {p.calldataZeroBytes} zero-bytes
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <span>
            Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(filteredProfiles.length, safePage * PAGE_SIZE)} of {filteredProfiles.length} (50/page)
          </span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-2.5 py-1 rounded border border-slate-700 disabled:opacity-40 hover:text-slate-100 cursor-pointer">Prev</button>
            <span>Page {safePage}/{totalPages}</span>
            <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="px-2.5 py-1 rounded border border-slate-700 disabled:opacity-40 hover:text-slate-100 cursor-pointer">Next</button>
          </div>
        </div>
      )}
    </div>
  )
}

// components/vault/wallet-analytics-traits-card.tsx — Collapsible theme-grouped Special Numbers, Checksum Properties, Repetition & Sequences, Symmetry, and Vocabulary explorer
'use client'

import React, { useEffect, useState } from 'react'
import { Award, Binary, BookOpen, CheckCircle2, ChevronDown, ChevronRight, Flame, FlipHorizontal, Hash, Info, Repeat, Sparkles, TrendingUp } from 'lucide-react'
import type { CohortAnalyticsReport, TraitKind } from '@/lib/wallet-analytics'

interface WalletAnalyticsTraitsCardProps {
  report: CohortAnalyticsReport
  selectedTraitKind: TraitKind | null
  onSelectTraitKind: (kind: TraitKind | null) => void
}

type TraitGroupId = 'zero_gas' | 'checksum' | 'repetition_sequences' | 'symmetry' | 'vocabulary_composition'

interface TraitItemMeta {
  kind: TraitKind
  title: string
  subtitle: string
  examples: string
  tooltip?: string
  icon: React.ComponentType<{ className?: string }>
  accentClass: string
}

interface TraitThemeGroup {
  id: TraitGroupId
  title: string
  description: string
  items: ReadonlyArray<TraitItemMeta>
}

const STORAGE_KEY = 'ledgerly.analytics.trait_groups.v1'

const DEFAULT_EXPANDED: Record<TraitGroupId, boolean> = {
  zero_gas: true,
  checksum: false,
  repetition_sequences: false,
  symmetry: false,
  vocabulary_composition: false,
}

const TRAIT_GROUPS: ReadonlyArray<TraitThemeGroup> = [
  {
    id: 'zero_gas',
    title: 'Zero & Gas Patterns',
    description: 'EIP-8117 leading zero nibbles and calldata gas-optimization prefixes',
    items: [
      { kind: 'leading_zeros', title: 'Leading Zero Nibbles (EIP-8117)', subtitle: 'Consecutive 0 nibbles after 0x (1/16^n · Uniswap V4 calldata gas saver)', examples: '0x0‹4›… · 0x0000…', icon: Flame, accentClass: 'text-cyan-400 border-cyan-500/30 bg-cyan-950/25' },
    ],
  },
  {
    id: 'checksum',
    title: 'Checksum Properties',
    description: 'Post-generation EIP-55 Keccak-256 casing uniformity across hex letters',
    items: [
      { kind: 'checksum_uniform', title: 'Checksum-Uniform Letters', subtitle: 'All EIP-55 a–f letters are uniform UPPER or lower case (2 × (1/2)^k)', examples: 'All A–F UPPER · All a–f lower', icon: CheckCircle2, accentClass: 'text-fuchsia-400 border-fuchsia-500/30 bg-fuchsia-950/25' },
      { kind: 'leet_word_uniform_checksum', title: 'Uniform-Checksum Hex Word', subtitle: 'Known hex word (DEAD, CAFE) rendered in uniform EIP-55 case', examples: 'DEAD · CAFE · BEEF · BABE', icon: Sparkles, accentClass: 'text-rose-400 border-rose-500/30 bg-rose-950/25' },
    ],
  },
  {
    id: 'repetition_sequences',
    title: 'Repetition & Sequences',
    description: 'Consecutive identical runs and stepping ascending/descending hex progressions',
    items: [
      { kind: 'repeat', title: 'Repeating Runs', subtitle: '3+ identical digits or hex letters in a row', examples: '777 · 8888 · 0000 · FFFF', icon: Repeat, accentClass: 'text-sky-400 border-sky-500/30 bg-sky-950/25' },
      { kind: 'sequence_asc', title: 'Ascending', subtitle: 'Stepping up +1 consecutively across hex/digits', examples: '1234 · 5678 · ABCD · 0123', icon: TrendingUp, accentClass: 'text-emerald-400 border-emerald-500/30 bg-emerald-950/25' },
      { kind: 'sequence_desc', title: 'Descending', subtitle: 'Stepping down -1 consecutively across hex/digits', examples: '9876 · 4321 · FEDC · DCBA', icon: TrendingUp, accentClass: 'text-teal-400 border-teal-500/30 bg-teal-950/25' },
    ],
  },
  {
    id: 'symmetry',
    title: 'Symmetry',
    description: 'Bookend reflections, identical bookends, and internal palindromic substrings',
    items: [
      {
        kind: 'mirror_ends', title: 'Mirror Bookends',
        subtitle: 'Address start and end are mirror reflections',
        tooltip: 'Mirror = full address reversed-prefix match',
        examples: '0xAB1…1BA · 0x7F…F7', icon: FlipHorizontal, accentClass: 'text-purple-400 border-purple-500/30 bg-purple-950/25',
      },
      {
        kind: 'same_ends', title: 'Matching Bookends',
        subtitle: 'Identical prefix and suffix sequence',
        tooltip: 'Matching = exact same prefix/suffix string',
        examples: '0xDEAD…DEAD · 0x99…99', icon: Award, accentClass: 'text-indigo-400 border-indigo-500/30 bg-indigo-950/25',
      },
      {
        kind: 'palindrome', title: 'Symmetric Palindromes',
        subtitle: '5+ character palindrome inside the address body',
        tooltip: 'Symmetric Palindrome = any 5+ char palindrome substring anywhere',
        examples: '12321 · ABCCBA · 70507', icon: FlipHorizontal, accentClass: 'text-pink-400 border-pink-500/30 bg-pink-950/25',
      },
    ],
  },
  {
    id: 'vocabulary_composition',
    title: 'Vocabulary & Composition',
    description: 'Recognizable hex/leet words and overall digit vs letter character balance',
    items: [
      { kind: 'leet_word', title: 'Hex & Leet Vocabulary', subtitle: 'Recognizable dictionary & leet words embedded', examples: 'DEAD · BEEF · CAFE · BABE · 1337 · C0FFEE', icon: BookOpen, accentClass: 'text-amber-400 border-amber-500/30 bg-amber-950/25' },
      { kind: 'numeric_heavy', title: 'Digit-Heavy (≥72% Numbers)', subtitle: 'Addresses dominated by numeric digits 0–9', examples: '29+/40 chars are digits', icon: Hash, accentClass: 'text-lime-400 border-lime-500/30 bg-lime-950/25' },
      { kind: 'alpha_heavy', title: 'Letter-Heavy (≥65% Hex Alpha)', subtitle: 'Addresses dominated by hex letters A–F', examples: '26+/40 chars are A–F', icon: Binary, accentClass: 'text-orange-400 border-orange-500/30 bg-orange-950/25' },
    ],
  },
]

export const WalletAnalyticsTraitsCard = ({
  report,
  selectedTraitKind,
  onSelectTraitKind,
}: WalletAnalyticsTraitsCardProps): React.ReactElement => {
  const [expandedGroups, setExpandedGroups] = useState<Record<TraitGroupId, boolean>>(() => {
    if (typeof window === 'undefined') return DEFAULT_EXPANDED
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (!raw) return DEFAULT_EXPANDED
      const parsed = JSON.parse(raw) as Partial<Record<TraitGroupId, boolean>>
      return { ...DEFAULT_EXPANDED, ...parsed }
    } catch {
      return DEFAULT_EXPANDED
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(expandedGroups))
    } catch {
      // ignore storage quota errors
    }
  }, [expandedGroups])

  const toggleGroup = (id: TraitGroupId): void => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const notableTraits = report.profiles
    .flatMap((p) =>
      p.traits
        .filter((t) => !selectedTraitKind || t.kind === selectedTraitKind)
        .map((t) => ({ walletId: p.id, walletLabel: p.label, trait: t }))
    )
    .sort((a, b) => b.trait.probabilityOneIn - a.trait.probabilityOneIn || b.trait.rarityPoints - a.trait.rarityPoints)
    .slice(0, 18)

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Special Numbers, Sequences, Palindromes &amp; Hex Words</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Automatically scans every address for repeating digits, sequential runs, mirror symmetry, hex words, and calldata gas-saving zero prefixes with exact 1-in-X mathematical probability.
          </p>
        </div>
        {selectedTraitKind && (
          <button
            type="button" onClick={() => onSelectTraitKind(null)}
            className="px-2.5 py-1 rounded text-xs font-mono text-amber-300 border border-amber-500/40 bg-amber-950/40 hover:bg-amber-900/50 cursor-pointer"
          >
            Clear Trait Filter
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {TRAIT_GROUPS.map((group) => {
          const isOpen = expandedGroups[group.id]
          const groupTotalHits = group.items.reduce((acc, item) => acc + (report.traitCountsByKind[item.kind] ?? 0), 0)
          const hasSelectedTrait = group.items.some((item) => item.kind === selectedTraitKind)

          return (
            <div key={group.id} className={`rounded-md border ${hasSelectedTrait ? 'border-sky-500/60 bg-slate-950/70' : 'border-slate-800 bg-slate-950/40'}`}>
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isOpen}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-900/60 rounded-md cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isOpen ? <ChevronDown className="w-4 h-4 text-sky-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                  <span className="text-xs font-semibold text-slate-100">{group.title}</span>
                  <span className="text-[11px] text-slate-400 hidden sm:inline truncate">— {group.description}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-xs">
                  <span className="text-[11px] text-slate-500">{group.items.length} {group.items.length === 1 ? 'trait' : 'traits'}</span>
                  <span className={`px-2 py-0.5 rounded font-bold tabular-nums ${groupTotalHits > 0 ? 'bg-sky-950/80 text-sky-300 border border-sky-500/30' : 'bg-slate-900 text-slate-500'}`}>
                    {groupTotalHits} {groupTotalHits === 1 ? 'hit' : 'hits'}
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="p-3 pt-1 border-t border-slate-800/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {group.items.map((item) => {
                    const Icon = item.icon
                    const count = report.traitCountsByKind[item.kind] ?? 0
                    const isSelected = selectedTraitKind === item.kind
                    return (
                      <button
                        key={item.kind}
                        type="button"
                        title={item.tooltip ?? item.subtitle}
                        onClick={() => onSelectTraitKind(isSelected ? null : item.kind)}
                        className={`text-left p-3 rounded-md border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                          isSelected
                            ? 'border-sky-400 bg-sky-950/50 shadow-xs'
                            : count > 0
                              ? `${item.accentClass} hover:border-slate-600`
                              : 'border-slate-800/70 bg-slate-950/30 opacity-60 hover:opacity-90'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 w-full">
                          <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.title}</span>
                          </span>
                          <span className={`font-mono text-xs font-bold tabular-nums px-1.5 py-0.5 rounded ${count > 0 ? 'bg-slate-900/90 text-slate-100' : 'text-slate-500'}`}>
                            {count}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <p className="text-[11px] text-slate-300 leading-snug">{item.subtitle}</p>
                          {item.tooltip && (
                            <p className="text-[10px] font-mono text-sky-300/90 flex items-center gap-1 bg-slate-950/70 px-1.5 py-0.5 rounded border border-slate-800">
                              <Info className="w-3 h-3 shrink-0 text-sky-400" />
                              <span>{item.tooltip}</span>
                            </p>
                          )}
                          <p className="text-[10px] font-mono text-slate-500 truncate">{item.examples}</p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {notableTraits.length > 0 && (
        <div className="pt-2 border-t border-slate-800/80 space-y-2">
          <div className="text-[11px] font-medium text-slate-300">
            Top Detected Special Patterns in Active Scope (Sorted by Real Pattern Rarity):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {notableTraits.map((entry, idx) => (
              <button
                key={`${entry.walletId}-${entry.trait.id}-${idx}`}
                type="button"
                onClick={() => onSelectTraitKind(selectedTraitKind === entry.trait.kind ? null : entry.trait.kind)}
                title={`${entry.trait.description} · ${entry.trait.probabilityReadout}`}
                className="px-2.5 py-1 rounded border border-slate-700/80 bg-slate-950/80 hover:border-sky-500/50 text-xs font-mono inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="text-sky-300 font-semibold">{entry.trait.label}</span>
                <span className="text-amber-300/90 text-[10px]">(~1 in {entry.trait.probabilityOneIn.toLocaleString('en-US')})</span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-300 font-sans text-[11px] truncate max-w-28">{entry.walletLabel}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

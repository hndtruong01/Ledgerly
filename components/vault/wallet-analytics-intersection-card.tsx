// components/vault/wallet-analytics-intersection-card.tsx — Shared by ALL (100% intersection) vs Exclusive 1-of-1 (Only 1 Wallet Has) character & n-gram matrix
'use client'

import React, { useState } from 'react'
import { CheckCircle2, Fingerprint, Layers, Sparkles } from 'lucide-react'
import type { CohortAnalyticsReport, NgramLength, TokenCohortStat } from '@/lib/wallet-analytics'

interface WalletAnalyticsIntersectionCardProps {
  report: CohortAnalyticsReport
  selectedTokenKey: string | null
  onSelectToken: (stat: TokenCohortStat | null) => void
}

const NGRAM_TABS: ReadonlyArray<{ k: NgramLength; label: string }> = [
  { k: 1, label: '1-Char (Single)' },
  { k: 2, label: '2-Char Combine' },
  { k: 3, label: '3-Char Combine' },
  { k: 4, label: '4-Char Combine' },
]

export const WalletAnalyticsIntersectionCard = ({
  report,
  selectedTokenKey,
  onSelectToken,
}: WalletAnalyticsIntersectionCardProps): React.ReactElement => {
  const [ngramLen, setNgramLen] = useState<NgramLength>(2)
  const [matchMode, setMatchMode] = useState<'global' | 'positional'>('global')

  const sharedList =
    matchMode === 'positional'
      ? report.positionalSharedByAll
      : report.sharedByAllByLength[ngramLen]
  const uniqueList =
    matchMode === 'positional'
      ? report.positionalOnlyOneHas
      : report.onlyOneHasByLength[ngramLen]
  const topSharedPartial = report.topSharedByLength[ngramLen].filter(
    (item) => item.walletCount < report.scopedCount
  )

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Fingerprint className="w-4 h-4 text-sky-400 shrink-0" />
            <span>Cohort Character &amp; Combination Intersection</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Compare characters or combinations shared by <span className="text-emerald-300 font-medium">100% of scoped wallets</span> vs. exclusive <span className="text-amber-300 font-medium">1-of-1 signatures</span> held by only a single wallet. Click any chip to highlight &amp; filter below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-slate-800 bg-slate-950/80 p-0.5">
            <button
              type="button"
              onClick={() => setMatchMode('global')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                matchMode === 'global'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Anywhere in Address
            </button>
            <button
              type="button"
              onClick={() => setMatchMode('positional')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                matchMode === 'positional'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Exact Slot (Pos 0..39)
            </button>
          </div>

          {matchMode === 'global' && (
            <div className="inline-flex rounded-md border border-slate-800 bg-slate-950/80 p-0.5">
              {NGRAM_TABS.map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => setNgramLen(t.k)}
                  className={`px-2.5 py-1 text-[11px] font-mono rounded cursor-pointer ${
                    ngramLen === t.k
                      ? 'bg-slate-800 text-sky-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Column 1: Shared by ALL (100% Intersection) */}
        <div className="rounded-md border border-slate-800/90 bg-slate-950/50 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                Shared by ALL Wallets ({sharedList.length})
              </span>
            </span>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              100% Coverage ({report.scopedCount}/{report.scopedCount})
            </span>
          </div>

          {sharedList.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto pr-1">
              {sharedList.map((stat) => {
                const active = selectedTokenKey === stat.token
                return (
                  <button
                    key={stat.token}
                    type="button"
                    onClick={() => onSelectToken(active ? null : stat)}
                    title={`Present in all ${stat.walletCount} scoped wallets`}
                    className={`px-2 py-1 rounded text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-500 text-slate-950 border-emerald-300 font-bold'
                        : 'bg-emerald-950/40 text-emerald-200 border-emerald-500/30 hover:border-emerald-400/60'
                    }`}
                  >
                    {stat.displayLabel}
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-400 py-2 space-y-2">
              <p>
                No {matchMode === 'positional' ? 'exact slot character' : `${ngramLen}-char combination`} is present in 100% of all {report.scopedCount} scoped wallets.
              </p>
              {matchMode === 'global' && topSharedPartial.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
                  <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1">
                    <Layers className="w-3 h-3 text-sky-400" />
                    <span>Highest Shared Combinations in Cohort:</span>
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {topSharedPartial.slice(0, 18).map((stat) => {
                      const active = selectedTokenKey === stat.token
                      return (
                        <button
                          key={stat.token}
                          type="button"
                          onClick={() => onSelectToken(active ? null : stat)}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums border cursor-pointer ${
                            active
                              ? 'bg-sky-400 text-slate-950 border-sky-300 font-bold'
                              : 'bg-slate-900 text-sky-200 border-slate-700 hover:border-sky-500/50'
                          }`}
                        >
                          {stat.displayLabel}{' '}
                          <span className={active ? 'text-slate-900' : 'text-slate-400'}>
                            ({stat.walletCount}/{report.scopedCount})
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {report.missingFromAllHexChars.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Hex Chars in ZERO Wallets:</span>
              <span className="font-mono text-rose-300 font-semibold">
                {report.missingFromAllHexChars.join(' · ')}
              </span>
            </div>
          )}
        </div>

        {/* Column 2: Exclusive 1-of-1 Signatures (Only 1 Wallet Has) */}
        <div className="rounded-md border border-slate-800/90 bg-slate-950/50 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                Only 1 Wallet Has — 1-of-1 Exclusive ({uniqueList.length})
              </span>
            </span>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              1/{report.scopedCount} Exclusivity
            </span>
          </div>

          {report.scopedCount < 2 ? (
            <p className="text-xs text-slate-400 py-2">
              Scope at least 2 wallets to compare 1-of-1 exclusive character combinations.
            </p>
          ) : uniqueList.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto pr-1">
              {uniqueList.slice(0, 72).map((stat) => {
                const active = selectedTokenKey === stat.token
                const ownerLabel = stat.ownerLabels[0] ?? '1 wallet'
                return (
                  <button
                    key={stat.token}
                    type="button"
                    onClick={() => onSelectToken(active ? null : stat)}
                    title={`Exclusive to ${ownerLabel}`}
                    className={`px-2 py-1 rounded text-xs font-mono tabular-nums border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-amber-400 text-slate-950 border-amber-200 font-bold'
                        : 'bg-amber-950/30 text-amber-200 border-amber-500/30 hover:border-amber-400/60'
                    }`}
                  >
                    <span>{stat.displayLabel}</span>
                    <span
                      className={`text-[10px] font-sans truncate max-w-20 ${
                        active ? 'text-slate-900 font-semibold' : 'text-amber-400/80'
                      }`}
                    >
                      · {ownerLabel}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-2">
              Every {matchMode === 'positional' ? 'slot character' : `${ngramLen}-char combination`} in this cohort is shared by at least 2 wallets. Try switching to {ngramLen < 4 ? `${ngramLen + 1}-Char Combine` : 'Exact Slot mode'} to uncover 1-of-1 signatures.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

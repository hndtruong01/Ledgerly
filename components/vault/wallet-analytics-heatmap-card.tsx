// components/vault/wallet-analytics-heatmap-card.tsx — 40-position EVM hex character heatmap (16x40) and hex alphabet frequency distribution
'use client'

import React, { useState } from 'react'
import { BarChart3, Grid3X3 } from 'lucide-react'
import { HEX_ALPHABET, type CohortAnalyticsReport } from '@/lib/wallet-analytics'

interface WalletAnalyticsHeatmapCardProps {
  report: CohortAnalyticsReport
  selectedPositionalSlot: { pos: number; char: string } | null
  onSelectPositionalSlot: (slot: { pos: number; char: string } | null) => void
  onSelectSingleChar: (char: string) => void
}

export const WalletAnalyticsHeatmapCard = ({
  report,
  selectedPositionalSlot,
  onSelectPositionalSlot,
  onSelectSingleChar,
}: WalletAnalyticsHeatmapCardProps): React.ReactElement => {
  const [viewMode, setViewMode] = useState<'distribution' | 'heatmap'>('distribution')
  const [hoveredCell, setHoveredCell] = useState<{ pos: number; char: string; count: number } | null>(null)

  const maxCharCount = Math.max(
    1,
    ...report.charDistribution.map((c) => c.totalOccurrences)
  )

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Grid3X3 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Character Frequency Distribution &amp; 40-Position Hex Heatmap</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Inspect global character frequency (<span className="font-mono text-slate-300">0–9</span> vs <span className="font-mono text-slate-300">A–F</span>) or switch to the 16×40 positional matrix to spot slot collisions.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-slate-800 bg-slate-950/80 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('distribution')}
            className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'distribution'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Hex Alphabet (0–F)</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('heatmap')}
            className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'heatmap'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>40-Slot Heatmap</span>
          </button>
        </div>
      </div>

      {viewMode === 'distribution' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {report.charDistribution.map((item) => {
              const barPct = Math.round((item.totalOccurrences / maxCharCount) * 100)
              const covPct = Math.round(item.walletCoverageRatio * 100)
              return (
                <button
                  key={item.char}
                  type="button"
                  onClick={() => onSelectSingleChar(item.char)}
                  title={`Click to filter wallets containing '${item.char.toUpperCase()}'`}
                  className="p-2.5 rounded-md border border-slate-800/90 bg-slate-950/60 hover:border-sky-500/50 text-left space-y-1.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-mono text-sm font-bold ${
                        item.isDigit ? 'text-sky-300' : 'text-amber-300'
                      }`}
                    >
                      {item.char.toUpperCase()}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                      {item.totalOccurrences}×
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        item.isDigit ? 'bg-sky-400' : 'bg-amber-400'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                    <span>{ (item.frequencyRatio * 100).toFixed(1) }% share</span>
                    <span className={covPct === 100 ? 'text-emerald-400 font-semibold' : ''}>
                      {item.walletsContainingCount}/{report.scopedCount} wlts
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          {report.highestCollisionSlots.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-400">
                Highest Positional Collisions (Most Wallets Sharing Same Char at Exact Index):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {report.highestCollisionSlots.slice(0, 6).map((slot) => {
                  const isSel =
                    selectedPositionalSlot?.pos === slot.position &&
                    selectedPositionalSlot?.char === slot.dominantChar
                  return (
                    <button
                      key={slot.position}
                      type="button"
                      onClick={() =>
                        onSelectPositionalSlot(
                          isSel ? null : { pos: slot.position, char: slot.dominantChar }
                        )
                      }
                      className={`px-2 py-0.5 rounded font-mono text-[11px] tabular-nums border cursor-pointer ${
                        isSel
                          ? 'bg-emerald-400 text-slate-950 border-emerald-300 font-bold'
                          : 'bg-slate-950 text-emerald-300 border-slate-700 hover:border-emerald-500/50'
                      }`}
                    >
                      pos[{slot.position}]={slot.dominantChar.toUpperCase()} ({slot.dominantCount}/{report.evmCount})
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      ) : report.evmCount === 0 ? (
        <p className="text-xs text-slate-400 py-4 text-center">
          No 40-nibble EVM hex addresses in current scope to render the 16×40 positional heatmap.
        </p>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400">
            <span>
              40 Hex Nibbles (pos 0 = first char after 0x · pos 39 = last char) across {report.evmCount} EVM wallets
            </span>
            <span>
              {hoveredCell
                ? `pos[${hoveredCell.pos}] = '${hoveredCell.char.toUpperCase()}' → ${hoveredCell.count}/${report.evmCount} wallets (${Math.round((hoveredCell.count / report.evmCount) * 100)}%)`
                : 'Hover or click any slot cell to inspect & filter'}
            </span>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[740px] space-y-1">
              <div className="grid grid-cols-[28px_repeat(40,minmax(0,1fr))] gap-0.5 text-[9px] font-mono text-slate-500 text-center">
                <div>Hex</div>
                {Array.from({ length: 40 }, (_, i) => (
                  <div key={i}>{i}</div>
                ))}
              </div>
              {HEX_ALPHABET.map((hexCh) => (
                <div
                  key={hexCh}
                  className="grid grid-cols-[28px_repeat(40,minmax(0,1fr))] gap-0.5 items-center"
                >
                  <div className="text-[10px] font-mono font-bold text-slate-300 uppercase">
                    {hexCh}
                  </div>
                  {report.positionalHeatmap.map((slot) => {
                    const count = slot.countsByChar[hexCh] ?? 0
                    const ratio = report.evmCount > 0 ? count / report.evmCount : 0
                    const isSel =
                      selectedPositionalSlot?.pos === slot.position &&
                      selectedPositionalSlot?.char === hexCh
                    const bgClass =
                      count === 0
                        ? 'bg-slate-950/60 text-transparent'
                        : ratio >= 0.75
                          ? 'bg-emerald-400 text-slate-950 font-bold'
                          : ratio >= 0.4
                            ? 'bg-sky-400/80 text-slate-950 font-semibold'
                            : ratio >= 0.2
                              ? 'bg-sky-500/40 text-sky-100'
                              : 'bg-slate-800 text-slate-300'
                    return (
                      <button
                        key={slot.position}
                        type="button"
                        onMouseEnter={() =>
                          setHoveredCell({ pos: slot.position, char: hexCh, count })
                        }
                        onMouseLeave={() => setHoveredCell(null)}
                        onClick={() =>
                          count > 0 &&
                          onSelectPositionalSlot(
                            isSel ? null : { pos: slot.position, char: hexCh }
                          )
                        }
                        className={`h-4 rounded-[2px] text-[9px] font-mono tabular-nums flex items-center justify-center cursor-pointer ${bgClass} ${
                          isSel ? 'ring-2 ring-amber-300 z-10' : ''
                        }`}
                      >
                        {count > 0 ? count : ''}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

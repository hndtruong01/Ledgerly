// components/vault/wallet-analytics-heatmap-card.tsx — Single-line hex randomness check flagging only positional cells exceeding 4 standard deviations
'use client'

import { useMemo } from 'react'
import { AlertTriangle, CheckCircle2, X } from 'lucide-react'
import { HEX_ALPHABET, type CohortAnalyticsReport } from '@/lib/wallet-analytics'

export interface WalletAnalyticsHeatmapCardProps {
  report: CohortAnalyticsReport
  selectedPositionalSlot: { pos: number; char: string } | null
  onSelectPositionalSlot: (slot: { pos: number; char: string } | null) => void
  onSelectSingleChar?: (char: string) => void
}

interface OutlierCell {
  pos: number
  char: string
  count: number
  zScore: number
}

export const WalletAnalyticsHeatmapCard = ({
  report,
  selectedPositionalSlot,
  onSelectPositionalSlot,
}: WalletAnalyticsHeatmapCardProps): React.ReactElement => {
  const outlierCells = useMemo<OutlierCell[]>(() => {
    const n = report.evmCount
    if (n < 2) return []
    const p = 1 / 16
    const mean = n * p
    const sd = Math.sqrt(n * p * (1 - p))
    if (sd <= 0) return []
    const flagged: OutlierCell[] = []
    for (const slot of report.positionalHeatmap) {
      for (const ch of HEX_ALPHABET) {
        const count = slot.countsByChar[ch] ?? 0
        const zScore = (count - mean) / sd
        if (zScore > 4) {
          flagged.push({
            pos: slot.position,
            char: ch,
            count,
            zScore,
          })
        }
      }
    }
    return flagged.sort((a, b) => b.zScore - a.zScore)
  }, [report.evmCount, report.positionalHeatmap])

  return (
    <div className="px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-between gap-2 text-xs">
      {outlierCells.length === 0 ? (
        <div className="inline-flex items-center gap-2 text-slate-300 font-mono">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Distribution looks random
            <span className="text-slate-500">
              {' '}· 0 cells &gt; 4σ across {report.evmCount} EVM wallet{report.evmCount === 1 ? '' : 's'}
            </span>
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 font-mono">
          <span className="inline-flex items-center gap-1.5 text-amber-300">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Distribution looks random except {outlierCells.length} cell{outlierCells.length === 1 ? '' : 's'} &gt; 4σ:
            </span>
          </span>
          {outlierCells.map((cell) => {
            const isSelected =
              selectedPositionalSlot?.pos === cell.pos &&
              selectedPositionalSlot.char === cell.char
            return (
              <button
                key={`${cell.pos}:${cell.char}`}
                type="button"
                onClick={() =>
                  onSelectPositionalSlot(
                    isSelected ? null : { pos: cell.pos, char: cell.char },
                  )
                }
                className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                  isSelected
                    ? 'bg-sky-400 text-slate-950 border-sky-300 font-bold'
                    : 'bg-amber-950/60 text-amber-200 border-amber-500/40 hover:border-amber-400'
                }`}
              >
                pos[{cell.pos}]=&apos;{cell.char.toUpperCase()}&apos; ({cell.count}/{report.evmCount}, +{cell.zScore.toFixed(1)}σ)
              </button>
            )
          })}
        </div>
      )}

      {selectedPositionalSlot && (
        <button
          type="button"
          onClick={() => onSelectPositionalSlot(null)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/40 bg-sky-950/60 text-sky-300 hover:text-white text-[11px] font-mono cursor-pointer"
        >
          <span>
            Slot pos[{selectedPositionalSlot.pos}]=&apos;{selectedPositionalSlot.char.toUpperCase()}&apos;
          </span>
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  )
}

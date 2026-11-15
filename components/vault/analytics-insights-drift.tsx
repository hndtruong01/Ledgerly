// components/vault/analytics-insights-drift.tsx — Rarity drift over time across timestamps and Vanity/Wordlist runs
'use client'

import React, { useState } from 'react'
import type { RarityDriftReport } from '@/lib/address-traits'

interface AnalyticsInsightsDriftProps {
  drift: RarityDriftReport
}

export const AnalyticsInsightsDrift = ({ drift }: AnalyticsInsightsDriftProps): React.ReactElement => {
  const [source, setSource] = useState<'timestamp' | 'run'>(
    drift.hasRunData && !drift.hasTimestampData ? 'run' : 'timestamp'
  )

  if (!drift.hasTimestampData && !drift.hasRunData) {
    return (
      <div className="py-6 text-center text-xs text-slate-400">
        No timestamped wallets or recorded Vanity/Wordlist runs available yet to plot rarity drift.
      </div>
    )
  }

  const windows = source === 'run' && drift.hasRunData ? drift.runWindows : drift.timelineWindows
  const maxMeanLog = Math.max(1, ...windows.map((w) => Math.log10(Math.max(2, w.meanProbabilityOneIn))))
  const { earlyVsRecent: evr } = drift
  const dirLabel = evr.driftDirection === 'rarer' ? 'Trending Rarer' : evr.driftDirection === 'commoner' ? 'Trending Commoner' : 'Steady'
  const dirColor = evr.driftDirection === 'rarer' ? 'text-emerald-300' : evr.driftDirection === 'commoner' ? 'text-amber-300' : 'text-slate-200'

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-slate-800 pb-3">
        <div>
          <div className="text-[11px] text-slate-400">Earlier vs Recent Mean Odds</div>
          <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-100">
            1 in {evr.earlyMeanOneIn.toLocaleString('en-US')} → 1 in {evr.recentMeanOneIn.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">{evr.earlyLabel} · {evr.recentLabel}</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Rarity Drift Direction</div>
          <div className={`mt-1 font-mono tabular-nums text-sm font-semibold ${dirColor}`}>
            {evr.rarityDeltaPct > 0 ? '+' : ''}{evr.rarityDeltaPct}% ({dirLabel})
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Peak-trait shift across halves</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Recent Cohort Novelty</div>
          <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-sky-300">
            {Math.round(evr.cohortNovelRateRecent * 100)}% new traits
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Signatures unseen in earlier half</div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-200">
            Chronological Windows ({source === 'run' ? 'By Vanity / Wordlist Run' : 'By Wallet Timestamp'})
          </span>
          <div className="flex items-center gap-1 p-0.5 bg-slate-950 border border-slate-800 rounded-md">
            <button
              type="button" onClick={() => setSource('timestamp')} disabled={!drift.hasTimestampData}
              className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${source === 'timestamp' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Timestamps ({drift.timelineWindows.length})
            </button>
            <button
              type="button" onClick={() => setSource('run')} disabled={!drift.hasRunData}
              className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${source === 'run' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Runs ({drift.runWindows.length})
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-800/70">
          {windows.map((win) => {
            const pct = Math.max(4, Math.min(100, Math.round((Math.log10(Math.max(2, win.meanProbabilityOneIn)) / maxMeanLog) * 100)))
            return (
              <div key={win.id} className="py-2 grid grid-cols-12 items-center gap-2 text-xs">
                <div className="col-span-4 sm:col-span-3 truncate">
                  <div className="font-mono text-slate-200 truncate">{win.label}</div>
                  <div className="text-[11px] text-slate-400 truncate">{win.sourceLabel}</div>
                </div>
                <div className="col-span-4 sm:col-span-5 flex items-center gap-2">
                  <div className="flex-1 h-2 bg-slate-950 rounded overflow-hidden"><div className="h-full bg-sky-400/80" style={{ width: `${pct}%` }} /></div>
                </div>
                <div className="col-span-4 text-right font-mono tabular-nums text-[11px] text-slate-300 whitespace-nowrap">
                  <span>1 in {win.meanProbabilityOneIn.toLocaleString('en-US')}</span>
                  <span className="text-slate-500"> · </span>
                  <span className="text-emerald-300">{Math.round(win.cohortNovelRate * 100)}% new</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {drift.categoryDrift.length > 0 && (
        <div className="pt-2 border-t border-slate-800 space-y-2">
          <div className="text-xs font-medium text-slate-200">Pattern Family Momentum</div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-1.5 pr-3 font-medium">Category</th>
                  <th className="py-1.5 px-3 font-medium text-right">Early</th>
                  <th className="py-1.5 px-3 font-medium text-right">Recent</th>
                  <th className="py-1.5 px-3 font-medium text-right">Shift</th>
                  <th className="py-1.5 pl-3 font-medium text-right">Momentum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {drift.categoryDrift.slice(0, 8).map((cat) => (
                  <tr key={cat.kind}>
                    <td className="py-1.5 pr-3 text-slate-200">
                      <div>{cat.title}</div>
                      <div className="text-[11px] text-slate-400">{cat.note}</div>
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-300">{cat.earlyHits}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-200">{cat.recentHits}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-300">{cat.deltaRatio.toFixed(2)}×</td>
                    <td className={`py-1.5 pl-3 text-right font-medium whitespace-nowrap ${cat.momentum === 'emerging' ? 'text-emerald-300' : cat.momentum === 'exhausted' ? 'text-rose-300' : 'text-slate-300'}`}>
                      {cat.momentum === 'emerging' ? 'Emerging' : cat.momentum === 'exhausted' ? 'Saturating' : 'Steady'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

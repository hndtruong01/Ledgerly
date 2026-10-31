// components/markets/market-macro-panel.tsx — Macro context panel showing 30/90/180d BTC daily return correlation with confirmed FRED series and explicit DXY availability report
'use client'

import { useEffect, useState } from 'react'
import { Globe, Info, RefreshCw } from 'lucide-react'
import type { MacroContextPayload, MacroWindowDays } from '@/lib/macro-data'

const WINDOWS: MacroWindowDays[] = [30, 90, 180]

const isMacroResponse = (
  val: unknown
): val is { ok: true; data: MacroContextPayload } =>
  typeof val === 'object' &&
  val !== null &&
  'ok' in val &&
  val.ok === true &&
  'data' in val &&
  typeof val.data === 'object' &&
  val.data !== null &&
  'series' in val.data &&
  Array.isArray(val.data.series)

export const MarketMacroPanel = (): React.ReactElement => {
  const [windowDays, setWindowDays] = useState<MacroWindowDays>(90)
  const [payload, setPayload] = useState<MacroContextPayload | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)

  const loadMacro = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/market/macro')
      const json: unknown = await res.json()
      if (isMacroResponse(json)) {
        setPayload(json.data)
      } else {
        setError('Macro endpoint returned an invalid payload.')
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch macro context.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadMacro()
  }, [])

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-slate-300 shrink-0" />
            <h2 className="text-sm font-bold text-slate-100">Macro Context (BTC Daily Returns vs Confirmed Macro Series)</h2>
          </div>
          <p className="text-[11px] font-semibold text-amber-300/90">
            Historical correlation, not predictive, and can break down without warning
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs font-mono">
            {WINDOWS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindowDays(w)}
                className={`px-2.5 py-1 rounded cursor-pointer ${
                  windowDays === w ? 'bg-slate-800 text-slate-100 font-bold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {w}d
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadMacro()}
            disabled={loading}
            title="Refresh Macro Series"
            className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-2.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-300">
          {error}
        </div>
      )}

      {payload && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {payload.series.map((s) => {
              const corrVal = s.correlations[windowDays]
              const desc = s.descriptions[windowDays]
              return (
                <div
                  key={s.seriesId}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-1.5 flex flex-col justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-200 font-mono">{s.seriesId}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                        {s.available
                          ? s.latestValue !== null
                            ? `Latest: ${s.latestValue}% (${s.latestDate})`
                            : 'Confirmed Free Source'
                          : 'No Free Public API'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">{s.seriesTitle}</div>
                  </div>

                  {s.available && corrVal !== null ? (
                    <div className="pt-1 space-y-1 border-t border-slate-800/70">
                      <div className="text-base font-mono font-bold text-slate-100">
                        {corrVal >= 0 ? `+${corrVal.toFixed(2)}` : corrVal.toFixed(2)}
                      </div>
                      <p className="text-[11px] font-mono text-slate-300">{desc}</p>
                    </div>
                  ) : (
                    <div className="pt-1 space-y-1 border-t border-slate-800/70">
                      <p className="text-[11px] font-mono text-slate-300">{desc}</p>
                      {s.unavailableReason && (
                        <p className="text-[10px] text-slate-400 leading-relaxed">{s.unavailableReason}</p>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="flex items-start gap-2 text-[11px] text-slate-400 bg-slate-950/50 border border-slate-800/70 rounded-lg p-2.5">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>{payload.apiTermsNote}</span>
          </div>
        </div>
      )}
    </div>
  )
}

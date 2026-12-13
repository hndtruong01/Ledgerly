// components/markets/market-confluence-panel.tsx — Descriptive indicator cards (StochRSI, 90d ATR Volatility, Volume Trend), 1h/4h/1d Confluence Table, and Historical Candle Lookback Log
'use client'

import { useMemo } from 'react'
import { Clock, History, Layers, Trash2 } from 'lucide-react'
import {
  AtrVolatilityGauge,
  ConfluenceStateVisual,
  RsiZeroToHundredGauge,
  VolumeTrendGauge,
} from '@/components/markets/market-confluence-visuals'
import { calculateStochRSI, computeAtrVolatilityLevel, computeVolumeTrendState, type KlineCandle } from '@/lib/indicators'
import { formatCompactVolume, formatUsdPrice } from '@/lib/market-client'
import { buildHistoricalCandleLookback, buildMultiTimeframeConfluence, type HistoricalCandleLookback } from '@/lib/market-confluence'

interface MarketConfluencePanelProps {
  symbol: string
  activeInterval: string
  candlesActive: KlineCandle[]
  candles1h: KlineCandle[]
  candles4h: KlineCandle[]
  candles1d: KlineCandle[]
  selectedCandleTimes: number[]
  onSelectCandleTime: (unixSec: number) => void
  onClearHistoricalLog: () => void
}

export const MarketConfluencePanel = ({
  symbol, activeInterval, candlesActive, candles1h, candles4h, candles1d,
  selectedCandleTimes, onSelectCandleTime, onClearHistoricalLog,
}: MarketConfluencePanelProps): React.ReactElement => {
  const lastIdx = Math.max(0, candlesActive.length - 1)

  const stochLatest = useMemo(() => {
    const arr = calculateStochRSI(candlesActive.map((c) => c.close), 14, 14, 3, 3)
    return arr[lastIdx] ?? { k: null, d: null }
  }, [candlesActive, lastIdx])

  const atrSummary = useMemo(() => computeAtrVolatilityLevel(candlesActive, lastIdx, candles1d, 14), [candlesActive, lastIdx, candles1d])
  const volSummary = useMemo(() => computeVolumeTrendState(candlesActive, lastIdx, 20), [candlesActive, lastIdx])
  const confluenceRows = useMemo(() => buildMultiTimeframeConfluence(candles1h, candles4h, candles1d), [candles1h, candles4h, candles1d])

  const historicalEntries = useMemo(() => {
    const out: HistoricalCandleLookback[] = []
    for (const ts of selectedCandleTimes) {
      const idx = candlesActive.findIndex((c) => c.time === ts)
      if (idx >= 0) {
        const entry = buildHistoricalCandleLookback(candlesActive, idx, candles1d)
        if (entry) out.push(entry)
      }
    }
    if (out.length === 0 && candlesActive.length > 5) {
      const sample = buildHistoricalCandleLookback(candlesActive, Math.max(0, candlesActive.length - 6), candles1d)
      if (sample) out.push(sample)
    }
    return out
  }, [selectedCandleTimes, candlesActive, candles1d])

  const activeLookback = historicalEntries[0] ?? null
  const stochZoneText = stochLatest.k === null ? 'Insufficient kline bars' : stochLatest.k >= 80 ? 'State: upper zone (>= 80)' : stochLatest.k <= 20 ? 'State: lower zone (<= 20)' : 'State: neutral zone (20–80)'

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1.5">
          <div className="text-[11px] font-sans font-semibold text-slate-400">Stochastic RSI (14, 14, 3, 3) · {activeInterval}</div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-slate-100">
            <span>%K: {stochLatest.k !== null ? stochLatest.k.toFixed(1) : '—'} · %D: {stochLatest.d !== null ? stochLatest.d.toFixed(1) : '—'}</span>
            <RsiZeroToHundredGauge value={stochLatest.k} />
          </div>
          <p className="text-[11px] text-slate-400 font-sans">{stochZoneText}</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1.5">
          <div className="text-[11px] font-sans font-semibold text-slate-400">ATR(14) Volatility Level (vs 90d History)</div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-slate-100">
            <span>Level: {atrSummary ? atrSummary.level : '—'}</span>
            {atrSummary && <AtrVolatilityGauge currentAtrPct={atrSummary.currentAtrPct} avgAtrPct90d={atrSummary.avgAtrPct90d} />}
          </div>
          <p className="text-[11px] text-slate-400 font-sans">
            {atrSummary ? `Current ATR/Price: ${atrSummary.currentAtrPct.toFixed(2)}% vs 90d avg ${atrSummary.avgAtrPct90d.toFixed(2)}% (${atrSummary.ratioTo90d.toFixed(2)}x)` : 'Insufficient kline history'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1.5">
          <div className="text-[11px] font-sans font-semibold text-slate-400">Volume Trend (vs 20-Period Average) · {activeInterval}</div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-slate-100">
            <span>{volSummary ? `${volSummary.relation.toUpperCase()} 20-SMA (${volSummary.ratioToAvg.toFixed(2)}x)` : '—'}</span>
            {volSummary && <VolumeTrendGauge ratioToAvg={volSummary.ratioToAvg} />}
          </div>
          <p className="text-[11px] text-slate-400 font-sans">
            {volSummary ? `Current: ${formatCompactVolume(volSummary.currentVolume)} vs 20-period avg ${formatCompactVolume(volSummary.avgVolume20)}` : 'Insufficient kline history'}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-slate-400 shrink-0" />
            <h3 className="text-xs font-semibold text-slate-200">Confluence Summary ({symbol}/USDT — Simultaneous 1h, 4h, 1d Factual States)</h3>
          </div>
          <span className="text-[10px] font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
            Descriptive only · No combined score or verdict
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/70 font-sans">
                <th className="py-2 px-2.5">Indicator</th>
                <th className="py-2 px-2.5">1h State</th>
                <th className="py-2 px-2.5">4h State</th>
                <th className="py-2 px-2.5">1d State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-200">
              {confluenceRows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-900/40">
                  <td className="py-2 px-2.5 font-semibold text-slate-300 whitespace-nowrap">{row.indicator}</td>
                  <td className="py-2 px-2.5 text-slate-200">
                    <ConfluenceStateVisual indicatorId={row.id} stateLabel={row.state1h} />
                  </td>
                  <td className="py-2 px-2.5 text-slate-200">
                    <ConfluenceStateVisual indicatorId={row.id} stateLabel={row.state4h} />
                  </td>
                  <td className="py-2 px-2.5 text-slate-200">
                    <ConfluenceStateVisual indicatorId={row.id} stateLabel={row.state1d} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-400 shrink-0" />
            <h3 className="text-xs font-semibold text-slate-200">Historical Indicator State Log ({activeInterval} Cached Klines Lookback)</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select historical candle timestamp"
              value={activeLookback?.time ?? ''}
              onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0) onSelectCandleTime(v) }}
              className="px-2 py-1 text-base sm:text-[11px] font-mono bg-slate-950 border border-slate-800 rounded text-slate-200"
            >
              {candlesActive.slice(-60).reverse().map((c) => (
                <option key={c.time} value={c.time}>{new Date(c.time * 1000).toLocaleString()} — Close {formatUsdPrice(c.close)}</option>
              ))}
            </select>
            {selectedCandleTimes.length > 0 && (
              <button type="button" onClick={onClearHistoricalLog} className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer">
                <Trash2 className="w-3 h-3" />
                <span>Clear Log ({selectedCandleTimes.length})</span>
              </button>
            )}
          </div>
        </div>

        <p className="text-[11px] text-slate-400">
          Click any candle on the chart above or pick a timestamp to inspect each indicator&apos;s exact historical state at that moment (computed read-only from cached klines; no live tracking, alerts, or P&amp;L).
        </p>

        {selectedCandleTimes.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
            <span className="text-slate-400 inline-flex items-center gap-1"><Clock className="w-3 h-3" /> Clicked timestamps:</span>
            {selectedCandleTimes.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onSelectCandleTime(t)}
                className={`px-2 py-0.5 rounded border cursor-pointer ${activeLookback?.time === t ? 'bg-slate-800 border-slate-600 text-slate-100 font-semibold' : 'bg-slate-950 border-slate-800 text-slate-400'}`}
              >
                {new Date(t * 1000).toLocaleTimeString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </button>
            ))}
          </div>
        )}

        {activeLookback && (
          <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono border-b border-slate-800/80 pb-2 text-slate-300">
              <span>Timestamp: <strong>{activeLookback.isoTime}</strong> (Candle #{activeLookback.index + 1}/{candlesActive.length})</span>
              <span>Close: <strong>{formatUsdPrice(activeLookback.close)}</strong> · Vol: <strong>{formatCompactVolume(activeLookback.volume)}</strong></span>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 auto-rows-fr gap-2 text-xs font-mono">
              {activeLookback.states.map((st) => (
                <div
                  key={st.id}
                  className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center sm:justify-between min-h-[48px] h-full bg-slate-900/50 border border-slate-800/70 rounded px-3 py-2"
                >
                  <span className="text-slate-400 font-sans font-medium shrink-0">{st.indicator}</span>
                  <div className="text-slate-200 sm:text-right flex flex-wrap items-center sm:justify-end gap-1.5">
                    <ConfluenceStateVisual indicatorId={st.id} stateLabel={st.stateLabel} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

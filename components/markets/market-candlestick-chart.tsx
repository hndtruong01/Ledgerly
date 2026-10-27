// components/markets/market-candlestick-chart.tsx — Candlestick + Volume SVG chart with crosshair, zoom/pan, MA/EMA/Bollinger overlays, and RSI/MACD panels
'use client'

import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { calculateBollingerBands, calculateEMA, calculateMACD, calculateRSI, calculateSMA, type KlineCandle } from '@/lib/indicators'
import { formatCompactVolume, formatUsdPrice } from '@/lib/market-client'

interface MarketCandlestickChartProps {
  candles: KlineCandle[]
  symbol: string
}

export const MarketCandlestickChart = ({ candles }: MarketCandlestickChartProps): React.ReactElement => {
  const [showMA, setShowMA] = useState<boolean>(true), [showEMA, setShowEMA] = useState<boolean>(true), [showBB, setShowBB] = useState<boolean>(false)
  const [showRSI, setShowRSI] = useState<boolean>(true), [showMACD, setShowMACD] = useState<boolean>(true)
  const [visibleCount, setVisibleCount] = useState<number>(48), [panOffset, setPanOffset] = useState<number>(0), [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const closes = useMemo(() => candles.map((c) => c.close), [candles])
  const sma20 = useMemo(() => calculateSMA(closes, 20), [closes])
  const ema25 = useMemo(() => calculateEMA(closes, 25), [closes])
  const bb20 = useMemo(() => calculateBollingerBands(closes, 20, 2), [closes])
  const rsi14 = useMemo(() => calculateRSI(closes, 14), [closes])
  const macdData = useMemo(() => calculateMACD(closes, 12, 26, 9), [closes])

  const total = candles.length, count = Math.max(16, Math.min(total, visibleCount)), maxOffset = Math.max(0, total - count)
  const safeOffset = Math.min(maxOffset, Math.max(0, panOffset)), startIdx = Math.max(0, total - count - safeOffset)
  const slice = candles.slice(startIdx, Math.min(total, startIdx + count))

  const { minPrice, maxPrice, maxVol } = useMemo(() => {
    if (slice.length === 0) return { minPrice: 0, maxPrice: 100, maxVol: 1 }
    let minP = Infinity, maxP = -Infinity, mVol = 1
    for (let i = 0; i < slice.length; i++) {
      const c = slice[i], b = bb20[startIdx + i]
      if (c.low < minP) minP = c.low
      if (c.high > maxP) maxP = c.high
      if (c.volume > mVol) mVol = c.volume
      if (showBB && b?.lower && b.lower < minP) minP = b.lower
      if (showBB && b?.upper && b.upper > maxP) maxP = b.upper
    }
    const pad = (maxP - minP) * 0.06 || 1
    return { minPrice: minP - pad, maxPrice: maxP + pad, maxVol: mVol }
  }, [slice, startIdx, showBB, bb20])

  const W = 760, H = 260, VOL_H = 52
  const priceToY = (p: number): number => 12 + ((maxPrice - p) / (maxPrice - minPrice || 1)) * (H - VOL_H - 24)
  const colW = slice.length > 0 ? W / slice.length : 12, bodyW = Math.max(3, Math.min(12, colW * 0.64))

  const buildLinePoints = (arr: Array<number | null>): string =>
    slice.map((_, i) => {
      const v = arr[startIdx + i]
      return v !== null && v !== undefined ? `${((i + 0.5) * colW).toFixed(1)},${priceToY(v).toFixed(1)}` : ''
    }).filter(Boolean).join(' ')

  const activeIdx = hoverIdx !== null && slice[hoverIdx] ? hoverIdx : slice.length - 1
  const activeCandle = slice[activeIdx], activeGlobalIdx = startIdx + activeIdx

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button type="button" onClick={() => setShowMA((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showMA ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>MA(20)</button>
          <button type="button" onClick={() => setShowEMA((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showEMA ? 'bg-sky-500/20 border-sky-500/50 text-sky-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>EMA(25)</button>
          <button type="button" onClick={() => setShowBB((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showBB ? 'bg-violet-500/20 border-violet-500/50 text-violet-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>Bollinger</button>
          <button type="button" onClick={() => setShowRSI((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showRSI ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>RSI(14)</button>
          <button type="button" onClick={() => setShowMACD((v) => !v)} className={`px-2 py-1 rounded border cursor-pointer font-mono ${showMACD ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300' : 'bg-slate-950 border-slate-800 text-slate-400'}`}>MACD</button>
        </div>

        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setPanOffset((p) => Math.min(maxOffset, p + 8))} title="Pan Left" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => setPanOffset((p) => Math.max(0, p - 8))} title="Pan Right" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => setVisibleCount((c) => Math.max(20, c - 12))} title="Zoom In" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomIn className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => setVisibleCount((c) => Math.min(80, c + 12))} title="Zoom Out" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomOut className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => { setVisibleCount(48); setPanOffset(0) }} title="Reset View" className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      {activeCandle && (
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono bg-slate-950/90 px-3 py-1.5 rounded-lg border border-slate-800/80">
          <span className="text-slate-400">{new Date(activeCandle.time * 1000).toLocaleString()}</span>
          <span>O: <strong className="text-slate-200">{formatUsdPrice(activeCandle.open)}</strong></span>
          <span>H: <strong className="text-emerald-400">{formatUsdPrice(activeCandle.high)}</strong></span>
          <span>L: <strong className="text-rose-400">{formatUsdPrice(activeCandle.low)}</strong></span>
          <span>C: <strong className="text-sky-300">{formatUsdPrice(activeCandle.close)}</strong></span>
          <span>Vol: <strong className="text-slate-300">{formatCompactVolume(activeCandle.volume)}</strong></span>
          {showMA && sma20[activeGlobalIdx] && <span className="text-amber-300">MA20: {formatUsdPrice(sma20[activeGlobalIdx]!)}</span>}
          {showEMA && ema25[activeGlobalIdx] && <span className="text-sky-300">EMA25: {formatUsdPrice(ema25[activeGlobalIdx]!)}</span>}
        </div>
      )}

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-60 sm:h-64 bg-slate-950/60 rounded-lg border border-slate-800/70 select-none" onMouseLeave={() => setHoverIdx(null)}>
          {[0.2, 0.5, 0.8].map((ratio, idx) => {
            const p = maxPrice - ratio * (maxPrice - minPrice), y = priceToY(p)
            return (
              <g key={idx}>
                <line x1={0} y1={y} x2={W} y2={y} stroke="#1e293b" strokeDasharray="3 3" />
                <text x={W - 6} y={y - 4} textAnchor="end" fill="#64748b" fontSize="9" fontFamily="monospace">{formatUsdPrice(p)}</text>
              </g>
            )
          })}
          {showBB && (
            <>
              <polyline fill="none" stroke="#8b5cf6" strokeWidth="1.2" strokeDasharray="3 2" points={buildLinePoints(bb20.map((b) => b.upper))} />
              <polyline fill="none" stroke="#8b5cf6" strokeWidth="1.2" strokeDasharray="3 2" points={buildLinePoints(bb20.map((b) => b.lower))} />
            </>
          )}
          {showMA && <polyline fill="none" stroke="#f59e0b" strokeWidth="1.5" points={buildLinePoints(sma20)} />}
          {showEMA && <polyline fill="none" stroke="#38bdf8" strokeWidth="1.5" points={buildLinePoints(ema25)} />}

          {slice.map((c, i) => {
            const xCenter = (i + 0.5) * colW, color = c.close >= c.open ? '#10b981' : '#f43f5e'
            const yHigh = priceToY(c.high), yLow = priceToY(c.low), yOpen = priceToY(c.open), yClose = priceToY(c.close)
            const bodyTop = Math.min(yOpen, yClose), bodyHeight = Math.max(2, Math.abs(yClose - yOpen)), volBarH = (c.volume / maxVol) * (VOL_H - 8)
            return (
              <g key={c.time} onMouseEnter={() => setHoverIdx(i)} className="cursor-crosshair">
                {hoverIdx === i && <line x1={xCenter} y1={0} x2={xCenter} y2={H} stroke="#475569" strokeDasharray="2 2" />}
                <line x1={xCenter} y1={yHigh} x2={xCenter} y2={yLow} stroke={color} strokeWidth="1.2" />
                <rect x={xCenter - bodyW / 2} y={bodyTop} width={bodyW} height={bodyHeight} fill={color} rx="0.5" />
                <rect x={xCenter - bodyW / 2} y={H - volBarH} width={bodyW} height={volBarH} fill={color} opacity="0.28" />
              </g>
            )
          })}
        </svg>
      </div>

      {showRSI && (
        <div className="bg-slate-950/60 rounded-lg border border-slate-800/70 p-2">
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
            <span>RSI (14) — Oversold 30 / Overbought 70</span>
            <span className="text-emerald-400 font-bold">{rsi14[activeGlobalIdx] != null ? rsi14[activeGlobalIdx]!.toFixed(1) : '—'}</span>
          </div>
          <svg viewBox={`0 0 ${W} 56`} className="w-full h-14">
            <line x1={0} y1={16} x2={W} y2={16} stroke="#f43f5e" strokeOpacity="0.4" strokeDasharray="2 2" />
            <line x1={0} y1={40} x2={W} y2={40} stroke="#10b981" strokeOpacity="0.4" strokeDasharray="2 2" />
            <polyline fill="none" stroke="#10b981" strokeWidth="1.5" points={slice.map((_, i) => { const v = rsi14[startIdx + i]; return v != null ? `${((i + 0.5) * colW).toFixed(1)},${(52 - (v / 100) * 48).toFixed(1)}` : '' }).filter(Boolean).join(' ')} />
          </svg>
        </div>
      )}

      {showMACD && (
        <div className="bg-slate-950/60 rounded-lg border border-slate-800/70 p-2">
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
            <span>MACD (12, 26, 9)</span>
            <span className="text-cyan-400">MACD: {macdData[activeGlobalIdx]?.macd?.toFixed(2) ?? '—'} | Sig: {macdData[activeGlobalIdx]?.signal?.toFixed(2) ?? '—'}</span>
          </div>
          <svg viewBox={`0 0 ${W} 56`} className="w-full h-14">
            <line x1={0} y1={28} x2={W} y2={28} stroke="#334155" />
            {slice.map((_, i) => {
              const pt = macdData[startIdx + i]; if (!pt || pt.histogram === null) return null
              const x = (i + 0.5) * colW, h = Math.min(24, Math.abs(pt.histogram) * 2.5)
              return <rect key={i} x={x - bodyW / 2} y={pt.histogram >= 0 ? 28 - h : 28} width={bodyW} height={Math.max(1.5, h)} fill={pt.histogram >= 0 ? '#10b981' : '#f43f5e'} opacity="0.7" />
            })}
          </svg>
        </div>
      )}

      <p className="text-[10px] text-slate-500 font-mono">Chart engine: Custom precision SVG + Recharts (v3.8.0, MIT License).</p>
    </div>
  )
}

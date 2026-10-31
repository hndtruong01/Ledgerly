// lib/macro-data.ts — Server-side FRED macro series fetcher (FEDFUNDS & DFF) and 30/90/180-day BTC daily return correlation calculator

import { calculatePearsonCorrelation } from '@/lib/indicators'

export type MacroWindowDays = 30 | 90 | 180

export interface MacroSeriesCorrelation {
  seriesId: string
  seriesTitle: string
  sourceName: string
  available: boolean
  unavailableReason?: string
  latestValue: number | null
  latestDate: string | null
  correlations: Record<MacroWindowDays, number | null>
  descriptions: Record<MacroWindowDays, string>
}

export interface MacroContextPayload {
  updatedAt: string
  disclaimer: string
  apiTermsNote: string
  series: MacroSeriesCorrelation[]
}

let macroCache: { expiresAt: number; data: MacroContextPayload } | null = null

const classifyMagnitude = (r: number): string => {
  const abs = Math.abs(r), dir = r > 0.02 ? 'positive' : r < -0.02 ? 'negative' : 'near-zero'
  if (dir === 'near-zero') return 'near-zero'
  if (abs < 0.2) return `negligible ${dir}`
  if (abs < 0.4) return `weak ${dir}`
  return abs < 0.7 ? `moderate ${dir}` : `strong ${dir}`
}

const parseFredCsv = (csvText: string): Map<string, number> => {
  const map = new Map<string, number>()
  const lines = csvText.trim().split(/\r?\n/)
  for (let i = 1; i < lines.length; i++) {
    const [dRaw, vRaw] = lines[i].split(',')
    if (!dRaw || !vRaw) continue
    const dateStr = dRaw.trim(), val = parseFloat(vRaw.trim())
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr) && Number.isFinite(val)) map.set(dateStr, val)
  }
  return map
}

const fetchFredSeriesMap = async (seriesId: string): Promise<Map<string, number>> => {
  const apiKey = process.env.FRED_API_KEY?.trim()
  if (apiKey) {
    try {
      const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(seriesId)}&api_key=${encodeURIComponent(apiKey)}&file_type=json&sort_order=desc&limit=400`
      const res = await fetch(url, { signal: AbortSignal.timeout(7000) })
      if (res.ok) {
        const json: unknown = await res.json()
        if (typeof json === 'object' && json !== null && 'observations' in json && Array.isArray(json.observations)) {
          const map = new Map<string, number>()
          for (const obs of json.observations) {
            if (typeof obs === 'object' && obs !== null && 'date' in obs && 'value' in obs) {
              const d = String(obs.date), v = parseFloat(String(obs.value))
              if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(v)) map.set(d, v)
            }
          }
          if (map.size > 0) return map
        }
      }
    } catch {}
  }
  const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`, {
    signal: AbortSignal.timeout(7000),
  })
  if (!res.ok) throw new Error(`FRED CSV HTTP ${res.status}`)
  return parseFredCsv(await res.text())
}

const fetchBtcDailyCloses = async (): Promise<Array<{ date: string; close: number }>> => {
  try {
    const res = await fetch('https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=210', {
      signal: AbortSignal.timeout(7000),
    })
    if (res.ok) {
      const raw: unknown = await res.json()
      if (Array.isArray(raw)) {
        const out: Array<{ date: string; close: number }> = []
        for (const r of raw) {
          if (Array.isArray(r) && r.length >= 5) {
            const ts = Number(r[0]), close = parseFloat(String(r[4]))
            if (Number.isFinite(ts) && Number.isFinite(close)) {
              out.push({ date: new Date(ts).toISOString().slice(0, 10), close })
            }
          }
        }
        if (out.length >= 185) return out
      }
    }
  } catch {}
  return []
}

const buildAlignedSeriesCorrelation = (
  seriesId: string, seriesTitle: string, sourceName: string,
  btcDays: Array<{ date: string; close: number }>, macroMap: Map<string, number>
): MacroSeriesCorrelation => {
  const sortedDates = Array.from(macroMap.keys()).sort()
  if (sortedDates.length === 0 || btcDays.length < 35) {
    return {
      seriesId, seriesTitle, sourceName, available: false,
      unavailableReason: `Live observations for ${seriesId} or BTC daily klines could not be retrieved.`,
      latestValue: null, latestDate: null,
      correlations: { 30: null, 90: null, 180: null },
      descriptions: {
        30: `BTC vs ${seriesId} 30-day correlation: unavailable`,
        90: `BTC vs ${seriesId} 90-day correlation: unavailable`,
        180: `BTC vs ${seriesId} 180-day correlation: unavailable`,
      },
    }
  }

  const latestDate = sortedDates[sortedDates.length - 1]
  const latestValue = macroMap.get(latestDate) ?? null
  let lastKnown = macroMap.get(sortedDates[0]) ?? 0, prevMacro = lastKnown
  const aligned: Array<{ btcReturn: number; macroLevel: number; macroDelta: number }> = []

  for (let i = 1; i < btcDays.length; i++) {
    const d = btcDays[i].date
    const exact = macroMap.get(d) ?? macroMap.get(`${d.slice(0, 7)}-01`)
    if (exact !== undefined) lastKnown = exact
    const prevClose = btcDays[i - 1].close, curClose = btcDays[i].close
    const btcRet = prevClose > 0 ? (curClose - prevClose) / prevClose : 0
    aligned.push({ btcReturn: btcRet, macroLevel: lastKnown, macroDelta: lastKnown - prevMacro })
    prevMacro = lastKnown
  }

  const windows: MacroWindowDays[] = [30, 90, 180]
  const correlations: Record<MacroWindowDays, number | null> = { 30: null, 90: null, 180: null }
  const descriptions: Record<MacroWindowDays, string> = { 30: '', 90: '', 180: '' }

  for (const w of windows) {
    const slice = aligned.slice(-w)
    const btcRets = slice.map((x) => x.btcReturn)
    const deltas = slice.map((x) => x.macroDelta)
    const macroVec = deltas.some((v) => v !== deltas[0]) ? deltas : slice.map((x) => x.macroLevel)
    const r = Number(calculatePearsonCorrelation(btcRets, macroVec).toFixed(2))
    correlations[w] = r
    descriptions[w] = `BTC vs ${seriesId} ${w}-day correlation: ${r.toFixed(2)} (${classifyMagnitude(r)})`
  }

  return { seriesId, seriesTitle, sourceName, available: true, latestValue, latestDate, correlations, descriptions }
}

export const getMacroContextData = async (): Promise<MacroContextPayload> => {
  if (macroCache && macroCache.expiresAt > Date.now()) return macroCache.data
  const [btcDays, dffMap, fedfundsMap] = await Promise.all([
    fetchBtcDailyCloses(),
    fetchFredSeriesMap('DFF').catch(() => new Map<string, number>()),
    fetchFredSeriesMap('FEDFUNDS').catch(() => new Map<string, number>()),
  ])

  const fedfundsSeries = buildAlignedSeriesCorrelation(
    'FEDFUNDS', 'Federal Funds Effective Rate (Monthly)',
    'Federal Reserve Bank of St. Louis (FRED series FEDFUNDS)', btcDays, fedfundsMap
  )
  const dffSeries = buildAlignedSeriesCorrelation(
    'DFF', 'Federal Funds Effective Rate (Daily H.15)',
    'Federal Reserve Bank of St. Louis (FRED series DFF)', btcDays, dffMap
  )
  const dxySeries: MacroSeriesCorrelation = {
    seriesId: 'DXY',
    seriesTitle: 'US Dollar Index (ICE DXY Daily Close)',
    sourceName: 'Intercontinental Exchange (ICE) — No Free Unauthenticated Public API',
    available: false,
    unavailableReason:
      'ICE DXY is a proprietary index with no free, unauthenticated public API (not hosted on FRED; third-party providers require paid or rate-limited API keys). Omitted rather than approximated or scraped.',
    latestValue: null, latestDate: null,
    correlations: { 30: null, 90: null, 180: null },
    descriptions: {
      30: 'BTC vs DXY 30-day correlation: unavailable (no free unauthenticated DXY source; not approximated)',
      90: 'BTC vs DXY 90-day correlation: unavailable (no free unauthenticated DXY source; not approximated)',
      180: 'BTC vs DXY 180-day correlation: unavailable (no free unauthenticated DXY source; not approximated)',
    },
  }

  const payload: MacroContextPayload = {
    updatedAt: new Date().toISOString(),
    disclaimer: 'historical correlation, not predictive, and can break down without warning',
    apiTermsNote:
      'FRED API (Federal Reserve Bank of St. Louis): free public domain H.15 data; REST JSON API allows 120 requests/min with a free API key, and fredgraph.csv provides direct unauthenticated access. ICE DXY has no free unauthenticated public API.',
    series: [fedfundsSeries, dffSeries, dxySeries],
  }
  macroCache = { expiresAt: Date.now() + 15 * 60_000, data: payload }
  return payload
}

// lib/address-traits/drift.ts — Rarity drift over time across wallet timestamps and Vanity/Wordlist run history
import { detect } from './detect'
import { buildCategoryDriftItems } from './drift-categories'
import type {
  CohortWalletRecord,
  DriftRunRecord,
  DriftWindowSummary,
  RarityDriftReport,
  TraitHit,
} from './types'

interface EvaluatedTimedWallet {
  wallet: CohortWalletRecord
  tsMs: number
  hits: TraitHit[]
  peakOneIn: number
}

const computeMedian = (nums: number[]): number => {
  if (nums.length === 0) return 1
  const sorted = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

const summarizeWindow = (
  id: string,
  label: string,
  kind: 'timestamp' | 'run',
  timestamp: string,
  sourceLabel: string,
  items: EvaluatedTimedWallet[],
  seenSignatures: Set<string>,
  runId?: string
): DriftWindowSummary => {
  let sumPeak = 0, maxPeak = 1, totalHits = 0, novelHits = 0
  let topTraitLabel: string | null = null
  const peaks: number[] = []
  const newKeys: string[] = []

  for (const item of items) {
    sumPeak += item.peakOneIn
    peaks.push(item.peakOneIn)
    if (item.peakOneIn >= maxPeak) {
      maxPeak = item.peakOneIn
      const topHit = [...item.hits].sort((a, b) => b.probabilityOneIn - a.probabilityOneIn)[0]
      if (topHit) topTraitLabel = topHit.label
    }
    for (const h of item.hits) {
      totalHits += 1
      if (!seenSignatures.has(h.signatureKey)) {
        novelHits += 1
        newKeys.push(h.signatureKey)
      }
    }
  }
  for (const k of newKeys) seenSignatures.add(k)

  return {
    id, label, kind, timestamp, sampleCount: items.length, sourceLabel,
    meanProbabilityOneIn: items.length > 0 ? Math.round(sumPeak / items.length) : 1,
    medianProbabilityOneIn: computeMedian(peaks),
    maxProbabilityOneIn: maxPeak,
    cohortNovelRate: totalHits > 0 ? novelHits / totalHits : 0,
    topTraitLabel,
    ...(runId ? { runId } : {}),
  }
}

export const computeRarityDrift = (params: {
  wallets: readonly CohortWalletRecord[]
  runs?: readonly DriftRunRecord[]
}): RarityDriftReport => {
  const timed: EvaluatedTimedWallet[] = []
  for (const w of params.wallets) {
    const ts = w.createdAt ? Date.parse(w.createdAt) : NaN
    if (!Number.isFinite(ts)) continue
    const hits = detect(w.address, { chainFamily: w.chainFamily, includeComposition: true })
    const peakOneIn = hits.reduce((acc, h) => Math.max(acc, h.probabilityOneIn), 1)
    timed.push({ wallet: w, tsMs: ts, hits, peakOneIn })
  }
  timed.sort((a, b) => a.tsMs - b.tsMs)

  const runs = [...(params.runs ?? [])]
    .filter((r) => Number.isFinite(Date.parse(r.timestamp)))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))

  if (timed.length === 0 && runs.length === 0) {
    return {
      timelineWindows: [], runWindows: [], hasTimestampData: false, hasRunData: false, categoryDrift: [],
      earlyVsRecent: {
        earlyLabel: 'Earlier baseline', recentLabel: 'Recent window', earlyCount: 0, recentCount: 0,
        earlyMeanOneIn: 1, recentMeanOneIn: 1, rarityDeltaPct: 0, driftDirection: 'flat', cohortNovelRateRecent: 0,
      },
    }
  }

  const timelineWindows: DriftWindowSummary[] = []
  if (timed.length > 0) {
    const windowCount = Math.min(8, Math.max(1, Math.ceil(timed.length / Math.max(1, Math.ceil(timed.length / 8)))))
    const seen = new Set<string>()
    for (let i = 0; i < windowCount; i += 1) {
      const start = Math.floor((i * timed.length) / windowCount), end = Math.floor(((i + 1) * timed.length) / windowCount)
      const slice = timed.slice(start, end)
      if (slice.length === 0) continue
      const sDate = new Date(slice[0].tsMs).toISOString().slice(5, 10)
      const eDate = new Date(slice[slice.length - 1].tsMs).toISOString().slice(5, 10)
      timelineWindows.push(summarizeWindow(
        `win-${i}`, sDate === eDate ? sDate : `${sDate}–${eDate}`, 'timestamp',
        new Date(slice[slice.length - 1].tsMs).toISOString(), `${slice.length} wallets`, slice, seen
      ))
    }
  }

  const runWindows: DriftWindowSummary[] = []
  const seenRunSigs = new Set<string>()
  for (const run of runs.slice(-16)) {
    const rStart = Date.parse(run.timestamp), rEnd = rStart + Math.max(300_000, (run.durationMs ?? 0) + 120_000)
    const matched = timed.filter((item) => item.wallet.label.toLowerCase().includes(run.id.toLowerCase()) || (item.tsMs >= rStart - 15_000 && item.tsMs <= rEnd))
    const summary = summarizeWindow(
      `run-${run.id}`, `${new Date(rStart).toISOString().slice(5, 10)} · ${run.patternSummary.slice(0, 26)}`,
      'run', run.timestamp, `${run.source === 'wordlist' ? 'Wordlist' : 'Vanity'} (${run.matchCount} hits)`,
      matched, seenRunSigs, run.id
    )
    runWindows.push({ ...summary, sampleCount: matched.length > 0 ? matched.length : run.savedCount ?? run.matchCount })
  }

  const splitIdx = Math.floor(timed.length / 2)
  const earlySlice = timed.slice(0, Math.max(1, splitIdx)), recentSlice = timed.slice(splitIdx)
  const earlyMean = earlySlice.length > 0 ? Math.round(earlySlice.reduce((s, x) => s + x.peakOneIn, 0) / earlySlice.length) : 1
  const recentMean = recentSlice.length > 0 ? Math.round(recentSlice.reduce((s, x) => s + x.peakOneIn, 0) / recentSlice.length) : 1
  const rarityDeltaPct = earlyMean > 0 ? Number((((recentMean - earlyMean) / earlyMean) * 100).toFixed(1)) : 0
  const driftDirection = Math.abs(rarityDeltaPct) < 8 ? 'flat' : rarityDeltaPct > 0 ? 'rarer' : 'commoner'

  const earlySeen = new Set<string>()
  for (const item of earlySlice) for (const h of item.hits) earlySeen.add(h.signatureKey)
  let recentTotalHits = 0, recentNovelHits = 0
  for (const item of recentSlice) {
    for (const h of item.hits) { recentTotalHits += 1; if (!earlySeen.has(h.signatureKey)) recentNovelHits += 1 }
  }

  const categoryDrift = timed.length >= 2
    ? buildCategoryDriftItems({
        earlyHitsList: earlySlice.map((x) => x.hits),
        recentHitsList: recentSlice.map((x) => x.hits),
        earlySeen,
      })
    : []

  return {
    timelineWindows,
    runWindows,
    earlyVsRecent: {
      earlyLabel: `First ${earlySlice.length.toLocaleString('en-US')} wallets`,
      recentLabel: `Latest ${recentSlice.length.toLocaleString('en-US')} wallets`,
      earlyCount: earlySlice.length,
      recentCount: recentSlice.length,
      earlyMeanOneIn: earlyMean,
      recentMeanOneIn: recentMean,
      rarityDeltaPct,
      driftDirection,
      cohortNovelRateRecent: recentTotalHits > 0 ? recentNovelHits / recentTotalHits : 0,
    },
    categoryDrift,
    hasTimestampData: timed.length > 0,
    hasRunData: runWindows.length > 0,
  }
}
